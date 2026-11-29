// 常规水彩首页的背景音乐。试听入口（?listen=）仍由 audition.js 负责。
export const TRACK = {
  src: './assets/music/bossa-antigua.mp3',
  title: 'Bossa Antigua',
  isrc: 'USUAN1700069',
};

export const VOLUME = .4;
const GESTURES = ['pointerdown', 'keydown', 'touchend'];

// 默认播放。浏览器拦截有声自动播放时，页面上第一次点按、拖动或按键就开始播放；
// 喇叭图标只负责暂停和恢复，暂停不跨访问保留。
export function musicPlayer({ audio, button, status, root }) {
  audio.loop = true;
  audio.src = TRACK.src;
  audio.volume = VOLUME;
  let waiting = false;

  function render() {
    const playing = !audio.paused;
    button.setAttribute('aria-pressed', String(playing));
    button.title = playing ? 'Pause music' : 'Play music';
  }

  function listen(on) {
    waiting = on;
    for (const type of GESTURES) root[on ? 'addEventListener' : 'removeEventListener'](type, unlock, true);
  }

  function unlock(event) {
    if (!waiting) return;
    // 点在喇叭上时交给它自己的 click，否则这里刚开始播放，click 又会暂停。
    if (event?.target && typeof event.target.closest === 'function' && event.target.closest('#music')) return;
    start();
  }

  async function start() {
    status.textContent = '';
    try {
      await audio.play();
      if (waiting) listen(false);
    } catch (error) {
      if (error?.name === 'NotAllowedError') {
        if (!waiting) listen(true);
        status.textContent = 'Music will start on your first click or key press.';
      } else if (error?.name !== 'AbortError') {
        status.textContent = 'Music could not be played.';
      }
    }
    render();
  }

  function pause() {
    if (waiting) listen(false);
    audio.pause();
  }

  button.addEventListener('click', () => (audio.paused ? start() : pause()));
  for (const type of ['play', 'pause', 'playing']) audio.addEventListener(type, render);

  render();
  start();
  return { start, pause };
}
