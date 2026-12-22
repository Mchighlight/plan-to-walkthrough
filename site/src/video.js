export function mount({ stage, site }) {
  stage.classList.add('scroll');
  const wrap = document.createElement('div');
  wrap.className = 'video-wrap';
  if (!site.video) {
    const hero = site.stills[0];
    wrap.innerHTML = `<div class="video-soon" style="background-image:url('${hero.files[1280]}')">
        <div><strong>The walk-through video is being rendered.</strong><br>It will play here as soon as it is ready.</div>
      </div>`;
    stage.append(wrap);
    return { unmount() {} };
  }
  const v = site.video;
  const sources = v.sources
    .map((s) => `<source src="${s.src}" type="video/mp4"${s.media ? ` media="${s.media}"` : ''}>`)
    .join('');
  wrap.innerHTML = `<video controls playsinline preload="none" poster="${v.poster}">${sources}</video>`;
  stage.append(wrap);
  const video = wrap.querySelector('video');
  return {
    unmount() {
      video.pause();
      video.removeAttribute('src');
      video.load();
    },
  };
}
