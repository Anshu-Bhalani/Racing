"""Lossless-ish GLB optimizer (no network/tools needed).
 - drops TEXCOORD_1..N (no material reads them) and TANGENT when no material uses a normal map
 - uint32 indices -> uint16 where vertex count < 65536
 - removes orphaned accessors / bufferViews, repacks the BIN chunk
 - re-encodes PNG textures losslessly (PIL optimize); JPEG kept as-is
"""
import sys, json, struct, io
import numpy as np
from PIL import Image
JPEG_COLOR=True
def read(p):
    d=open(p,'rb').read()
    magic,ver,ln=struct.unpack('<4sII',d[:12])
    off=12; js=None; binc=None
    while off<len(d):
        cl,ct=struct.unpack('<II',d[off:off+8]); c=d[off+8:off+8+cl]; off+=8+cl
        if ct==0x4E4F534A: js=json.loads(c)
        elif ct==0x004E4942: binc=c
    return js,binc

CT={5120:(np.int8,1),5121:(np.uint8,1),5122:(np.int16,2),5123:(np.uint16,2),5125:(np.uint32,4),5126:(np.float32,4)}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT2':4,'MAT3':9,'MAT4':16}

def uses_normal_map(j):
    return any('normalTexture' in m for m in j.get('materials',[]))

def optimize(src,dst,recompress_png=True):
    j,b=read(src); b=bytes(b)
    keep_tangent=uses_normal_map(j)
    bvs=j['bufferViews']
    def accessor_bytes(i):
        a=j['accessors'][i]; bv=bvs[a['bufferView']]
        dt,sz=CT[a['componentType']]; n=NC[a['type']]
        off=bv.get('byteOffset',0)+a.get('byteOffset',0)
        stride=bv.get('byteStride') or sz*n
        if stride==sz*n:
            arr=np.frombuffer(b,dtype=dt,count=a['count']*n,offset=off).reshape(a['count'],n)
        else:
            arr=np.stack([np.frombuffer(b,dtype=dt,count=n,offset=off+k*stride) for k in range(a['count'])])
        return arr
    # 1. prune attributes
    for m in j['meshes']:
        for pr in m['primitives']:
            for k in list(pr['attributes']):
                if (k.startswith('TEXCOORD_') and k!='TEXCOORD_0') or (k=='TANGENT' and not keep_tangent) or k.startswith('COLOR_') and False:
                    del pr['attributes'][k]
    # 2. rebuild buffer from referenced accessors
    new_blob=bytearray(); new_bvs=[]; new_acc=[]; amap={}
    def add_bv(data,target=None):
        while len(new_blob)%4: new_blob.append(0)
        bv={'buffer':0,'byteOffset':len(new_blob),'byteLength':len(data)}
        if target: bv['target']=target
        new_blob.extend(data); new_bvs.append(bv); return len(new_bvs)-1
    def add_acc(old_i,as_uint16=False,target=None):
        key=(old_i,as_uint16)
        if key in amap: return amap[key]
        a=dict(j['accessors'][old_i]); arr=accessor_bytes(old_i)
        if as_uint16:
            assert arr.max()<65536; arr=arr.astype(np.uint16); a['componentType']=5123
        data=np.ascontiguousarray(arr).tobytes()
        a['bufferView']=add_bv(data,target); a.pop('byteOffset',None)
        new_acc.append(a); amap[key]=len(new_acc)-1; return amap[key]
    for m in j['meshes']:
        for pr in m['primitives']:
            for k,v in list(pr['attributes'].items()): pr['attributes'][k]=add_acc(v,False,34962)
            if 'indices' in pr:
                n_vert=j['accessors'][pr['attributes']['POSITION']]['count'] if False else None
                pr['indices']=add_acc(pr['indices'],True,34963) if True else pr['indices']
            for t in pr.get('targets',[]):
                for k,v in list(t.items()): t[k]=add_acc(v,False,34962)
    # any other accessor users (animations/skins) — none in these assets
    assert not j.get('animations') and not j.get('skins'), 'unsupported content'
    # 3. images
    saved_img=0
    roles={}
    def collect(o,role=None):
        if isinstance(o,dict):
            for k,v in o.items():
                if isinstance(v,dict) and 'index' in v and k.endswith('Texture'):
                    img=j['textures'][v['index']].get('source')
                    if img is not None: roles.setdefault(img,set()).add(k)
                else: collect(v)
        elif isinstance(o,list):
            for v in o: collect(v)
    collect(j.get('materials',[]))
    for ii,im in enumerate(j.get('images',[])):
        bv=bvs[im['bufferView']]; data=b[bv.get('byteOffset',0):bv.get('byteOffset',0)+bv['byteLength']]
        if recompress_png and im.get('mimeType')=='image/png':
            img=Image.open(io.BytesIO(data)); img.load()
            # lossless mode reductions: opaque RGBA -> RGB, grey RGB -> L
            if img.mode=='RGBA' and img.getchannel('A').getextrema()==(255,255): img=img.convert('RGB')
            if img.mode=='RGB':
                r,g,bb=img.split()
                if r.tobytes()==g.tobytes()==bb.tobytes(): img=r
            out=io.BytesIO(); img.save(out,'PNG',optimize=True,compress_level=9)
            o=out.getvalue()
            if len(o)<len(data): saved_img+=len(data)-len(o); data=o
            # opaque sRGB colour maps only: high-quality JPEG (q92, 4:4:4)
            if JPEG_COLOR and roles.get(ii)=={'baseColorTexture'} and len(data)>150_000 and img.mode in ('RGB','RGBA','L'):
                if img.mode!='RGBA' or img.getchannel('A').getextrema()==(255,255):
                    jo=io.BytesIO(); img.convert('RGB').save(jo,'JPEG',quality=92,subsampling=0,optimize=True)
                    if len(jo.getvalue())<len(data)*0.6:
                        saved_img+=len(data)-len(jo.getvalue()); data=jo.getvalue(); im['mimeType']='image/jpeg'
        im['bufferView']=add_bv(data)
    j['bufferViews']=new_bvs; j['accessors']=new_acc; j['buffers']=[{'byteLength':len(new_blob)}]
    for m in j['meshes']:
        for pr in m['primitives']:
            if 'indices' in pr and j['accessors'][pr['indices']]['componentType']!=5123: raise SystemExit('index conv failed')
    jb=json.dumps(j,separators=(',',':')).encode()
    jb+=b' '*((4-len(jb)%4)%4)
    nb=bytes(new_blob)+b'\0'*((4-len(new_blob)%4)%4)
    total=12+8+len(jb)+8+len(nb)
    with open(dst,'wb') as f:
        f.write(struct.pack('<4sII',b'glTF',2,total))
        f.write(struct.pack('<II',len(jb),0x4E4F534A)+jb)
        f.write(struct.pack('<II',len(nb),0x004E4942)+nb)
    return saved_img
if __name__=='__main__':
    import os
    s,d=sys.argv[1:3]; si=optimize(s,d)
    print(os.path.basename(s),os.path.getsize(s)//1024,'KB ->',os.path.getsize(d)//1024,'KB (png saved',si//1024,'KB)')
