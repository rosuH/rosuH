// 常规水彩首页的背景音乐。试听入口（?listen=）仍由 audition.js 负责。
export const TRACK = {
  src: './assets/music/bossa-antigua.mp3',
  title: 'Bossa Antigua',
  isrc: 'USUAN1700069',
};

const KEY = 'rosu-coast-music';
export const VOLUME = .4;

export function readPrefs(storage) {
  try {
    const saved = JSON.parse(storage?.getItem(KEY) ?? 'null') ?? {};
    return { paused: saved.paused === true };
  } catch {
    return { paused: false };
  }
}

export function writePrefs(storage, prefs) {
  try { storage?.setItem(KEY, JSON.stringify(prefs)); } catch {}
}

// 右上角只有一个喇叭图标：有声波表示正在播放，带叉表示已暂停。
export function musicPlayer({ audio, button, status, storage }) {
  const prefs = readPrefs(storage);
  audio.loop = true;
  audio.src = TRACK.src;
  audio.volume = VOLUME;

  function render() {
    const playing = !audio.paused;
    const action = playing ? 'Pause music' : 'Play music';
    button.setAttribute('aria-pressed', String(playing));
    button.title = action;
  }

  async function start(byHand) {
    if (byHand) { prefs.paused = false; writePrefs(storage, prefs); }
    status.textContent = '';
    try {
      await audio.play();
    } catch (error) {
      if (error?.name === 'AbortError') return;
      status.textContent = error?.name === 'NotAllowedError' ? 'Autoplay was blocked. Use the speaker button to play music.' : 'Music could not be played.';
    }
    render();
  }

  function pause() {
    prefs.paused = true;
    writePrefs(storage, prefs);
    audio.pause();
  }

  button.addEventListener('click', () => (audio.paused ? start(true) : pause()));
  for (const type of ['play', 'pause', 'playing']) audio.addEventListener(type, render);

  render();
  if (!prefs.paused) start(false);
  return { start, pause, prefs };
}
