// A simple stand-in house used until the real model export arrives.
// Two floors, a front door, a few inside walls and a stair, so walking,
// collision and climbing stairs can be tested. Not the real floor plan.
import * as THREE from 'three';

const W = 12; // width (x), m
const D = 10; // depth (z), m
const H = 2.8; // floor-to-floor, m
const T = 0.15; // wall thickness

export function buildPreviewHouse() {
  const group = new THREE.Group();
  const mats = {
    siding: new THREE.MeshStandardMaterial({ color: '#a8e0d6', roughness: 0.85 }),
    inside: new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.9 }),
    trim: new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }),
    floor: new THREE.MeshStandardMaterial({ color: '#c9a77c', roughness: 0.7 }),
    roof: new THREE.MeshStandardMaterial({ color: '#4a4650', roughness: 0.9, side: THREE.DoubleSide }),
    grass: new THREE.MeshStandardMaterial({ color: '#6fae4f', roughness: 1 }),
    concrete: new THREE.MeshStandardMaterial({ color: '#d9d6cf', roughness: 0.95 }),
    glass: new THREE.MeshStandardMaterial({ color: '#2d4b57', roughness: 0.15, metalness: 0.3 }),
    shutter: new THREE.MeshStandardMaterial({ color: '#2f3a4a', roughness: 0.7 }),
  };

  function box(w, h, d, x, y, z, mat, collide = true) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x + w / 2, y + h / 2, z + d / 2);
    m.userData.collide = collide;
    group.add(m);
    return m;
  }

  // Wall along x at depth z from x0 to x1 with openings [[a, b, top], ...].
  function wallX(z, x0, x1, y0, h, openings, mat) {
    let x = x0;
    const sorted = [...openings].sort((a, b) => a[0] - b[0]);
    for (const [a, b, top] of sorted) {
      if (a > x) {
        box(a - x, h, T, x, y0, z, mat);
      }
      box(b - a, h - top, T, a, y0 + top, z, mat); // header above the opening
      x = b;
    }
    if (x < x1) {
      box(x1 - x, h, T, x, y0, z, mat);
    }
  }
  function wallZ(x, z0, z1, y0, h, openings, mat) {
    let z = z0;
    const sorted = [...openings].sort((a, b) => a[0] - b[0]);
    for (const [a, b, top] of sorted) {
      if (a > z) {
        box(T, h, a - z, x, y0, z, mat);
      }
      box(T, h - top, b - a, x, y0 + top, a, mat);
      z = b;
    }
    if (z < z1) {
      box(T, h, z1 - z, x, y0, z, mat);
    }
  }

  // Ground, walk and driveway.
  box(120, 0.1, 120, -54, -0.1, -50, mats.grass);
  box(1.4, 0.02, 9, 5.0, 0, D, mats.concrete);
  box(6, 0.02, 14, W + 0.5, 0, -2, mats.concrete);

  // Floors.
  box(W, 0.02, D, 0, 0, 0, mats.floor);
  const stairX0 = W - 1.25;
  box(stairX0, 0.2, D, 0, H - 0.2, 0, mats.floor); // 2nd floor, open over the stair
  box(1.25, 0.2, 4.5, stairX0, H - 0.2, 0, mats.floor);

  // Outside walls, both floors (front has the door; window openings are glass panels).
  for (let level = 0; level < 2; level++) {
    const y0 = level * H;
    const door = level === 0 ? [[5.05, 6.05, 2.15]] : [];
    wallX(D - T, 0, W, y0, H, door, mats.siding);
    wallX(0, 0, W, y0, H, [], mats.siding);
    wallZ(0, 0, D, y0, H, [], mats.siding);
    wallZ(W - T, 0, D, y0, H, [], mats.siding);
    // Windows (visual only) with shutters on the front.
    for (const wx of [1.6, 3.4, 7.6, 9.6]) {
      box(1.0, 1.4, 0.04, wx, y0 + 0.9, D + 0.0, mats.glass, false);
      box(1.12, 0.08, 0.06, wx - 0.06, y0 + 2.3, D, mats.trim, false);
      box(0.34, 1.4, 0.05, wx - 0.4, y0 + 0.9, D + 0.02, mats.shutter, false);
      box(0.34, 1.4, 0.05, wx + 1.06, y0 + 0.9, D + 0.02, mats.shutter, false);
    }
  }

  // Inside walls, first floor: across the middle, and one splitting the back.
  wallX(5, 0, stairX0, 0, H - 0.2, [[2, 3.1, 2.1], [7.6, 8.9, 2.1]], mats.inside);
  wallZ(6, 0, 5, 0, H - 0.2, [[2, 3, 2.1]], mats.inside);
  // Stair side wall so you can't walk under the stair.
  wallZ(stairX0 - T, 4.8, D - 1.0, 0, H - 0.2, [], mats.inside);

  // Stair: 16 risers of 0.175 m, treads 0.28 m, rising from the front toward the back.
  const risers = 16;
  const rise = H / risers;
  const run = 0.28;
  for (let i = 0; i < risers; i++) {
    const z = D - 1.0 - (i + 1) * run;
    box(1.25 - T, (i + 1) * rise, run, stairX0, 0, z, mats.trim);
  }

  // Inside walls, second floor.
  wallX(4.9, 0, stairX0, H, H, [[1.5, 2.5, 2.1], [4.5, 5.5, 2.1], [8, 9, 2.1]], mats.inside);
  wallZ(4, 0, 4.9, H, H, [], mats.inside);
  wallZ(8, 0, 4.9, H, H, [], mats.inside);
  // Railing around the stair opening upstairs.
  box(T, 1.0, D - T - 4.5, stairX0 - T, H, 4.5, mats.trim);

  // Porch roof and main roof (visual only).
  box(4.6, 0.12, 2.2, 3.2, H - 0.3, D, mats.roof, false);
  box(0.25, H - 0.3, 0.25, 3.3, 0, D + 1.8, mats.trim);
  box(0.25, H - 0.3, 0.25, 7.6, 0, D + 1.8, mats.trim);
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-0.4, 0);
  roofShape.lineTo(W + 0.4, 0);
  roofShape.lineTo(W / 2, 3.4);
  roofShape.lineTo(-0.4, 0);
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: D + 0.8, bevelEnabled: false });
  const roof = new THREE.Mesh(roofGeo, mats.roof);
  roof.position.set(0, 2 * H, -0.4);
  roof.userData.collide = false;
  group.add(roof);

  // A label so nobody mistakes this for the real design.
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 160;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(29,53,87,0.85)';
  g.beginPath();
  g.roundRect(0, 0, 1024, 160, 40);
  g.fill();
  g.fillStyle = '#ffffff';
  g.font = '600 64px Helvetica, Arial, sans-serif';
  g.textAlign = 'center';
  g.fillText('Preview model', 512, 72);
  g.font = '40px Helvetica, Arial, sans-serif';
  g.fillText('add your own model in the source map', 512, 126);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true }));
  label.scale.set(6, 0.94, 1);
  label.position.set(W / 2, 2 * H + 4.4, D / 2);
  group.add(label);

  return { group, spawn: { x: 5.55, y: 0, z: D + 8, yaw: 0 } };
}
