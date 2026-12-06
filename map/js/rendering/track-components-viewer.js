import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createTrackComponent, TRACK_COMPONENT_PRESETS } from './track-components.js';

const escapeHtml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const fmt = value => Number(value).toFixed(2);
const degrees = radians => radians * 180 / Math.PI;

export function initTrackComponentsViewer(root = document.getElementById('app-root')) {
  if (!root) throw new Error('The app root is missing.');
  let view = root.querySelector('.track-components-viewer');
  if (!view) {
    view = document.createElement('section');
    view.className = 'track-components-viewer';
    view.setAttribute('aria-label', 'Track Components Viewer');
    view.hidden = true;
    view.innerHTML = `
      <header class="tc-topbar">
        <button class="tc-back" id="tcBack" type="button" aria-label="Back to home"><span aria-hidden="true">←</span><b>Home</b></button>
        <div class="tc-brand"><span class="tc-brand-mark">FP</span><span><b>Track Components</b><small>MODULAR LIBRARY · CAR-FREE INSPECTION</small></span></div>
        <span class="tc-status" id="tcStatus"><i></i><span>Ready</span></span>
      </header>
      <div class="tc-layout">
        <aside class="tc-sidebar">
          <div class="tc-sidebar-heading"><span>COMPONENT LIBRARY</span><b id="tcLibraryCount">117 modules</b></div>
          <div class="tc-categories" role="tablist" aria-label="Component categories">
            <button class="tc-category is-active" type="button" data-tc-category="straight" role="tab" aria-selected="true"><span>01</span><span><b>Straight track</b><small>20–80 m sections</small></span></button>
            <button class="tc-category" type="button" data-tc-category="curve" role="tab" aria-selected="false"><span>02</span><span><b>Curved track</b><small>8 radii · 7 angles · 2 directions</small></span><em>112</em></button>
            <button class="tc-category" type="button" data-tc-category="start-finish" role="tab" aria-selected="false"><span>03</span><span><b>Start / finish</b><small>60 m · start lights + lap crossings</small></span></button>
          </div>
          <div class="tc-options" id="tcCurveOptions" hidden>
            <div class="tc-options-title">CURVE CONFIGURATION</div>
            <label>Radius (m) <input id="tcRadius" type="number" min="15" max="1000" step="0.5" value="50" list="tcRadiusPresets"></label>
            <datalist id="tcRadiusPresets"></datalist>
            <label>Turn angle (°) <input id="tcAngle" type="number" min="1" max="180" step="1" value="90" list="tcAnglePresets"></label>
            <datalist id="tcAnglePresets"></datalist>
            <label>Direction <select id="tcDirection"><option value="left">Left-hand</option><option value="right">Right-hand</option></select></label>
            <p>Radius is measured to the road centreline. All curve previews use a true circular arc.</p>
          </div>
          <div class="tc-options" id="tcStraightOptions">
            <div class="tc-options-title">STRAIGHT CONFIGURATION</div>
            <label>Section length <select id="tcStraightLength"><option value="20">20 metres</option><option value="40" selected>40 metres</option><option value="60">60 metres</option><option value="80">80 metres</option></select></label>
            <p>10 m asphalt, matching 6.5 m gravel and modern barricades on both boundaries.</p>
          </div>
          <div class="tc-options tc-light-test" id="tcTrafficLightOptions" hidden>
            <div class="tc-options-title">TRAFFIC LIGHT TEST</div>
            <label>Switch on <select id="tcTrafficLightState">
              <option value="off">Off · all lamps dark</option>
              <option value="red">Red · top lamp</option>
              <option value="yellow">Yellow · middle lamp</option>
              <option value="green">Green · bottom lamp</option>
              <option value="all">All · display test</option>
            </select></label>
            <p>Changes the matching lamp row on every traffic-light head in the start/finish preview.</p>
          </div>
          <div class="tc-options tc-collision-options" id="tcCollisionOptions">
            <div class="tc-options-title">COLLISION DEBUG</div>
            <label class="tc-hitbox-toggle" for="tcShowHitboxes"><span>Show hitboxes (red)</span><input id="tcShowHitboxes" type="checkbox" aria-label="Show collision hitboxes in red"></label>
            <p>Red volumes show the precise barricade-panel and start-light collision shapes. Floor feet are not solid.</p>
          </div>
          <div class="tc-catalog-head"><b>AVAILABLE MODULES</b><span id="tcCatalogCount">4 sections</span></div>
          <div class="tc-catalog" id="tcCatalog" aria-label="Available track components"></div>
          <div class="tc-sidebar-foot"><span class="tc-dot"></span> Asphalt · matching gravel · modern barricades</div>
        </aside>
        <main class="tc-workspace">
          <div class="tc-scene-wrap">
            <canvas id="tcCanvas" aria-label="Interactive 3D track component preview"></canvas>
            <div class="tc-scene-label"><span>3D COMPONENT PREVIEW</span><b id="tcSceneName">Straight · 40 m</b></div>
            <div class="tc-camera-controls">
              <button type="button" id="tcZoomIn" aria-label="Zoom in">＋</button>
              <button type="button" id="tcZoomOut" aria-label="Zoom out">−</button>
              <button type="button" id="tcResetView"><span aria-hidden="true">⟲</span> Reset view</button>
            </div>
            <div class="tc-load-overlay" id="tcLoadOverlay"><div class="tc-loader"></div><b id="tcLoadTitle">Preparing component library…</b><span id="tcLoadMessage">Loading optimized track meshes and materials</span></div>
            <div class="tc-controls-hint"><span>Drag · orbit</span><span>Right-drag · pan</span><span>Wheel / pinch · zoom</span></div>
          </div>
          <section class="tc-details">
            <div class="tc-details-main"><span class="tc-eyebrow">SELECTED MODULE</span><h2 id="tcDetailTitle">Straight section · 40 m</h2><p id="tcDetailDescription">A 10 m asphalt road with matching 6.5 m gravel run-off and modern barricades.</p></div>
            <div class="tc-detail-stats">
              <div><span>ROAD WIDTH</span><b id="tcRoadWidth">10.00 m</b></div>
              <div><span>MODULE LENGTH</span><b id="tcModuleLength">40.00 m</b></div>
              <div><span>RUNOFF WIDTH</span><b id="tcRunoffWidth">6.50 m</b></div>
            </div>
            <div class="tc-connections">
              <div><span>ENTRY CONNECTION</span><code id="tcEntry">X 0.00 · Z 0.00 · 0°</code></div>
              <div><span>EXIT CONNECTION</span><code id="tcExit">X 0.00 · Z 40.00 · 0°</code></div>
            </div>
          </section>
        </main>
      </div>`;
    root.append(view);
  }

  const $ = id => view.querySelector(`#${id}`);
  const app = root.querySelector('.app');
  const canvas = $('tcCanvas');
  const status = $('tcStatus');
  const loadOverlay = $('tcLoadOverlay');
  const catalog = $('tcCatalog');
  const curveOptions = $('tcCurveOptions');
  const straightOptions = $('tcStraightOptions');
  const trafficLightOptions = $('tcTrafficLightOptions');
  const trafficLightStateSelect = $('tcTrafficLightState');
  const hitboxToggle = $('tcShowHitboxes');
  const radiusSelect = $('tcRadius');
  const angleSelect = $('tcAngle');
  const directionSelect = $('tcDirection');
  const straightLengthSelect = $('tcStraightLength');

  $('tcRadiusPresets').innerHTML = TRACK_COMPONENT_PRESETS.curveRadii.map(value => `<option value="${value}"></option>`).join('');
  $('tcAnglePresets').innerHTML = TRACK_COMPONENT_PRESETS.curveAngles.map(value => `<option value="${value}"></option>`).join('');

  let renderer = null;
  let scene = null;
  let camera = null;
  let controls = null;
  let current = null;
  let currentCategory = 'straight';
  let trafficLightTestState = 'off';
  let showCollisionHitboxes = false;
  let opened = false;
  let raf = 0;
  let resizeObserver = null;
  let buildToken = 0;
  let grid = null;
  let floor = null;
  let cameraFit = null;
  let assetsReady = false;

  const setStatus = (label, mode = 'ready') => {
    status.dataset.state = mode;
    status.querySelector('span').textContent = label;
  };
  const showLoading = (title, message) => {
    loadOverlay.classList.remove('is-error');
    $('tcLoadTitle').textContent = title;
    $('tcLoadMessage').textContent = message;
    loadOverlay.hidden = false;
  };
  const hideLoading = () => { loadOverlay.hidden = true; };

  function buildRenderer() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setClearColor(0x10171d, 1);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x10171d);
    camera = new THREE.PerspectiveCamera(42, 1, 0.1, 6000);
    camera.position.set(55, 52, 68);
    controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.screenSpacePanning = true;
    controls.minDistance = 3;
    controls.maxDistance = 4500;
    controls.target.set(0, 1, 18);

    scene.add(new THREE.HemisphereLight(0xd9e8f5, 0x28342b, 2.0));
    const key = new THREE.DirectionalLight(0xfff4df, 2.6);
    key.position.set(-80, 140, -90);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xc8ddf5, 1.15);
    fill.position.set(100, 70, 100);
    scene.add(fill);

    floor = new THREE.Mesh(
      new THREE.PlaneGeometry(5000, 5000),
      new THREE.MeshStandardMaterial({ color: 0x28332e, roughness: 1, metalness: 0 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.16;
    floor.receiveShadow = true;
    scene.add(floor);
    grid = new THREE.GridHelper(100, 50, 0x68766f, 0x44534b);
    grid.position.y = -0.145;
    grid.material.opacity = 0.45;
    grid.material.transparent = true;
    scene.add(grid);
    resizeObserver = 'ResizeObserver' in window ? new ResizeObserver(resize) : null;
    resizeObserver?.observe(canvas.parentElement);
    window.addEventListener('resize', resize, { passive: true });
  }

  function resize() {
    if (!renderer || !camera || !canvas.parentElement) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  }

  function render() {
    if (!opened || !renderer || !scene || !camera) return;
    controls?.update();
    renderer.render(scene, camera);
    raf = requestAnimationFrame(render);
  }

  function fitCamera(object) {
    const bounds = new THREE.Box3().setFromObject(object);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const maxDimension = Math.max(size.x, size.y, size.z, 12);
    const distance = Math.max(24, (maxDimension * 1.32) / Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
    camera.near = Math.max(0.1, distance / 1000);
    camera.far = Math.max(6000, distance * 14);
    camera.updateProjectionMatrix();
    camera.position.set(center.x + distance * 0.72, center.y + distance * 0.65, center.z + distance * 0.9);
    controls.target.copy(center);
    controls.minDistance = Math.max(2.5, maxDimension * 0.045);
    controls.maxDistance = Math.max(250, maxDimension * 9);
    controls.update();
    cameraFit = { position: camera.position.clone(), target: center.clone() };

    const gridSize = Math.max(100, Math.min(1800, maxDimension * 1.4));
    const divisions = Math.max(20, Math.min(120, Math.round(gridSize / 10)));
    scene.remove(grid);
    grid.geometry.dispose();
    grid.material.dispose();
    grid = new THREE.GridHelper(gridSize, divisions, 0x718078, 0x46534d);
    grid.position.y = -0.145;
    grid.material.opacity = 0.42;
    grid.material.transparent = true;
    scene.add(grid);
  }

  function removeCurrent() {
    if (!current) return;
    scene.remove(current.root);
    current.dispose();
    current = null;
  }

  function updateDetails(metadata, spec) {
    const title = metadata.type === 'curve'
      ? `R${metadata.radius} m · ${metadata.angle}° · ${metadata.direction === 'left' ? 'Left-hand' : 'Right-hand'}`
      : metadata.type === 'start-finish'
        ? 'Start / finish base · 60 m'
        : `Straight section · ${Math.round(metadata.length)} m`;
    const description = metadata.type === 'curve'
      ? `A true ${metadata.angle}° ${metadata.direction}-hand circular arc with a ${metadata.radius} m centreline radius. Asphalt, matching gravel and modern barricades follow the same circular path.`
      : metadata.type === 'start-finish'
        ? 'A 60 m start/finish section with 10 m asphalt, matching gravel and modern barricades. It has yellow/white zebra-style start and finish crossings plus paired overhead traffic lights with selectable red, yellow and green lamp rows for testing.'
        : `A reusable ${Math.round(metadata.length)} m module with 10 m asphalt, matching 6.5 m gravel run-off, modern barricades along both straight boundaries.`;
    $('tcSceneName').textContent = title;
    $('tcDetailTitle').textContent = title;
    $('tcDetailDescription').textContent = description;
    $('tcRoadWidth').textContent = `${metadata.roadWidth.toFixed(2)} m`;
    $('tcModuleLength').textContent = `${metadata.length.toFixed(2)} m`;
    $('tcRunoffWidth').textContent = `${metadata.runoffWidth.toFixed(2)} m`;
    $('tcEntry').textContent = `X ${fmt(metadata.entry.position.x)} · Z ${fmt(metadata.entry.position.z)} · ${fmt(degrees(metadata.entry.heading))}°`;
    $('tcExit').textContent = `X ${fmt(metadata.exit.position.x)} · Z ${fmt(metadata.exit.position.z)} · ${fmt(degrees(metadata.exit.heading))}°`;
  }

  async function preview(spec) {
    const token = ++buildToken;
    showLoading('Building selected module…', 'Building continuous asphalt, matching gravel and instanced modern barricades');
    setStatus('Building preview', 'loading');
    try {
      const next = await createTrackComponent(spec);
      if (token !== buildToken || !opened) {
        next.dispose();
        return;
      }
      removeCurrent();
      current = next;
      scene.add(current.root);
      current.setTrafficLightState?.(trafficLightTestState);
      current.setHitboxVisibility?.(showCollisionHitboxes);
      updateDetails(current.metadata, spec);
      fitCamera(current.root);
      hideLoading();
      setStatus('Preview ready', 'ready');
      catalog.querySelectorAll('[data-tc-key]').forEach(button => {
        button.classList.toggle('is-selected', button.dataset.tcKey === metadataKey(current.metadata));
      });
    } catch (error) {
      if (token !== buildToken || !opened) return;
      console.error('Track component preview failed:', error);
      showLoading('Component could not be built', String(error?.message || error));
      $('tcLoadOverlay').classList.add('is-error');
      setStatus('Asset error', 'error');
    }
  }

  function metadataKey(metadata) {
    if (metadata.type === 'curve') return `curve-${metadata.radius}-${metadata.angle}-${metadata.direction}`;
    if (metadata.type === 'start-finish') return 'start-finish';
    return `straight-${Math.round(metadata.length)}`;
  }

  function updateCurvePreview() {
    const radius = Number(radiusSelect.value);
    const angle = Number(angleSelect.value);
    if (!Number.isFinite(radius) || radius < 15 || radius > 1000 || !Number.isFinite(angle) || angle < 1 || angle > 180) {
      buildToken += 1;
      showLoading('Check curve dimensions', 'Enter a radius from 15–1000 m and a turn angle from 1–180°');
      $('tcLoadOverlay').classList.add('is-error');
      setStatus('Invalid dimensions', 'error');
      return;
    }
    preview({
      type: 'curve',
      radius,
      angle,
      direction: directionSelect.value,
    });
  }

  function setCategory(category) {
    currentCategory = category;
    view.querySelectorAll('[data-tc-category]').forEach(button => {
      const active = button.dataset.tcCategory === category;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    curveOptions.hidden = category !== 'curve';
    straightOptions.hidden = category !== 'straight';
    trafficLightOptions.hidden = category !== 'start-finish';
    renderCatalog();
    if (category === 'curve') updateCurvePreview();
    else if (category === 'start-finish') preview({ type: 'start-finish', length: TRACK_COMPONENT_PRESETS.startFinishLength });
    else preview({ type: 'straight', length: Number(straightLengthSelect.value) });
  }

  function makeCatalogButton(key, label, detail = '') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tc-catalog-item';
    button.dataset.tcKey = key;
    button.innerHTML = `<span><b>${escapeHtml(label)}</b>${detail ? `<small>${escapeHtml(detail)}</small>` : ''}</span><i>↗</i>`;
    return button;
  }

  function renderCatalog() {
    catalog.replaceChildren();
    if (currentCategory === 'curve') {
      let count = 0;
      for (const radius of TRACK_COMPONENT_PRESETS.curveRadii) {
        const group = document.createElement('div');
        group.className = 'tc-radius-group';
        const title = document.createElement('div');
        title.className = 'tc-radius-heading';
        title.textContent = `RADIUS ${radius} m`;
        group.append(title);
        const items = document.createElement('div');
        items.className = 'tc-radius-items';
        for (const angle of TRACK_COMPONENT_PRESETS.curveAngles) {
          for (const direction of ['left', 'right']) {
            const key = `curve-${radius}-${angle}-${direction}`;
            const label = `${angle}° ${direction === 'left' ? 'Left' : 'Right'}`;
            const button = makeCatalogButton(key, label, `${radius} m centreline radius`);
            button.addEventListener('click', () => {
              radiusSelect.value = String(radius);
              angleSelect.value = String(angle);
              directionSelect.value = direction;
              updateCurvePreview();
            });
            items.append(button);
            count += 1;
          }
        }
        group.append(items);
        catalog.append(group);
      }
      $('tcCatalogCount').textContent = `${count} curve modules`;
    } else if (currentCategory === 'straight') {
      const lengths = [20, 40, 60, 80];
      lengths.forEach(length => {
        const button = makeCatalogButton(`straight-${length}`, `${length} m straight`, '10 m road width · standard runoff');
        button.addEventListener('click', () => {
          straightLengthSelect.value = String(length);
          preview({ type: 'straight', length });
        });
        catalog.append(button);
      });
      $('tcCatalogCount').textContent = `${lengths.length} sections`;
    } else {
      const button = makeCatalogButton('start-finish', 'Start / finish', '60 m · zebra crossings · start lights');
      button.addEventListener('click', () => preview({ type: 'start-finish', length: TRACK_COMPONENT_PRESETS.startFinishLength }));
      catalog.append(button);
      $('tcCatalogCount').textContent = '1 section';
    }
    if (current) {
      const selected = metadataKey(current.metadata);
      catalog.querySelector(`[data-tc-key="${selected}"]`)?.classList.add('is-selected');
    }
  }

  function resetCamera() {
    if (!cameraFit || !controls) return;
    camera.position.copy(cameraFit.position);
    controls.target.copy(cameraFit.target);
    controls.update();
  }

  function zoom(factor) {
    if (!camera || !controls) return;
    const offset = camera.position.clone().sub(controls.target).multiplyScalar(factor);
    camera.position.copy(controls.target).add(offset);
    controls.update();
  }

  function open() {
    if (opened) return;
    opened = true;
    view.hidden = false;
    app?.classList.add('track-components-open');
    window.__trackComponentsViewerActive = true;
    window.dispatchEvent(new CustomEvent('simulator:track-components-viewer', { detail: { active: true } }));
    buildRenderer();
    resize();
    showLoading('Preparing component library…', 'Loading the asphalt, gravel and modern barricade assets');
    setStatus('Loading assets', 'loading');
    if (!assetsReady) {
      // The first component creation performs the lazy asset load and caches the
      // GLB resources for every later selection.
      assetsReady = true;
    }
    renderCatalog();
    const spec = currentCategory === 'curve'
      ? { type: 'curve', radius: Number(radiusSelect.value), angle: Number(angleSelect.value), direction: directionSelect.value }
      : currentCategory === 'start-finish'
        ? { type: 'start-finish', length: TRACK_COMPONENT_PRESETS.startFinishLength }
        : { type: 'straight', length: Number(straightLengthSelect.value) };
    preview(spec);
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(render);
  }

  function close() {
    if (!opened) return;
    opened = false;
    buildToken += 1;
    cancelAnimationFrame(raf);
    view.hidden = true;
    app?.classList.remove('track-components-open');
    window.__trackComponentsViewerActive = false;
    window.dispatchEvent(new CustomEvent('simulator:track-components-viewer', { detail: { active: false } }));
    removeCurrent();
    hideLoading();
    setStatus('Ready', 'ready');
  }

  $('tcBack').addEventListener('click', close);
  $('tcResetView').addEventListener('click', resetCamera);
  $('tcZoomIn').addEventListener('click', () => zoom(0.78));
  $('tcZoomOut').addEventListener('click', () => zoom(1.28));
  view.querySelectorAll('[data-tc-category]').forEach(button => button.addEventListener('click', () => setCategory(button.dataset.tcCategory)));
  radiusSelect.addEventListener('change', updateCurvePreview);
  angleSelect.addEventListener('change', updateCurvePreview);
  directionSelect.addEventListener('change', updateCurvePreview);
  straightLengthSelect.addEventListener('change', () => preview({ type: 'straight', length: Number(straightLengthSelect.value) }));
  trafficLightStateSelect.addEventListener('change', () => {
    trafficLightTestState = trafficLightStateSelect.value;
    current?.setTrafficLightState?.(trafficLightTestState);
  });
  hitboxToggle.addEventListener('change', () => {
    showCollisionHitboxes = hitboxToggle.checked;
    current?.setHitboxVisibility?.(showCollisionHitboxes);
  });
  view.addEventListener('keydown', event => {
    if (event.key === 'Escape') close();
  });
  document.addEventListener('keydown', event => {
    if (opened && event.key === 'Escape') close();
  });

  return { open, close, isOpen: () => opened };
}
