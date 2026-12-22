import { Viewer } from '@photo-sphere-viewer/core';
import { VirtualTourPlugin } from '@photo-sphere-viewer/virtual-tour-plugin';
import { GyroscopePlugin } from '@photo-sphere-viewer/gyroscope-plugin';
import '@photo-sphere-viewer/core/index.css';
import '@photo-sphere-viewer/virtual-tour-plugin/index.css';

const deg = (d) => (d * Math.PI) / 180;

// 8K panoramas only where the GPU and screen can use them; phones get 4K.
function wantFullRes() {
  const coarse = matchMedia('(pointer: coarse)').matches;
  const longSide = Math.max(screen.width, screen.height) * (window.devicePixelRatio || 1);
  let maxTex = 4096;
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    maxTex = gl ? gl.getParameter(gl.MAX_TEXTURE_SIZE) : 4096;
  } catch {
    maxTex = 4096;
  }
  return !coarse && longSide >= 2000 && maxTex >= 8192;
}

export async function mount({ stage, actions, site, arg, setTitle, toast }) {
  const rooms = site.rooms;
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const full = wantFullRes();
  const editMode = new URLSearchParams(location.search).has('edit');

  const nodes = rooms.map((r) => ({
    id: r.id,
    panorama: full ? r.full : r.mobile,
    name: r.name,
    caption: r.name,
    thumbnail: r.thumb,
    links: r.links
      .filter((l) => byId.has(l.to))
      .map((l) => ({ nodeId: l.to, position: { yaw: deg(l.yaw), pitch: 0 } })),
    data: { ready: r.ready, startYaw: r.startYaw || 0 },
  }));

  // "Start tour" opens the most welcoming room that has a real 360 (entry spaces first).
  const START_ORDER = ['front-porch', 'living', 'kitchen', 'dining', 'stairs', 'upstairs-hall'];
  const preferred = START_ORDER.map((id) => byId.get(id)).find((r) => r && r.ready);
  const start = byId.has(arg) ? arg : (preferred || rooms.find((r) => r.ready) || rooms[0]).id;

  const startRoom = byId.get(start);

  const host = document.createElement('div');
  host.className = 'pano';
  stage.append(host);

  const badge = document.createElement('div');
  badge.className = 'badge';
  badge.hidden = true;
  stage.append(badge);

  const viewer = new Viewer({
    container: host,
    loadingTxt: 'Loading…',
    defaultZoomLvl: 20,
    defaultYaw: deg(startRoom.startYaw || 0),
    minFov: 30,
    maxFov: 100,
    mousewheelCtrlKey: false,
    touchmoveTwoFingers: false,
    navbar: ['zoom', 'gyroscope'],
    lang: { gyroscope: 'Look around by moving your phone' },
    plugins: [
      [GyroscopePlugin, { touchmove: true, absolutePosition: false }],
      [VirtualTourPlugin, {
        positionMode: 'manual',
        renderMode: '3d',
        nodes,
        startNodeId: start,
        preload: true,
        transitionOptions: { showLoader: true, speed: '20rpm', effect: 'fade', rotation: true },
      }],
    ],
  });

  const tour = viewer.getPlugin(VirtualTourPlugin);

  // Rooms drawer (works the same on desktop and phone).
  const roomsBtn = document.createElement('button');
  roomsBtn.className = 'pill';
  roomsBtn.textContent = 'Rooms';
  roomsBtn.setAttribute('aria-expanded', 'false');
  actions.append(roomsBtn);

  const drawer = document.createElement('aside');
  drawer.className = 'drawer';
  drawer.hidden = true;
  const floors = [...new Set(rooms.map((r) => r.floor))];
  let html = '';
  for (const f of floors) {
    html += `<h3>${(site.floors || {})[f] || 'Floor ' + f}</h3><ul>`;
    for (const r of rooms.filter((x) => x.floor === f)) {
      html += `<li><button data-room="${r.id}"><img src="${r.thumb}" alt="" loading="lazy" width="96" height="48"><span>${r.name}</span>${r.ready ? '' : '<em>soon</em>'}</button></li>`;
    }
    html += '</ul>';
  }
  drawer.innerHTML = html;
  stage.append(drawer);
  // A thumb that fails to load (e.g. an old page after a deploy) becomes a plain name card.
  drawer.addEventListener('error', (e) => {
    const img = e.target;
    if (img.tagName === 'IMG') {
      const card = document.createElement('span');
      card.className = 'thumb-card';
      card.setAttribute('aria-hidden', 'true');
      card.textContent = img.closest('button')?.querySelector('span')?.textContent || '';
      img.replaceWith(card);
    }
  }, true);

  function toggleDrawer(open) {
    drawer.hidden = !open;
    roomsBtn.setAttribute('aria-expanded', String(open));
  }
  roomsBtn.addEventListener('click', () => toggleDrawer(drawer.hidden));
  drawer.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-room]');
    if (!b) {
      return;
    }
    toggleDrawer(false);
    go(b.dataset.room);
  });

  function go(id) {
    if (byId.has(id) && tour.getCurrentNode()?.id !== id) {
      const r = byId.get(id);
      tour.setCurrentNode(id, r.startYaw ? { rotateTo: { yaw: deg(r.startYaw), pitch: 0 } } : undefined);
    }
  }

  function onNode({ node }) {
    const r = byId.get(node.id);
    setTitle(r.name);
    badge.hidden = r.ready;
    badge.textContent = '360 view coming soon';
    for (const b of drawer.querySelectorAll('button[data-room]')) {
      b.classList.toggle('on', b.dataset.room === node.id);
    }
    const hash = '#tour/' + node.id;
    if (location.hash !== hash) {
      history.replaceState(null, '', hash);
    }
  }
  tour.addEventListener('node-changed', onNode);

  if (editMode) {
    viewer.addEventListener('click', ({ data }) => {
      const y = Math.round((data.yaw * 180) / Math.PI);
      const yaw = y > 180 ? y - 360 : y;
      toast(`yaw ${yaw}°, pitch ${Math.round((data.pitch * 180) / Math.PI)}°`, 6000);
      console.log('[edit]', tour.getCurrentNode().id, { yaw });
    });
  }

  if (!rooms.some((r) => r.ready)) {
    toast('Preview: the room 360s are still being rendered. Hotspots and rooms already work.', 5000);
  }

  return {
    update(id) {
      go(id);
    },
    unmount() {
      viewer.destroy();
    },
  };
}
