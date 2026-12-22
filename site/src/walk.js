// Walk mode: first-person walk through the 3D house.
// Desktop: click to look (pointer lock), WASD / arrows to move, Shift to run.
// Phone: left thumb joystick moves, drag anywhere else to look.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { buildPreviewHouse } from './preview-house.js';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const EYE = 1.6; // m
const RADIUS = 0.28; // body radius, m
const STEP = 0.42; // tallest step we walk up, m
const WALK = 1.6; // m/s
const RUN = 3.4; // m/s
const GRAVITY = 9.8;
const NO_COLLIDE = /(door|tree|plant|grass|leaf|leaves|foliage|flower|curtain|light|lamp)/i;

export async function mount({ stage, actions, site, toast, leave }) {
  const coarse = matchMedia('(pointer: coarse)').matches;

  const wrap = document.createElement('div');
  wrap.className = 'walk';
  stage.append(wrap);

  const renderer = new THREE.WebGLRenderer({ antialias: !coarse, powerPreference: 'high-performance' });
  const maxRatio = coarse ? 1.5 : 2;
  let ratio = Math.min(window.devicePixelRatio || 1, maxRatio);
  renderer.setPixelRatio(ratio);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.9;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  wrap.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#bfe0ee');
  scene.fog = new THREE.Fog('#bfe0ee', 60, 220);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.35;
  scene.add(new THREE.HemisphereLight('#eaf6ff', '#6b7a5a', 0.7));
  const sun = new THREE.DirectionalLight('#fff3e0', 2.0);
  sun.position.set(20, 30, 15);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(coarse ? 75 : 70, 1, 0.05, 400);
  camera.rotation.order = 'YXZ';

  // ---------- load the house ----------
  const loading = document.createElement('div');
  loading.className = 'loading overlay';
  loading.innerHTML = '<span class="spinner"></span><span class="pct">Loading the house…</span>';
  wrap.append(loading);

  const colliders = [];
  let spawn = { x: 6, y: 0, z: 18, yaw: 0 };
  let isPreview = false;

  if (site.model) {
    // three.js ships the Draco/Basis decoders; Vite bundles them (no CDN).
    const draco = new DRACOLoader();
    const ktx2 = new KTX2Loader().detectSupport(renderer);
    const loader = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder);
    const pct = loading.querySelector('.pct');
    const useMobile = coarse && site.model.mobileUrl;
    const url = useMobile ? site.model.mobileUrl : site.model.url;
    const bytes = useMobile ? site.model.mobileBytes : site.model.bytes;
    const gltf = await loader.loadAsync(url, (e) => {
      const total = e.total || bytes;
      if (total) {
        pct.textContent = `Loading the house… ${Math.round((e.loaded / total) * 100)}%`;
      }
    });
    draco.dispose();
    ktx2.dispose();
    const root = gltf.scene;
    scene.add(root);
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      o.matrixAutoUpdate = false;
      if (o.isMesh) {
        o.geometry.computeBoundsTree();
        if (!NO_COLLIDE.test(o.name) && !NO_COLLIDE.test(o.parent?.name || '')) {
          colliders.push(o);
        }
      }
    });
    if (site.model.spawn) {
      spawn = site.model.spawn;
    } else {
      // House bounds without huge flat parts (ground, terrain): stand 5 m in front.
      const box = new THREE.Box3();
      const mb = new THREE.Box3();
      const size = new THREE.Vector3();
      root.traverse((o) => {
        if (o.isMesh) {
          mb.setFromObject(o).getSize(size);
          if (size.x < 50 && size.z < 50) {
            box.union(mb);
          }
        }
      });
      if (box.isEmpty()) {
        box.setFromObject(root);
      }
      const c = box.getCenter(new THREE.Vector3());
      spawn = { x: c.x, y: box.min.y, z: box.max.z + 5, yaw: 0 };
    }
  } else {
    isPreview = true;
    const preview = buildPreviewHouse();
    scene.add(preview.group);
    preview.group.updateMatrixWorld(true);
    preview.group.traverse((o) => {
      o.matrixAutoUpdate = false;
      if (o.isMesh) {
        o.geometry.computeBoundsTree();
        if (o.userData.collide !== false) {
          colliders.push(o);
        }
      }
    });
    spawn = preview.spawn;
  }
  loading.remove();

  // ---------- player ----------
  const pos = new THREE.Vector3();
  let yaw = 0;
  let pitch = 0;
  let vy = 0;
  let ghost = false;

  function reset() {
    pos.set(spawn.x, spawn.y, spawn.z);
    yaw = spawn.yaw || 0;
    pitch = -0.05;
    vy = 0;
    settle();
  }

  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const tmp = new THREE.Vector3();
  const down = new THREE.Vector3(0, -1, 0);

  function groundAt(x, y, z) {
    ray.set(tmp.set(x, y + STEP + 0.05, z), down);
    ray.far = 60;
    const hit = ray.intersectObjects(colliders, false)[0];
    return hit ? hit.point.y : -Infinity;
  }

  function settle() {
    const g = groundAt(pos.x, pos.y + 30, pos.z);
    if (g > -Infinity) {
      pos.y = g;
    }
  }

  const HEIGHTS = [STEP + 0.08, 1.0, 1.65];
  const dir = new THREE.Vector3();
  const nrm = new THREE.Vector3();

  // Move horizontally by (dx, dz) with wall sliding.
  function moveFlat(dx, dz) {
    let mx = dx;
    let mz = dz;
    for (let pass = 0; pass < 3; pass++) {
      const len = Math.hypot(mx, mz);
      if (len < 1e-5) {
        return;
      }
      dir.set(mx / len, 0, mz / len);
      let nearest = null;
      for (const h of HEIGHTS) {
        ray.set(tmp.set(pos.x, pos.y + h, pos.z), dir);
        ray.far = len + RADIUS;
        const hit = ray.intersectObjects(colliders, false)[0];
        if (hit && (!nearest || hit.distance < nearest.distance)) {
          nearest = hit;
        }
      }
      if (!nearest) {
        pos.x += mx;
        pos.z += mz;
        return;
      }
      // Walk up to the wall, then slide along it.
      const allowed = Math.max(0, nearest.distance - RADIUS);
      pos.x += dir.x * allowed;
      pos.z += dir.z * allowed;
      nrm.copy(nearest.face.normal).transformDirection(nearest.object.matrixWorld);
      nrm.y = 0;
      if (nrm.lengthSq() < 1e-6) {
        return;
      }
      nrm.normalize();
      if (nrm.dot(dir) > 0) {
        nrm.negate();
      }
      const rest = len - allowed;
      const rx = dir.x * rest;
      const rz = dir.z * rest;
      const into = rx * nrm.x + rz * nrm.z;
      mx = rx - nrm.x * into;
      mz = rz - nrm.z * into;
    }
  }

  // ---------- input ----------
  const keys = new Set();
  const joy = { x: 0, y: 0 };

  function onKeyDown(e) {
    if (e.target.closest?.('input, textarea')) {
      return;
    }
    keys.add(e.code);
    if (e.code === 'Escape') {
      leave(); // Esc always gets you out of walk mode
      return;
    }
    if (e.code === 'KeyG') {
      ghost = !ghost;
      toast(ghost ? 'Ghost mode: walk through walls' : 'Ghost mode off');
    }
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
  }
  function onKeyUp(e) {
    keys.delete(e.code);
  }
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => keys.clear());

  const canvas = renderer.domElement;
  canvas.style.touchAction = 'none';

  // Look: drag with the mouse or a finger. No pointer lock, so the cursor and
  // the back arrow stay usable at all times (pointer lock trapped visitors).
  const LOOK = coarse ? 0.0055 : 0.0028;
  function look(dx, dy) {
    yaw -= dx * LOOK;
    pitch -= dy * LOOK;
    pitch = Math.max(-1.35, Math.min(1.35, pitch));
  }

  const drags = new Map(); // pointerId -> last {x, y}
  canvas.addEventListener('pointerdown', (e) => {
    if (!coarse) {
      hint.classList.add('hide');
    }
    drags.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    const d = drags.get(e.pointerId);
    if (!d) {
      return;
    }
    look(e.clientX - d.x, e.clientY - d.y);
    d.x = e.clientX;
    d.y = e.clientY;
  });
  const endDrag = (e) => drags.delete(e.pointerId);
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // Joystick (touch screens only).
  const stick = document.createElement('div');
  stick.className = 'stick';
  stick.innerHTML = '<div class="knob"></div>';
  const knob = stick.firstChild;
  if (coarse) {
    wrap.append(stick);
  }
  let stickId = null;
  let stickC = { x: 0, y: 0 };
  const STICK_R = 48;
  stick.addEventListener('pointerdown', (e) => {
    stickId = e.pointerId;
    const r = stick.getBoundingClientRect();
    stickC = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    try {
      stick.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic or already-released pointer; moving still works without capture.
    }
    moveStick(e);
  });
  function moveStick(e) {
    if (e.pointerId !== stickId) {
      return;
    }
    let dx = e.clientX - stickC.x;
    let dy = e.clientY - stickC.y;
    const d = Math.hypot(dx, dy);
    if (d > STICK_R) {
      dx = (dx / d) * STICK_R;
      dy = (dy / d) * STICK_R;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    joy.x = dx / STICK_R;
    joy.y = dy / STICK_R;
  }
  stick.addEventListener('pointermove', moveStick);
  const endStick = (e) => {
    if (e.pointerId === stickId) {
      stickId = null;
      joy.x = 0;
      joy.y = 0;
      knob.style.transform = '';
    }
  };
  stick.addEventListener('pointerup', endStick);
  stick.addEventListener('pointercancel', endStick);

  // ---------- UI ----------
  const hint = document.createElement('div');
  hint.className = 'walk-hint' + (coarse ? ' touch' : '');
  hint.innerHTML = coarse
    ? 'Left thumb: walk &nbsp;·&nbsp; drag: look around'
    : '<strong>Drag to look around</strong><br>W A S D or arrow keys to walk · Shift to run · Esc to leave';
  wrap.append(hint);
  if (coarse) {
    setTimeout(() => hint.classList.add('hide'), 6000);
  }

  if (isPreview) {
    const tag = document.createElement('div');
    tag.className = 'badge';
    tag.textContent = 'Preview model: add your own model to replace it';
    wrap.append(tag);
  }

  const resetBtn = document.createElement('button');
  resetBtn.className = 'pill';
  resetBtn.textContent = 'Start over';
  resetBtn.addEventListener('click', reset);
  actions.append(resetBtn);

  // ---------- loop ----------
  function resize() {
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(wrap);
  resize();
  reset();

  const clock = new THREE.Clock();
  let frames = 0;
  let acc = 0;

  function tick() {
    const dt = Math.min(clock.getDelta(), 0.1);

    // Adaptive resolution: drop pixel ratio if frames get slow.
    acc += dt;
    frames++;
    if (acc > 2) {
      const fps = frames / acc;
      if (fps < 40 && ratio > 0.75) {
        ratio = Math.max(0.75, ratio - 0.25);
        renderer.setPixelRatio(ratio);
        resize();
      } else if (fps > 57 && ratio < Math.min(window.devicePixelRatio || 1, maxRatio)) {
        ratio = Math.min(ratio + 0.25, Math.min(window.devicePixelRatio || 1, maxRatio));
        renderer.setPixelRatio(ratio);
        resize();
      }
      acc = 0;
      frames = 0;
    }

    let f = 0;
    let s = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) {
      f += 1;
    }
    if (keys.has('KeyS') || keys.has('ArrowDown')) {
      f -= 1;
    }
    if (keys.has('KeyD')) {
      s += 1;
    }
    if (keys.has('KeyA')) {
      s -= 1;
    }
    // Arrow left/right turn (handy without a mouse).
    if (keys.has('ArrowLeft')) {
      yaw += 1.8 * dt;
    }
    if (keys.has('ArrowRight')) {
      yaw -= 1.8 * dt;
    }
    f -= joy.y;
    s += joy.x;
    const mag = Math.hypot(f, s);
    if (mag > 1) {
      f /= mag;
      s /= mag;
    }
    const run = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(joy.x, joy.y) > 0.95;
    const speed = (run ? RUN : WALK) * dt;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const dx = (-sin * f + cos * s) * speed;
    const dz = (-cos * f - sin * s) * speed;

    if (ghost) {
      pos.x += dx;
      pos.z += dz;
      pos.y += ((keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0)) * speed;
    } else {
      const bx = pos.x;
      const bz = pos.z;
      moveFlat(dx, dz);
      let g = groundAt(pos.x, pos.y, pos.z);
      if (g === -Infinity) {
        // Edge of the model: nothing to stand on, so don't step there.
        pos.x = bx;
        pos.z = bz;
        g = groundAt(pos.x, pos.y, pos.z);
      }
      if (g === -Infinity) {
        g = pos.y;
      }
      if (g > pos.y - 0.02 && g <= pos.y + STEP + 0.01) {
        pos.y = g; // on the floor or stepping up a stair
        vy = 0;
      } else {
        vy -= GRAVITY * dt;
        pos.y += vy * dt;
        if (pos.y < g) {
          pos.y = g;
          vy = 0;
        }
        if (pos.y < -20) {
          reset();
        }
      }
    }

    camera.position.set(pos.x, pos.y + EYE, pos.z);
    camera.rotation.set(pitch, yaw, 0);
    renderer.render(scene, camera);
  }
  renderer.setAnimationLoop(tick);

  // Test hook (only with ?debug in the URL): lets the Playwright test check walking.
  if (new URLSearchParams(location.search).has('debug')) {
    window.__walk = {
      pos: () => ({ x: pos.x, y: pos.y, z: pos.z, yaw }),
      place: (x, y, z, newYaw) => {
        pos.set(x, y, z);
        yaw = newYaw;
        vy = 0;
      },
      ratio: () => ratio,
    };
  }

  return {
    unmount() {
      renderer.setAnimationLoop(null);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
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
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
