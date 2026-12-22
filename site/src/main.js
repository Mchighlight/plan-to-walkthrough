import './style.css';

// Each view is its own chunk, so the landing page stays light.
const VIEWS = {
  tour: { title: '360° tour', load: () => import('./tour.js') },
  explore: { title: '3D tour', load: () => import('./explore.js') },
  photos: { title: 'Photos', load: () => import('./gallery.js') },
  video: { title: 'Video', load: () => import('./video.js') },
};

const SITE_TITLE = document.title;
// Blurred hero while the full image loads (set here so the build keeps the path relative).
document.documentElement.style.setProperty('--hero-blur', 'url("media/share/hero-blur.webp")');
const home = document.getElementById('home');
const view = document.getElementById('view');
const stage = document.getElementById('stage');
const titleEl = document.getElementById('view-title');
const actions = document.getElementById('bar-actions');
const fsBtn = document.getElementById('fullscreen');
const toastEl = document.getElementById('toast');

let sitePromise = null;
let siteText = '';
let siteFetchedAt = 0;
let current = null; // { name, instance }
let routeSeq = 0;
let lastName = null; // view shown before this route (null on first load)
let enteredFromHome = false; // true when the landing page is the history entry behind this view

// The room/photo list changes with every deploy, so never take it from the browser cache.
function fetchSite() {
  return fetch('media/site.json', { cache: 'no-store' }).then((r) => {
    if (!r.ok) {
      throw new Error('site.json ' + r.status);
    }
    return r.text();
  });
}

export function getSite() {
  if (!sitePromise) {
    sitePromise = fetchSite().then((text) => {
      siteText = text;
      siteFetchedAt = Date.now();
      return JSON.parse(text);
    });
    sitePromise.catch(() => {
      sitePromise = null; // let the next view try again
    });
  }
  return sitePromise;
}

// A tab or home-screen app can stay open across deploys. When it comes back into view,
// fetch the list again; if it changed, redraw the tour or photo grid in place.
async function refreshSite() {
  if (!siteText || Date.now() - siteFetchedAt < 5000) {
    return;
  }
  siteFetchedAt = Date.now();
  let text;
  try {
    text = await fetchSite();
  } catch {
    return;
  }
  if (text === siteText) {
    return;
  }
  siteText = text;
  sitePromise = Promise.resolve(JSON.parse(text));
  if (current && (current.name === 'tour' || current.name === 'photos')) {
    try {
      current.instance?.unmount?.();
    } catch (err) {
      console.error(err);
    }
    current = null;
    stage.replaceChildren();
    actions.replaceChildren();
    stage.className = 'stage';
    route();
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    refreshSite();
  }
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    refreshSite();
  }
});

let toastTimer = 0;
export function toast(text, ms = 3200) {
  toastEl.textContent = text;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('show');
  }, ms);
}

function parseHash() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  return { name: parts[0] || '', arg: decodeURIComponent(parts[1] || '') };
}

async function route() {
  const seq = ++routeSeq;
  const { name, arg } = parseHash();
  const spec = VIEWS[name];
  if (spec && lastName === '') {
    enteredFromHome = true;
  } else if (!spec) {
    enteredFromHome = false;
  }
  lastName = name;

  if (current && (!spec || current.name !== name)) {
    try {
      current.instance?.unmount?.();
    } catch (err) {
      console.error(err); // never let a cleanup error keep the visitor in a view
    }
    current = null;
    stage.replaceChildren();
    actions.replaceChildren();
    stage.className = 'stage';
  }

  if (!spec) {
    view.hidden = true;
    home.hidden = false;
    document.title = SITE_TITLE;
    return;
  }

  if (current && current.name === name) {
    current.instance?.update?.(arg);
    return;
  }

  home.hidden = true;
  view.hidden = false;
  titleEl.textContent = spec.title;
  document.title = spec.title + ' · ' + SITE_TITLE;
  stage.innerHTML = '<div class="loading"><span class="spinner"></span>Loading…</div>';

  try {
    const [mod, site] = await Promise.all([spec.load(), getSite()]);
    if (seq !== routeSeq) {
      return;
    }
    stage.replaceChildren();
    const instance = await mod.mount({ stage, actions, site, arg, setTitle, toast, leave: goHome });
    if (seq !== routeSeq) {
      instance?.unmount?.();
      return;
    }
    current = { name, instance };
  } catch (err) {
    console.error(err);
    stage.innerHTML = '<div class="loading">Sorry, this part did not load. Check your connection and try again.</div>';
  }
}

function setTitle(text) {
  titleEl.textContent = text;
}

// Full screen: element fullscreen where the browser has it (desktop, Android).
// iPhone Safari has no element fullscreen; there the home-screen app runs full screen.
const canFullscreen = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
if (canFullscreen) {
  fsBtn.hidden = false;
  fsBtn.addEventListener('click', () => {
    const el = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } else {
      (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: 'hide' })?.catch?.(() => {});
    }
  });
}

// Back to the landing page. Steps back in history when the landing page is the
// previous entry (so the browser Back button doesn't bounce into the view again);
// otherwise (opened by a direct link) replaces the entry.
function goHome() {
  if (view.hidden) {
    return;
  }
  if (enteredFromHome) {
    history.back();
    // Safety net: if the browser didn't move, go home in place.
    setTimeout(() => {
      if (!view.hidden && parseHash().name) {
        history.replaceState(null, '', location.pathname + location.search);
        route();
      }
    }, 700);
    return;
  }
  history.replaceState(null, '', location.pathname + location.search);
  route();
}

document.getElementById('back').addEventListener('click', (e) => {
  e.preventDefault();
  goHome();
});

window.addEventListener('hashchange', route);
route();

// Esc leaves any view (an open photo closes first: the gallery handles that Esc itself).
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !view.hidden && !document.querySelector('.lightbox:not([hidden])')) {
    goHome();
  }
});

// The Play / Start button opens the 3D tour at its first point when the site has a house model,
// otherwise the 360° room viewer. The second button offers the other one.
const startBtn = document.getElementById('start');
const altBtn = document.getElementById('alt-tour');
const hasModel = (site) => !!site?.model?.parts?.length;
startBtn.addEventListener('click', (e) => {
  e.preventDefault();
  getSite()
    .then((site) => {
      location.hash = hasModel(site) ? 'explore' : 'tour';
    })
    .catch(() => {
      location.hash = 'tour';
    });
});
getSite()
  .then((site) => {
    if (hasModel(site)) {
      startBtn.href = '#explore';
      altBtn.href = '#tour';
      altBtn.textContent = '360° rooms';
    } else {
      altBtn.hidden = true;
    }
  })
  .catch(() => {});

// Warm the site data while the visitor reads the landing page.
if ('requestIdleCallback' in window) {
  requestIdleCallback(() => getSite().catch(() => {}));
} else {
  setTimeout(() => getSite().catch(() => {}), 800);
}
