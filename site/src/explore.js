// 3D tour, like commercial 3D tour viewers: hop between rendered 360° "sweep" points placed in
// the low-poly house model, with a glide that moves the camera over the model while the two
// panoramas cross-fade; a dollhouse view (orbit, upper floors cut away) and a floor-plan view
// (top-down). Navigation is by clicking: a ring follows the pointer over the model's surfaces and a
// click glides to the nearest sweep point you can see from where you stand; drag to look. There is
// no free keyboard walking.
//
// Opens on a cover (the dollhouse from outside, with a big Play button); Play flies into the first
// point. Arrow keys turn and step to the next point ahead/behind; the wheel zooms. With reduced
// motion on, glides become cross-fades and the guided tour doesn't turn on its own.
//
// Guided tour: Play visits a route of sweeps in order (site.json guidedTour.route, a data list
// from site.config.json; default = every sweep in room order). At each stop it glides in, turns
// slowly while a caption shows, then moves on. Pause / Previous / Next; any drag, click, wheel or
// key from the visitor pauses it and hands control back.
//
// Needs: a model (npm run model) with ROOM_<room id> markers (empties) where each 360 was taken,
// and a ready 360 for those rooms. A marker's -Z axis is the direction of the 360's centre.
// Optional SPAWN_floor<N> markers give the floor buttons.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';

// BVH: the ring follows the pointer on every move, so ray tests must be fast on big models.
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const CAM_H = 1.5; // 360 camera height above the marker (floor), m
const GLIDE_MS = 900;
const FLY_MS = 1200;

