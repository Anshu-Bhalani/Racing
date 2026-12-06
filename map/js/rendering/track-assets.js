import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const ASSET_BASE = new URL('../../assets/track-components/', import.meta.url);
const assetUrl = name => new URL(name, ASSET_BASE).href;
let trafficSignalAssetPromise = null;

/** Load the start/finish gantry model once and reuse its parsed GLB. */
export function loadTrafficSignalAsset() {
  if (!trafficSignalAssetPromise) {
    trafficSignalAssetPromise = new GLTFLoader().loadAsync(assetUrl('traffic-signal.glb')).catch(error => {
      trafficSignalAssetPromise = null;
      throw error;
    });
  }
  return trafficSignalAssetPromise;
}
