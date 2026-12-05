import{joinRoom}from'trystero';
const APP_ID='com.ferrari-porsche-driving-simulator.multiplayer.v2';
const SEND_INTERVAL_MS=40;
const INTERPOLATION_DELAY_MS=100;
const MAX_EXTRAPOLATION_MS=120;
const MAX_SNAPSHOT_QUEUE=16;
const WORLD_PROTOCOL=1;
const finite=value=>typeof value==='number'&&Number.isFinite(value);
function normalizeWorldConfig(value){
if(!value||value.protocol!==WORLD_PROTOCOL)throw new Error('This room uses an unsupported track-sync protocol. Update every player to the same game version.');
const mapChoice=value.mapChoice==='random'?'random':value.mapChoice==='original'?'original':null;
const lengthKm=Number(value.lengthKm);
const seed=Number(value.seed);
if(!mapChoice)throw new Error('The room host sent an invalid map selection.');
if(!Number.isInteger(lengthKm)||lengthKm<1||lengthKm>20)throw new Error('The room host sent an invalid track length.');
if(!Number.isInteger(seed)||seed<1||seed>0xffffffff)throw new Error('The room host sent an invalid random-track seed.');
const layoutHash=String(value.layoutHash||'');
if(mapChoice==='random'&&!/^[0-9a-f]{8}$/i.test(layoutHash))throw new Error('The host did not send a valid generated-track fingerprint.');
if(mapChoice==='original'&&layoutHash!=='original-v1')throw new Error('The original-map protocol does not match this game version.');
return Object.freeze({protocol:WORLD_PROTOCOL,mapChoice,lengthKm,seed:seed>>>0,layoutHash});
}
const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
const wrapAngleDelta=(a,b)=>{
let delta=(b-a)%(Math.PI*2);
if(delta>Math.PI)delta-=Math.PI*2;
if(delta<-Math.PI)delta+=Math.PI*2;
return delta;
};
const lerpAngle=(a,b,t)=>a+wrapAngleDelta(a,b)*t;
function normalizeSnapshot(raw){
let view=null;
let extended=false;
if(raw instanceof Uint8Array){
if(raw.byteLength!==64&&raw.byteLength!==68)return null;
view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
extended=raw.byteLength===68;
}else if(raw instanceof ArrayBuffer){
if(raw.byteLength!==64&&raw.byteLength!==68)return null;
view=new DataView(raw);
extended=raw.byteLength===68;
}
if(!view)return null;
const values=Array.from({length:extended?16:15},(_,index)=>view.getFloat32(index*4,true));
const[x,z,heading,speed,yawRate,steering,wheelSpin,wheelSpinRate,
pitch,roll,gearValue,throttle,brake,rpm,running,damageValue]=values;
if(![x,z,heading,speed].every(finite))return null;
return{
x:clamp(x,-100000,100000),
z:clamp(z,-100000,100000),
heading:clamp(heading,-Math.PI*100,Math.PI*100),
speed:clamp(speed,-20,90),
yawRate:finite(yawRate)?clamp(yawRate,-4,4):0,
steering:finite(steering)?clamp(steering,-360,360):0,
wheelSpin:finite(wheelSpin)?wheelSpin:0,
wheelSpinRate:finite(wheelSpinRate)?clamp(wheelSpinRate,-120,120):0,
pitch:finite(pitch)?clamp(pitch,-0.15,0.15):0,
roll:finite(roll)?clamp(roll,-0.15,0.15):0,
gear:finite(gearValue)?clamp(Math.round(gearValue),-1,6):0,
throttle:finite(throttle)?clamp(throttle,0,100):0,
brake:finite(brake)?clamp(brake,0,100):0,
rpm:finite(rpm)?clamp(rpm,0,10000):0,
engineRunning:running>=0.5,
damage:extended&&finite(damageValue)?clamp(damageValue,0,100):0,
seq:view.getUint32(extended?64:60,true)
};
}
function encodeSnapshot(snapshot,seq){
const buffer=new ArrayBuffer(68);
const view=new DataView(buffer);
const values=[
snapshot.x,snapshot.z,snapshot.heading,snapshot.speed,
snapshot.yawRate,snapshot.steering,snapshot.wheelSpin,snapshot.wheelSpinRate,
snapshot.pitch,snapshot.roll,snapshot.gear,snapshot.throttle,
snapshot.brake,snapshot.rpm,snapshot.engineRunning?1:0,
snapshot.damage
];
values.forEach((value,index)=>view.setFloat32(index*4,Number(value)||0,true));
view.setUint32(64,seq>>>0,true);
return new Uint8Array(buffer);
}
function interpolateSnapshots(a,b,t){
const out={};
for(const key of['x','z','speed','steering','wheelSpin','wheelSpinRate','pitch','roll','yawRate','throttle','brake','rpm','damage']){
out[key]=a[key]+(b[key]-a[key])*t;
}
out.heading=lerpAngle(a.heading,b.heading,t);
out.gear=t<0.5?a.gear:b.gear;
out.engineRunning=t<0.5?a.engineRunning:b.engineRunning;
out.seq=Math.max(a.seq,b.seq);
return out;
}
export class MultiplayerClient{
constructor(callbacks={}){
this.callbacks=callbacks;
this.room=null;
this.roomCode='';
this.isHost=false;
this.userId='';
this.peerId='';
this.profileState=null;
this.carAction=null;
this.pingAction=null;
this.worldAction=null;
this.worldConfig=null;
this.receivedWorldConfig=null;
this.worldConfigPending=null;
this.worldReady=false;
this.snapshotQueues=new Map();
this.peerPings=new Map();
this.pendingPings=new Map();
this.localSeq=0;
this.lastSnapshotSend=0;
this.lastPingSend=0;
this.snapshotSendBusy=false;
this.pingSeq=0;
this._unsubs=[];
this._lastError='';
}
static createRoomCode(){
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const bytes=new Uint8Array(9);
crypto.getRandomValues(bytes);
return Array.from(bytes,byte=>alphabet[byte%alphabet.length]).join('');
}
async connect({code,isHost=false,name='Driver',modelId='laferrari',turn=null,worldConfig=null}={}){
const normalizedCode=String(code||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,16);
if(normalizedCode.length<6)throw new Error('Room code must contain at least 6 letters or numbers.');
if(!window.isSecureContext&&location.hostname!=='localhost'&&location.hostname!=='127.0.0.1'){
throw new Error('Multiplayer requires HTTPS or localhost so WebRTC and secure browser cryptography are available.');
}
await this.disconnect();
this.roomCode=normalizedCode;
this.isHost=Boolean(isHost);
this.worldReady=false;
this.receivedWorldConfig=null;
this.worldConfigPending=null;
this.worldConfig=this.isHost?normalizeWorldConfig(worldConfig):null;
this._lastError='';
this.emitStatus(isHost?'Creating private room…':'Joining room…');
const config={
appId:APP_ID,
identity:'none',
password:`drive-room:${normalizedCode}`,
maxUsers:4
};
if(turn&&Array.isArray(turn.urls)&&turn.urls.length){
config.turnConfig=[{
urls:turn.urls.length===1?turn.urls[0]:turn.urls,
...(turn.username?{username:turn.username}:{}),
...(turn.credential?{credential:turn.credential}:{})
}];
}
this.room=joinRoom(config,`fpr-drive-${normalizedCode}`);
this.carAction=this.room.makeAction('car-state');
this.pingAction=this.room.makeAction('mp-ping');
this.worldAction=this.room.makeAction('world-config');
this._unsubs.push(this.worldAction.onMessage((message,context)=>{
if(!message||!context?.peerId)return;
if(message.kind==='request-config'&&message.protocol===WORLD_PROTOCOL&&this.isHost){
this.sendWorldConfig(context.peerId);
return;
}
if(message.kind==='config'&&!this.isHost&&message.protocol===WORLD_PROTOCOL&&
typeof message.hostUserId==='string'&&context.userId===message.hostUserId){
try{
const config=normalizeWorldConfig(message.config);
this.receiveWorldConfig({...config,hostUserId:message.hostUserId});
}catch(error){this.emitStatus(error?.message||'The room host sent an invalid world configuration.');}
}
}));
this._unsubs.push(this.carAction.onMessage((raw,context)=>{
if(!this.worldReady)return;
const snapshot=normalizeSnapshot(raw);
if(!snapshot||!context?.peerId||context.userId===this.userId)return;
let queue=this.snapshotQueues.get(context.peerId);
if(!queue){
queue={userId:context.userId,items:[]};
this.snapshotQueues.set(context.peerId,queue);
}
queue.userId=context.userId;
const last=queue.items[queue.items.length-1];
if(last&&snapshot.seq<=last.state.seq)return;
queue.items.push({at:performance.now(),state:snapshot});
if(queue.items.length>MAX_SNAPSHOT_QUEUE)queue.items.shift();
}));
this._unsubs.push(this.pingAction.onMessage((message,context)=>{
if(!message||!context?.peerId)return;
if(message.kind==='ping'&&typeof message.id==='string'){
this.pingAction.send({kind:'pong',id:message.id},{target:context.peerId}).catch(()=>{});
}else if(message.kind==='pong'&&typeof message.id==='string'){
const pending=this.pendingPings.get(message.id);
if(!pending)return;
this.pendingPings.delete(message.id);
const rtt=Math.max(0,performance.now()-pending.at);
const previous=this.peerPings.get(context.peerId)||[];
previous.push(rtt);
if(previous.length>5)previous.shift();
this.peerPings.set(context.peerId,previous);
this.emitStats();
}
}));
const self=await this.room.getSelf();
this.userId=self.userId;
this.peerId=self.peerId;
if(this.isHost&&this.worldConfig)this.worldConfig=Object.freeze({...this.worldConfig,hostUserId:this.userId});
this.profileState=this.room.makeUserState('driver',{
name:'Driver',modelId:'laferrari',color:'#e34b4b'
},{
maxBytes:512,
validate:value=>value&&typeof value.name==='string'&&value.name.length<=22&&
['laferrari','porsche992'].includes(value.modelId)&&/^#[0-9a-f]{6}$/i.test(value.color)
});
this._unsubs.push(this.profileState.onChange(()=>this.emitProfiles(),{replay:true}));
this.profileState.set({
name:String(name||'Driver').trim().slice(0,22)||'Driver',
modelId:modelId==='porsche992'?'porsche992':'laferrari',
color:this.colorFor(this.userId)
});
this._unsubs.push(this.room.onPeerJoin(({peerId})=>{
this.emitStats();
if(this.isHost&&peerId)this.sendWorldConfig(peerId);
},{replay:true}));
this._unsubs.push(this.room.onPeerLeave(({peerId})=>{
if(peerId){
this.snapshotQueues.delete(peerId);
this.peerPings.delete(peerId);
}
this.emitStats();
}));
this._unsubs.push(this.room.onUserJoin(()=>{
this.emitProfiles();
this.emitStats();
},{replay:true}));
this._unsubs.push(this.room.onUserLeave(({userId})=>{
for(const[peerId,queue]of this.snapshotQueues){
if(queue.userId===userId){
this.snapshotQueues.delete(peerId);
this.peerPings.delete(peerId);
}
}
this.emitProfiles();
this.emitStats();
}));
this._unsubs.push(this.room.onError(error=>{
const code=error?.code||'network-error';
let message=error?.message||code;
if(code==='room-full')message='This room already has four drivers.';
else if(code==='decrypt-failed')message='Room code is incorrect or the invite is invalid.';
else if(code==='peer-connect-failed')message=turn?.urls?.length
?'A peer could not connect. Check the TURN server URL and credentials.'
:'A peer could not connect directly. This network may require TURN fallback; add your TURN details under Advanced.';
else if(code==='relay-failed')message='Could not reach the Trystero signaling relays. Check the internet connection or try again.';
this._lastError=message;
this.emitStatus(message);
this.emitStats();
}));
this.emitProfiles();
this.emitStats();
this.emitStatus(isHost?`Room ${normalizedCode} created. Waiting for drivers…`:`Joined room ${normalizedCode}. Connecting to peers…`);
return{userId:this.userId,peerId:this.peerId,code:normalizedCode};
}
colorFor(id){
const palette=['#e34b4b','#45b6a4','#e0a44c','#6e91e8'];
let hash=0;
for(const ch of String(id||''))hash=(hash*31+ch.charCodeAt(0))>>>0;
return palette[hash%palette.length];
}
updateProfile({name,modelId}={}){
if(!this.profileState)return;
const current=this.profileState.get()||{};
this.profileState.set({
name:String(name??current.name??'Driver').trim().slice(0,22)||'Driver',
modelId:modelId==='porsche992'||modelId==='laferrari'?modelId:(current.modelId||'laferrari'),
color:current.color||this.colorFor(this.userId)
});
}
setWorldReady(ready){this.worldReady=Boolean(ready);}
sendWorldConfig(peerId){
if(!this.isHost||!this.worldAction||!this.worldConfig||!this.userId||!peerId)return false;
this.worldAction.send({kind:'config',protocol:WORLD_PROTOCOL,hostUserId:this.userId,config:{protocol:WORLD_PROTOCOL,mapChoice:this.worldConfig.mapChoice,lengthKm:this.worldConfig.lengthKm,seed:this.worldConfig.seed,layoutHash:this.worldConfig.layoutHash}},{target:peerId}).catch(error=>this.emitStatus(`Could not sync track settings: ${error?.message||'connection interrupted'}`));
return true;
}
receiveWorldConfig(config){
if(this.receivedWorldConfig)return;
this.receivedWorldConfig=config;
const pending=this.worldConfigPending;
if(pending){clearTimeout(pending.timeout);clearInterval(pending.retry);this.worldConfigPending=null;pending.resolve(config);}
this.callbacks.onWorldConfig?.(config);
}
requestWorldConfig(timeoutMs=20000){
if(this.isHost&&this.worldConfig)return Promise.resolve(this.worldConfig);
if(this.receivedWorldConfig)return Promise.resolve(this.receivedWorldConfig);
if(!this.worldAction||!this.room)return Promise.reject(new Error('Join a multiplayer room before requesting its track settings.'));
if(this.worldConfigPending)return this.worldConfigPending.promise;
let resolvePending,rejectPending;
const promise=new Promise((resolve,reject)=>{resolvePending=resolve;rejectPending=reject;});
const pending={promise,resolve:resolvePending,reject:rejectPending,timeout:null,retry:null};
this.worldConfigPending=pending;
const request=()=>{
if(!this.worldAction||this.receivedWorldConfig)return;
this.worldAction.send({kind:'request-config',protocol:WORLD_PROTOCOL}).catch(()=>{});
};
request();
pending.retry=setInterval(request,1100);
pending.timeout=setTimeout(()=>{
clearInterval(pending.retry);
if(this.worldConfigPending===pending)this.worldConfigPending=null;
rejectPending(new Error('The room host did not provide its map selection. Ask the host to update the game and recreate the room.'));
},Math.max(3000,timeoutMs));
return promise;
}
update(now,localSnapshot){
if(!this.room)return;
if(this.worldReady&&localSnapshot&&!this.snapshotSendBusy&&now-this.lastSnapshotSend>=SEND_INTERVAL_MS){
this.lastSnapshotSend=now;
const payload=encodeSnapshot(localSnapshot,++this.localSeq);
this.snapshotSendBusy=true;
this.carAction.send(payload)
.catch(error=>this.emitStatus(`Multiplayer send hiccup: ${error?.message||'connection interrupted'}`))
.finally(()=>{this.snapshotSendBusy=false;});
}
if(now-this.lastPingSend>=2000){
this.lastPingSend=now;
const peers=this.room.getPeers();
for(const peerId of Object.keys(peers||{})){
const id=`${this.peerId}:${++this.pingSeq}`;
this.pendingPings.set(id,{at:now,peerId});
this.pingAction.send({kind:'ping',id},{target:peerId}).catch(()=>{
this.pendingPings.delete(id);
});
}
for(const[id,info]of this.pendingPings){
if(now-info.at>8000)this.pendingPings.delete(id);
}
}
}
getRemoteStates(renderAt=performance.now()-INTERPOLATION_DELAY_MS){
const result=[];
for(const[peerId,queue]of this.snapshotQueues){
const items=queue.items;
if(!items.length)continue;
while(items.length>2&&items[1].at<renderAt-400)items.shift();
let before=null;
let after=null;
for(const item of items){
if(item.at<=renderAt)before=item;
else{after=item;break;}
}
let state;
if(before&&after){
const span=Math.max(1,after.at-before.at);
state=interpolateSnapshots(before.state,after.state,clamp((renderAt-before.at)/span,0,1));
}else if(before){
state={...before.state};
const ahead=clamp((renderAt-before.at)/1000,0,MAX_EXTRAPOLATION_MS/1000);
state.x+=Math.sin(state.heading)*state.speed*ahead;
state.z+=Math.cos(state.heading)*state.speed*ahead;
state.heading+=state.yawRate*ahead;
state.wheelSpin+=state.wheelSpinRate*ahead;
}else{
state={...items[0].state};
}
const latestAge=performance.now()-items[items.length-1].at;
result.push({
peerId,
userId:queue.userId,
state,
stale:latestAge>900,
profile:this.profileState?.get(queue.userId)||{name:'Driver',modelId:'laferrari',color:this.colorFor(queue.userId)}
});
}
return result;
}
getProfiles(){
return this.profileState?.getAll()||{};
}
getStats(){
const peers=this.room?.getPeers?.()||{};
const latencyValues=[];
for(const peerId of Object.keys(peers)){
const samples=this.peerPings.get(peerId)||[];
if(samples.length)latencyValues.push(samples[samples.length-1]);
}
const averagePing=latencyValues.length
?Math.round(latencyValues.reduce((sum,value)=>sum+value,0)/latencyValues.length)
:null;
return{
peerCount:Object.keys(peers).length,
averagePing,
latencies:Object.fromEntries(Object.entries(peers).map(([peerId,info])=>[peerId,{
ping:(this.peerPings.get(peerId)||[]).slice(-1)[0]??null,
direct:Boolean(info?.direct)
}]))
};
}
emitStatus(message){this.callbacks.onStatus?.(message);}
emitProfiles(){this.callbacks.onProfiles?.(this.getProfiles(),this.userId);}
emitStats(){this.callbacks.onStats?.(this.getStats());}
async disconnect(){
for(const unsubscribe of this._unsubs.splice(0)){
try{unsubscribe();}catch(_){}
}
const room=this.room;
this.room=null;
if(this.worldConfigPending){clearTimeout(this.worldConfigPending.timeout);clearInterval(this.worldConfigPending.retry);this.worldConfigPending.reject(new Error('Disconnected before the host track settings arrived.'));this.worldConfigPending=null;}
this.profileState=null;
this.carAction=null;
this.pingAction=null;
this.worldAction=null;
this.worldConfig=null;
this.receivedWorldConfig=null;
this.worldReady=false;
this.snapshotQueues.clear();
this.peerPings.clear();
this.pendingPings.clear();
this.snapshotSendBusy=false;
this.lastSnapshotSend=0;
this.lastPingSend=0;
const code=this.roomCode;
this.roomCode='';
this.isHost=false;
this.userId='';
this.peerId='';
if(room){
try{await room.leave();}catch(error){console.warn('Could not leave multiplayer room cleanly:',error);}
}
this.emitProfiles();
this.emitStats();
this.emitStatus(code?'Disconnected from multiplayer.':'Offline. Create a room or join with a room code.');
}
}