const projVert = `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
// Projective texturing: each surface point takes its colour from the 360 by its direction as seen
// from where that 360 was taken (A, and B during a glide). Yaw 0 (image centre) = the marker's -Z.
const projFrag = `
uniform sampler2D mapA;
uniform sampler2D mapB;
uniform vec3 centerA;
uniform vec3 centerB;
uniform float yawA;
uniform float yawB;
uniform float mixB;
varying vec3 vWorld;
#define PI 3.141592653589793
vec2 equi(vec3 d, float yaw0) {
  float lon = atan(d.x, -d.z) - yaw0;
  float lat = asin(clamp(d.y, -1.0, 1.0));
  return vec2(fract(lon / (2.0 * PI) + 0.5), lat / PI + 0.5);
}
void main() {
  vec3 a = texture2D(mapA, equi(normalize(vWorld - centerA), yawA)).rgb;
  vec3 b = texture2D(mapB, equi(normalize(vWorld - centerB), yawB)).rgb;
  gl_FragColor = vec4(mix(a, b, mixB), 1.0);
  #include <colorspace_fragment>
}`;

export async function mount({ stage, actions, site, toast }) {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const wrap = document.createElement('div');
  wrap.className = 'explore';
  stage.append(wrap);

  const fallback = (msg) => {
    wrap.innerHTML = `<div class="loading">${msg}<br><br><a class="btn ghost" href="#tour">360° rooms</a></div>`;
    return { unmount() {} };
  };
  if (!site.model?.parts?.length) {
    return fallback('The 3D tour needs the house model. Until it is added, look around the rooms in 360°.');
  }

  const renderer = new THREE.WebGLRenderer({ antialias: !coarse, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.localClippingEnabled = true;
  wrap.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#bfe0ee');
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.35;
  scene.add(new THREE.HemisphereLight('#eaf6ff', '#6b7a5a', 0.8));
  const sun = new THREE.DirectionalLight('#fff3e0', 2.0);
  sun.position.set(20, 30, 15);
  scene.add(sun);

  const persp = new THREE.PerspectiveCamera(75, 1, 0.05, 2000);
  persp.rotation.order = 'YXZ';
  const ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 500);
  let camera = persp;

  const loading = document.createElement('div');
  loading.className = 'loading overlay';
  loading.innerHTML = '<span class="spinner"></span><span class="pct">Loading the 3D tour…</span>';
  wrap.append(loading);

  // ---------- model ----------
  const draco = new DRACOLoader();
  const ktx2 = new KTX2Loader().detectSupport(renderer);
  const loader = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
  const useMobile = coarse && site.model.parts.every((p) => p.mobileUrl);
  const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6); // keeps y <= constant
  const visibleMeshes = [];
  const marks = {};
  const floorMarks = [];
  const modelBox = new THREE.Box3();
  let disposed = false;

  function addRoot(root) {
    scene.add(root);
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const name = o.name || '';
      let col = false;
      for (let p = o; p; p = p.parent) {
        col = col || /^COLLIDER/i.test(p.name || '');  // collision meshes from walk-style exports: hidden
      }
      if (o.isMesh) {
        if (col) {
          o.visible = false;
          return;
        }
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          m.clippingPlanes = [clip];
          m.clipShadows = true;
        }
        o.userData.ownMaterial = o.material; // shown in the dollhouse / floor plan
        o.geometry.computeBoundsTree();
        visibleMeshes.push(o);
        // Frame the house, not the yard: skip EXTERIOR / SITE parts and anything very large.
        let outside = false;
        for (let p = o; p; p = p.parent) {
          outside = outside || /^(EXTERIOR|SITE)$/i.test(p.name || '');
        }
        const b = new THREE.Box3().setFromObject(o);
        const size = b.getSize(new THREE.Vector3());
        if (!outside && size.x < 40 && size.z < 40) {
          modelBox.union(b);
        }
        return;
      }
      const m = name.match(/^(ROOM|SPAWN)_(.+)$/);
      if (m) {
        const p = o.getWorldPosition(new THREE.Vector3());
        const yaw = new THREE.Euler().setFromQuaternion(o.getWorldQuaternion(new THREE.Quaternion()), 'YXZ').y;
        if (m[1] === 'ROOM') {
          marks[m[2]] = { p, yaw };
        } else {
          const f = m[2].match(/^floor[_-]?(\d+)$/i);
          if (f) {
            floorMarks.push({ n: Number(f[1]), y: p.y });
          }
        }
      }
    });
  }

  const urlOf = (p) => (useMobile ? p.mobileUrl : p.url);
  const parts = site.model.parts;
  const first = parts.find((p) => p.name === 'shell') || parts[0];
  try {
    addRoot((await loader.loadAsync(urlOf(first))).scene);
    // The 3D tour needs every part for the dollhouse, so load the rest before starting.
    for (const p of parts.filter((x) => x !== first)) {
      addRoot((await loader.loadAsync(urlOf(p))).scene);
    }
  } catch (err) {
    console.error(err);
    renderer.dispose();
    return fallback('Sorry, the house model did not load.');
  } finally {
    draco.dispose();
    ktx2.dispose();
  }
  if (disposed) {
    return { unmount() {} };
  }
  floorMarks.sort((a, b) => a.n - b.n);
  const floorOf = (y) => {
    let n = floorMarks.length ? floorMarks[0].n : 1;
    for (const f of floorMarks) {
      if (y >= f.y - 0.5) {
        n = f.n;
      }
    }
    return n;
  };

  // ---------- sweeps: rooms with a ready 360 and a ROOM_ marker ----------
  const sweeps = site.rooms
    .filter((r) => r.ready && marks[r.id])
    .map((r) => ({
      id: r.id,
      name: r.name,
      url: coarse ? r.mobile : r.full,
      pos: marks[r.id].p.clone().add(new THREE.Vector3(0, CAM_H, 0)),
      floorY: marks[r.id].p.y,
      yaw: marks[r.id].yaw,
      startYaw: ((r.startYaw || 0) * Math.PI) / 180,
      floor: floorOf(marks[r.id].p.y),
    }));
  if (sweeps.length === 0) {
    renderer.dispose();
    return fallback('No 360° points are placed in the model yet (ROOM_ markers).');
  }

  const texLoader = new THREE.TextureLoader();
  const texCache = new Map();
  function texture(s) {
    if (!texCache.has(s.id)) {
      texCache.set(
        s.id,
        texLoader.loadAsync(s.url).then((t) => {
          t.colorSpace = THREE.SRGBColorSpace;
          t.minFilter = THREE.LinearFilter;
          t.generateMipmaps = false;
          return t;
        }),
      );
    }
    return texCache.get(s.id);
  }

  // At a sweep point every model surface is drawn with the projection shader; a big sphere that
  // follows the camera takes the same lookup for the sky and the far ground.
  const uniforms = {
    mapA: { value: null },
    mapB: { value: null },
    centerA: { value: new THREE.Vector3() },
    centerB: { value: new THREE.Vector3() },
    yawA: { value: 0 },
    yawB: { value: 0 },
    mixB: { value: 0 },
  };
  const projMat = new THREE.ShaderMaterial({ uniforms, vertexShader: projVert, fragmentShader: projFrag, side: THREE.DoubleSide });
  const skyMat = new THREE.ShaderMaterial({ uniforms, vertexShader: projVert, fragmentShader: projFrag, side: THREE.BackSide, depthWrite: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), skyMat);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  sky.visible = false;
  scene.add(sky);
  function projection(on) {
    for (const o of visibleMeshes) {
      o.material = on ? projMat : o.userData.ownMaterial;
    }
    sky.visible = on;
  }
  // A = the 360 you stand in; B = the one you glide to (mixB 0 -> 1).
  function setA(s, tex) {
    uniforms.mapA.value = tex;
    uniforms.centerA.value.copy(s.pos);
    uniforms.yawA.value = s.yaw;
    uniforms.mapB.value = tex;
    uniforms.centerB.value.copy(s.pos);
    uniforms.yawB.value = s.yaw;
    uniforms.mixB.value = 0;
  }
  function setB(s, tex) {
    uniforms.mapB.value = tex;
    uniforms.centerB.value.copy(s.pos);
    uniforms.yawB.value = s.yaw;
  }
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Sweep rings on the floor: click one to go there.
  const ringGeo = new THREE.RingGeometry(0.16, 0.24, 40).rotateX(-Math.PI / 2);
  const rings = sweeps.map((s) => {
    const r = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, clippingPlanes: [clip] }));
    r.position.set(s.pos.x, s.floorY + 0.03, s.pos.z);
    r.renderOrder = 20;
    r.userData.sweep = s;
    scene.add(r);
    return r;
  });

  // ---------- state ----------
  let mode = 'dollhouse'; // the tour opens on the cover: the dollhouse with a Play button
  const firstStop = (site.guidedTour?.route || []).map((r) => sweeps.find((x) => x.id === r.room)).find(Boolean);
  let current = firstStop || sweeps[0];
  let yaw = current.yaw + current.startYaw;
  let pitch = -0.05;
  let busy = false;
  let cutFloor = null; // dollhouse/floor plan: floor number cut at (null = all floors, roof off)
  const center = modelBox.isEmpty() ? new THREE.Vector3() : modelBox.getCenter(new THREE.Vector3());
  const size = modelBox.isEmpty() ? new THREE.Vector3(10, 6, 10) : modelBox.getSize(new THREE.Vector3());

  const controls = new OrbitControls(persp, renderer.domElement);
  controls.enabled = false;
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI * 0.49;

  function cutHeight(n) {
    if (n == null) {
      const top = floorMarks.length ? floorMarks[floorMarks.length - 1].y : modelBox.min.y;
      return top + 2.4; // all floors, roof cut away
    }
    const i = floorMarks.findIndex((f) => f.n === n);
    const next = floorMarks[i + 1];
    return next ? next.y - 0.15 : (floorMarks[i]?.y ?? modelBox.min.y) + 2.4;
  }

  function placeAtSweep(s) {
    persp.position.copy(s.pos);
    persp.rotation.set(pitch, yaw, 0);
  }

  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
  const anim = (ms, step) =>
    new Promise((resolve) => {
      const t0 = performance.now();
      const frame = () => {
        if (disposed) {
          return resolve();
        }
        const t = Math.min(1, (performance.now() - t0) / ms);
        step(ease(t), t);
        if (t < 1) {
          requestAnimationFrame(frame);
        } else {
          resolve();
        }
      };
      requestAnimationFrame(frame);
    });

  // Glide from the current sweep to another: the camera travels A -> B while the model blends from
  // A's 360 to B's (both projected from where they were taken), so walls stay put as you move.
  async function go(id) {
    const s = sweeps.find((x) => x.id === id);
    if (!s || busy || (s === current && mode === 'pano')) {
      return;
    }
    busy = true;
    cursor.visible = false;
    const tex = await texture(s);
    if (mode !== 'pano') {
      await enterPano(s, tex);
      busy = false;
      return;
    }
    const from = persp.position.clone();
    setB(s, tex);
    for (const r of rings) {
      r.visible = false;
    }
    if (reduceMotion) {
      persp.position.copy(s.pos);
      await anim(400, (k) => {
        uniforms.mixB.value = k;
      });
    } else {
      await anim(GLIDE_MS, (k) => {
        persp.position.lerpVectors(from, s.pos, k);
        uniforms.mixB.value = k;
      });
    }
    setA(s, tex);
    current = s;
    arrived();
    busy = false;
  }

  // After arriving at a point: title, floor circles for the points in sight, warm their 360s.
  function arrived() {
    setTitle();
    for (const r of rings) {
      const t = r.userData.sweep;
      r.visible = mode !== 'pano' || (t !== current && t.pos.distanceTo(current.pos) < 15 && canSee(current.pos, t.pos));
      if (mode === 'pano' && r.visible) {
        texture(t);
      }
    }
  }

  async function enterPano(s, tex) {
    // From dollhouse or floor plan: fly the perspective camera down to the sweep, then show its 360.
    camera = persp;
    controls.enabled = false;
    if (!cover.hidden) {
      cover.hidden = true;
      hint.hidden = false;
      setTimeout(() => hint.classList.add('hide'), 6000);
    }
    const fromPos = persp.position.clone();
    const fromQ = persp.quaternion.clone();
    const toQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.05, s.yaw + s.startYaw, 0, 'YXZ'));
    await anim(reduceMotion ? 1 : FLY_MS, (k) => {
      persp.position.lerpVectors(fromPos, s.pos, k);
      persp.quaternion.slerpQuaternions(fromQ, toQ, k);
    });
    yaw = s.yaw + s.startYaw;
    pitch = -0.05;
    current = s;
    setA(s, tex);
    setMode('pano', { silent: true });
  }

  function setMode(m, { silent = false } = {}) {
    mode = m;
    for (const b of modeBtns) {
      b.setAttribute('aria-pressed', String(b.dataset.mode === m));
    }
    floorBar.hidden = m === 'pano' || floorMarks.length < 2;
    if (typeof guideBar !== 'undefined') {
      caption.hidden = caption.hidden || m !== 'pano';
    }
    if (m === 'pano') {
      clip.constant = 1e6;
      camera = persp;
      controls.enabled = false;
      persp.fov = 75;
      persp.updateProjectionMatrix();
      projection(true);
      if (!silent) {
        texture(current).then((t) => {
          setA(current, t);
          placeAtSweep(current);
        });
      }
      arrived();
    } else {
      projection(false);
      for (const r of rings) {
        r.visible = true;
      }
      clip.constant = cutHeight(cutFloor);
      // Portrait screens need the camera further back to fit the house across.
      const d = Math.max(size.x, size.z) * (persp.aspect < 1 ? 1.6 : 1);
      if (m === 'dollhouse') {
        camera = persp;
        persp.fov = 50;
        persp.updateProjectionMatrix();
        persp.position.set(center.x + d * 0.75, center.y + d * 0.8, center.z + d * 0.95);
        controls.object = persp;
        controls.enableRotate = true;
        controls.target.copy(center);
        controls.enabled = true;
        controls.update();
      } else {
        camera = ortho;
        const half = d * 0.6;
        resizeOrtho(half);
        ortho.position.set(center.x, clip.constant + 20, center.z);
        ortho.up.set(0, 0, -1);
        ortho.lookAt(center.x, 0, center.z);
        controls.object = ortho;
        controls.enableRotate = false;
        controls.target.set(center.x, 0, center.z);
        controls.enabled = true;
        controls.update();
      }
    }
    setTitle();
  }

  let orthoHalf = 10;
  function resizeOrtho(half = orthoHalf) {
    orthoHalf = half;
    const a = wrap.clientWidth / Math.max(1, wrap.clientHeight);
    ortho.left = -half * a;
    ortho.right = half * a;
    ortho.top = half;
    ortho.bottom = -half;
    ortho.updateProjectionMatrix();
  }

  function setTitle() {
    const label = mode === 'pano' ? current.name : mode === 'dollhouse' ? 'Dollhouse' : 'Floor plan';
    const t = document.getElementById('view-title');
    if (t) {
      t.textContent = label;
    }
  }

  // ---------- guided tour ----------
  const gcfg = site.guidedTour || {};
  const route = (gcfg.route?.length ? gcfg.route : sweeps.map((x) => ({ room: x.id })))
    .map((r) => ({ ...r, sweep: sweeps.find((x) => x.id === r.room) }))
    .filter((r) => r.sweep);
  const guide = { playing: false, index: -1, run: 0 };
  const caption = document.createElement('div');
  caption.className = 'guide-caption';
  caption.hidden = true;
  caption.setAttribute('aria-live', 'polite');
  wrap.append(caption);

  // Slow look-around at a stop; ends early if the run is cancelled (pause, next, previous).
  function dwell(run, seconds, turnDeg) {
    return new Promise((resolve) => {
      const t0 = performance.now();
      const y0 = yaw;
      const total = seconds * 1000;
      const frame = () => {
        if (disposed || run !== guide.run) {
          return resolve(false);
        }
        const t = Math.min(1, (performance.now() - t0) / total);
        // Ease in and out of the turn so it feels like a person looking around.
        yaw = y0 - ((turnDeg * Math.PI) / 180) * (0.5 - Math.cos(t * Math.PI) / 2);
        persp.rotation.set(pitch, yaw, 0);
        if (t < 1) {
          requestAnimationFrame(frame);
        } else {
          resolve(true);
        }
      };
      requestAnimationFrame(frame);
    });
  }

  async function playFrom(i) {
    const run = ++guide.run;
    guide.playing = true;
    updateGuideUi();
    for (guide.index = Math.max(0, i); guide.index < route.length; guide.index++) {
      const stop = route[guide.index];
      showCaption(stop);
      while (busy) {
        await new Promise((r) => setTimeout(r, 50));
      }
      if (run !== guide.run) {
        return;
      }
      if (mode !== 'pano' || current !== stop.sweep) {
        await go(stop.sweep.id);
      }
      if (run !== guide.run) {
        return;
      }
      const ok = await dwell(run, stop.dwell ?? gcfg.dwell ?? 7, reduceMotion ? 0 : (stop.turn ?? gcfg.turn ?? 70));
      if (!ok) {
        return;
      }
    }
    guide.index = route.length - 1;
    stopGuide();
    caption.hidden = true;
    setMode('dollhouse'); // the tour ends by pulling back out to the dollhouse
    toast('That was the whole tour. Click anywhere to go back in, or press Play tour to see it again.');
  }

  function showCaption(stop) {
    caption.hidden = false;
    caption.innerHTML = '';
    const t = document.createElement('strong');
    t.textContent = stop.sweep.name;
    const c = document.createElement('span');
    c.textContent = stop.caption || '';
    const n = document.createElement('em');
    n.textContent = `${guide.index + 1} / ${route.length}`;
    caption.append(t, c, n);
  }

  function stopGuide() {
    guide.run++;
    guide.playing = false;
    updateGuideUi();
  }

  // Visitor input hands control back.
  function handBack() {
    if (guide.playing) {
      stopGuide();
    }
  }

  function step(delta) {
    const base = guide.index < 0 ? route.findIndex((r) => r.sweep === current) : guide.index;
    const i = Math.max(0, Math.min(route.length - 1, base + delta));
    if (guide.playing) {
      playFrom(i);
    } else {
      guide.index = i;
      showCaption(route[i]);
      go(route[i].sweep.id);
    }
  }

  // ---------- UI ----------
  const modeBtns = [];
  const modeLabels = coarse ? [['pano', '360'], ['dollhouse', '3D'], ['floorplan', 'Plan']] : [['pano', '360'], ['dollhouse', 'Dollhouse'], ['floorplan', 'Floor plan']];
  for (const [m, label] of modeLabels) {
    const b = document.createElement('button');
    b.className = 'pill mode-btn';
    b.dataset.mode = m;
    b.textContent = label;
    b.setAttribute('aria-label', { pano: '360 view', dollhouse: 'Dollhouse view', floorplan: 'Floor plan' }[m]);
    b.addEventListener('click', () => {
      handBack();
      if (m === 'pano') {
        go(current.id);
        if (mode !== 'pano') {
          texture(current).then((t) => enterPano(current, t));
        }
      } else {
        setMode(m);
      }
    });
    actions.append(b);
    modeBtns.push(b);
  }

  const floorBar = document.createElement('div');
  floorBar.className = 'floor-bar';
  floorBar.hidden = true;
  const floorBtn = (n, label) => {
    const b = document.createElement('button');
    b.className = 'pill';
    b.textContent = label;
    b.dataset.floor = n == null ? 'all' : String(n);
    b.addEventListener('click', () => {
      cutFloor = n;
      clip.constant = cutHeight(n);
      if (mode === 'floorplan') {
        ortho.position.y = clip.constant + 20;
      }
    });
    floorBar.append(b);
  };
  floorBtn(null, 'All');
  for (const f of floorMarks) {
    floorBtn(f.n, coarse ? `${f.n}F` : `Floor ${f.n}`);
  }
  wrap.append(floorBar);

  const guideBar = document.createElement('div');
  guideBar.className = 'guide-bar';
  const gBtn = (cls, label, aria, fn) => {
    const b = document.createElement('button');
    b.className = 'pill ' + cls;
    b.textContent = label;
    b.setAttribute('aria-label', aria);
    b.addEventListener('click', fn);
    guideBar.append(b);
    return b;
  };
  const prevBtn = gBtn('guide-prev', '‹', 'Previous stop', () => step(-1));
  const playBtn = gBtn('guide-play', '▶ Play tour', 'Play the guided tour', () => {
    if (guide.playing) {
      stopGuide();
    } else {
      playFrom(guide.index >= 0 && guide.index < route.length - 1 ? guide.index : 0);
    }
  });
  const nextBtn = gBtn('guide-next', '›', 'Next stop', () => step(1));
  function updateGuideUi() {
    playBtn.textContent = guide.playing ? '❚❚ Pause' : '▶ Play tour';
    playBtn.setAttribute('aria-label', guide.playing ? 'Pause the guided tour' : 'Play the guided tour');
    playBtn.setAttribute('aria-pressed', String(guide.playing));
    prevBtn.hidden = nextBtn.hidden = guide.index < 0 && !guide.playing;
  }
  guideBar.hidden = route.length < 2;
  updateGuideUi();

  // Cover: the tour opens on the dollhouse from outside with a big Play button.
  const cover = document.createElement('div');
  cover.className = 'cover';
  const coverBtn = document.createElement('button');
  coverBtn.className = 'cover-play';
  coverBtn.setAttribute('aria-label', 'Start the 3D tour');
  coverBtn.innerHTML = '<span aria-hidden="true">▶</span>';
  const coverText = document.createElement('p');
  coverText.textContent = coarse ? 'Tap to step inside. Best on Wi-Fi.' : 'Click to step inside';
  cover.append(coverBtn, coverText);
  coverBtn.addEventListener('click', () => go((firstStop || sweeps[0]).id));
  wrap.append(cover);
  wrap.append(guideBar);

  const hint = document.createElement('div');
  hint.className = 'explore-hint' + (coarse ? ' touch' : '');
  hint.innerHTML = coarse
    ? 'Drag to look · tap where you want to go'
    : '<strong>Drag to look around</strong><br>Click where you want to go · Esc to leave';
  hint.hidden = true; // shown once you are inside (the cover has its own text)
  wrap.append(hint);

  // ---------- navigation: drag to look, click a surface to glide to the nearest visible sweep ----------
  const el = renderer.domElement;
  const raycaster = new THREE.Raycaster();
  raycaster.firstHitOnly = true;
  // A ring that sits on whatever surface is under the pointer (floor, wall, furniture).
  const cursor = new THREE.Mesh(
    new THREE.RingGeometry(0.2, 0.28, 40),
    new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthTest: false, side: THREE.DoubleSide }),
  );
  cursor.renderOrder = 21;
  cursor.visible = false;
  scene.add(cursor);
  const nrm = new THREE.Vector3();
  const nmat = new THREE.Matrix3();

  function ndcOf(e) {
    const r = el.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }
  // The model surface under the pointer (below the cut in dollhouse / floor plan).
  function surfaceAt(e) {
    camera.updateMatrixWorld();
    raycaster.setFromCamera(ndcOf(e), camera);
    raycaster.firstHitOnly = mode === 'pano';
    const hits = raycaster.intersectObjects(visibleMeshes, false);
    return hits.find((h) => mode === 'pano' || h.point.y <= clip.constant) || null;
  }
  function placeCursor(hit) {
    if (!hit || !hit.face) {
      cursor.visible = false;
      return;
    }
    nrm.copy(hit.face.normal).applyMatrix3(nmat.getNormalMatrix(hit.object.matrixWorld)).normalize();
    if (nrm.dot(raycaster.ray.direction) > 0) {
      nrm.negate();
    }
    cursor.position.copy(hit.point).addScaledVector(nrm, 0.02);
    cursor.lookAt(cursor.position.clone().add(nrm));
    cursor.visible = true;
  }
  // Is there a clear line from one sweep to another (no wall or floor in between)?
  const losRay = new THREE.Raycaster();
  losRay.firstHitOnly = true;
  function canSee(from, to) {
    const d = from.distanceTo(to);
    losRay.set(from, to.clone().sub(from).normalize());
    losRay.far = d;
    const hit = losRay.intersectObjects(visibleMeshes, false)[0];
    return !hit || hit.distance > d - 0.3;
  }
  // The sweep to go to for a clicked point: nearest to it (same floor first) that you can see from here.
  function sweepFor(point) {
    const dist = (s) => Math.hypot(s.pos.x - point.x, s.pos.z - point.z) + Math.abs(s.floorY - point.y) * 3;
    const list = sweeps.filter((s) => mode !== 'pano' || s !== current).sort((p, q) => dist(p) - dist(q));
    if (mode !== 'pano') {
      return list[0] || null;
    }
    return list.find((s) => canSee(current.pos, s.pos)) || null;
  }

  let drag = null;
  el.addEventListener(
    'wheel',
    (e) => {
      handBack();
      if (mode === 'pano') {
        persp.fov = Math.max(35, Math.min(90, persp.fov + e.deltaY * 0.03));
        persp.updateProjectionMatrix();
      }
    },
    { passive: true },
  );
  el.addEventListener('pointerdown', (e) => {
    handBack();
    drag = { x: e.clientX, y: e.clientY, moved: false, yaw, pitch };
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag) {
      // Hover: the ring follows the pointer (mouse only; on touch it shows where you tapped).
      if (e.pointerType === 'mouse' && !busy) {
        placeCursor(surfaceAt(e));
      }
      return;
    }
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) {
      drag.moved = true;
      cursor.visible = false;
    }
    if (mode !== 'pano') {
      return; // the orbit controls handle dollhouse / floor plan drags
    }
    const k = (persp.fov * Math.PI) / 180 / el.clientHeight;
    yaw = drag.yaw + dx * k;
    pitch = Math.max(-1.4, Math.min(1.4, drag.pitch + dy * k));
    persp.rotation.set(pitch, yaw, 0);
  });
  el.addEventListener('pointerleave', () => {
    cursor.visible = false;
  });
  el.addEventListener('pointerup', (e) => {
    const wasDrag = drag?.moved;
    drag = null;
    if (wasDrag || busy) {
      return;
    }
    // A sweep marker clicked directly wins.
    raycaster.setFromCamera(ndcOf(e), camera);
    const ringHit = raycaster.intersectObjects(rings, false)[0];
    if (ringHit) {
      cursor.visible = false;
      go(ringHit.object.userData.sweep.id);
      return;
    }
    const hit = surfaceAt(e);
    placeCursor(hit);
    if (!hit) {
      return;
    }
    const s = sweepFor(hit.point);
    if (s) {
      cursor.visible = false;
      go(s.id);
    }
  });
  // Any key (other than on a button) hands the guided tour back; Esc is handled by the page (leave).
  // Arrow keys: Left/Right turn; Up/Down step to the next point ahead / behind (in sight).
  function stepDir(sign) {
    const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)).multiplyScalar(sign);
    let best = null;
    for (const t of sweeps) {
      if (t === current) {
        continue;
      }
      const d = t.pos.clone().sub(current.pos);
      d.y = 0;
      const dist = d.length();
      const cos = d.normalize().dot(fwd);
      if (cos > 0.7 && canSee(current.pos, t.pos)) {
        const score = dist / cos;
        if (!best || score < best.score) {
          best = { t, score };
        }
      }
    }
    if (best) {
      go(best.t.id);
    }
  }
  const onKey = (e) => {
    if (e.code === 'Escape' || e.target.closest?.('button, a, input')) {
      return;
    }
    handBack();
    if (mode !== 'pano' || busy) {
      return;
    }
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      yaw = yaw + (e.code === 'ArrowLeft' ? 0.15 : -0.15);
      persp.rotation.set(pitch, yaw, 0);
      e.preventDefault();
    } else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      stepDir(e.code === 'ArrowUp' ? 1 : -1);
      e.preventDefault();
    }
  };
  window.addEventListener('keydown', onKey);

  // ---------- loop ----------
  function resize() {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    renderer.setSize(w, h, false);
    persp.aspect = w / Math.max(1, h);
    persp.updateProjectionMatrix();
    resizeOrtho();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(wrap);
  resize();

  await texture(current); // the first stop's 360 is ready before Play
  loading.remove();
  setMode('dollhouse');

  renderer.setAnimationLoop(() => {
    if (controls.enabled) {
      controls.update();
    }
    sky.position.copy(camera.position);
    renderer.render(scene, camera);
  });

  if (new URLSearchParams(location.search).has('debug')) {
    window.__explore = {
      sweeps: () => sweeps.map((s) => s.id),
      current: () => current.id,
      mode: () => mode,
      cover: () => !cover.hidden,
      ringsShown: () => rings.filter((r) => r.visible).map((r) => r.userData.sweep.id),
      busy: () => busy,
      go,
      setMode,
      guide: () => ({ playing: guide.playing, index: guide.index, stops: route.map((r) => r.room) }),
      yaw: () => yaw,
      cursor: () => cursor.visible,
      // Screen position (client px) of a world point, for tests that click the model.
      screenOf: (x, y, z) => {
        camera.updateMatrixWorld();
        const v = new THREE.Vector3(x, y, z).project(camera);
        const r = el.getBoundingClientRect();
        return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, behind: v.z > 1 };
      },
      // Turn the 360 view to face a world point.
      lookAt: (x, y, z) => {
        const d = new THREE.Vector3(x, y, z).sub(persp.position);
        yaw = Math.atan2(-d.x, -d.z);
        pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
        persp.rotation.set(pitch, yaw, 0);
        persp.updateMatrixWorld();
      },
      // Which sweep a click on this world point would go to (null = none visible).
      pick: (x, y, z) => sweepFor(new THREE.Vector3(x, y, z))?.id ?? null,
      sweepPos: (id) => {
        const s = sweeps.find((x) => x.id === id);
        return s && { x: s.pos.x, y: s.floorY, z: s.pos.z };
      },
      cut: () => clip.constant,
      camera: () => ({ x: camera.position.x, y: camera.position.y, z: camera.position.z, ortho: camera === ortho }),
    };
  }

  return {
    unmount() {
      disposed = true;
      renderer.setAnimationLoop(null);
      ro.disconnect();
      window.removeEventListener('keydown', onKey);
      controls.dispose();
      scene.traverse((o) => {
        if (o.isMesh) {
          o.geometry.disposeBoundsTree?.();
          o.geometry.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) {
            for (const v of Object.values(m)) {
              if (v && v.isTexture) {
                v.dispose();
              }
            }
            m.dispose();
          }
        }
      });
      for (const p of texCache.values()) {
        p.then((t) => t.dispose()).catch(() => {});
      }
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      delete window.__explore;
    },
  };
}
