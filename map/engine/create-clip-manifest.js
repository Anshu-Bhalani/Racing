// Builds an audio manifest ({ clipKey: { l: isLoop, src: url } }) for one car.
// Clip keys are the original names (e.g. "Engine_Idle_Loop"); files use kebab-case
// ("engine-idle-loop.mp3"). `src` is relative to index.html because clips are fetched by the page.
const toFileName = key => `${key.replace(/_+/g, '-').toLowerCase()}.mp3`;

export function createClipManifest(directory, clips) {
  const manifest = {};
  for (const [key, isLoop] of Object.entries(clips)) {
    manifest[key] = { l: isLoop, src: `${directory}${toFileName(key)}` };
  }
  return manifest;
}
