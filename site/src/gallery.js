// Photo grid + full-screen viewer with swipe, arrow keys and full 4K on demand.

function srcset(files) {
  return Object.entries(files)
    .map(([w, f]) => `${f} ${w}w`)
    .join(', ');
}

function best(files, cssWidth) {
  const need = cssWidth * Math.min(window.devicePixelRatio || 1, 2);
  const widths = Object.keys(files).map(Number).sort((a, b) => a - b);
  return files[widths.find((w) => w >= need) || widths[widths.length - 1]];
}

export function mount({ stage, site }) {
  stage.classList.add('scroll');
  const stills = site.stills;
  const grid = document.createElement('div');
  grid.className = 'grid';
  grid.innerHTML = stills
    .map(
      (s, i) => `<figure>
        <button data-i="${i}" aria-label="Open photo: ${s.caption}">
          <img srcset="${srcset(s.files)}" sizes="(max-width: 700px) 100vw, (max-width: 1200px) 50vw, 33vw"
            src="${s.files[640]}" alt="${s.caption}" width="${s.width}" height="${s.height}"
            loading="${i < 2 ? 'eager' : 'lazy'}" decoding="async">
        </button>
        <figcaption>${s.caption}</figcaption>
      </figure>`,
    )
    .join('');
  stage.append(grid);
  // A photo that fails to load becomes a plain caption card instead of a broken-image icon.
  grid.addEventListener('error', (e) => {
    const img = e.target;
    if (img.tagName === 'IMG') {
      const card = document.createElement('span');
      card.className = 'thumb-card';
      card.textContent = img.alt;
      img.replaceWith(card);
    }
  }, true);

  const note = document.createElement('p');
  note.className = 'note';
  note.textContent = 'Interior photos are added here as the rooms are finished.';
  stage.append(note);

  // Lightbox
  const box = document.createElement('div');
  box.className = 'lightbox';
  box.hidden = true;
  box.innerHTML = `
    <img alt="">
    <p class="cap"></p>
    <button class="lb-close icon-btn" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
    <button class="lb-prev icon-btn" aria-label="Previous photo"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>
    <button class="lb-next icon-btn" aria-label="Next photo"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>`;
  document.body.append(box);
  const img = box.querySelector('img');
  const cap = box.querySelector('.cap');
  let idx = 0;

  function show(i) {
    idx = (i + stills.length) % stills.length;
    const s = stills[idx];
    img.src = best(s.files, window.innerWidth);
    img.alt = s.caption;
    cap.textContent = `${s.caption}  ·  ${idx + 1} / ${stills.length}`;
    box.hidden = false;
    // Preload neighbours.
    for (const j of [idx - 1, idx + 1]) {
      const n = stills[(j + stills.length) % stills.length];
      new Image().src = best(n.files, window.innerWidth);
    }
  }
  function close() {
    box.hidden = true;
  }

  grid.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (b) {
      show(Number(b.dataset.i));
    }
  });
  box.querySelector('.lb-close').addEventListener('click', close);
  box.querySelector('.lb-prev').addEventListener('click', () => show(idx - 1));
  box.querySelector('.lb-next').addEventListener('click', () => show(idx + 1));
  box.addEventListener('click', (e) => {
    if (e.target === box) {
      close();
    }
  });

  function onKey(e) {
    if (box.hidden) {
      return;
    }
    if (e.key === 'Escape') {
      close();
    } else if (e.key === 'ArrowLeft') {
      show(idx - 1);
    } else if (e.key === 'ArrowRight') {
      show(idx + 1);
    }
  }
  window.addEventListener('keydown', onKey);

  // Swipe left/right on phones.
  let sx = 0;
  let sy = 0;
  box.addEventListener('touchstart', (e) => {
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
  }, { passive: true });
  box.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
      show(dx < 0 ? idx + 1 : idx - 1);
    } else if (dy > 90) {
      close();
    }
  });

  return {
    unmount() {
      window.removeEventListener('keydown', onKey);
      box.remove();
    },
  };
}
