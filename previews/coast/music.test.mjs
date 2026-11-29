import test from 'node:test';
import assert from 'node:assert/strict';
import { musicPlayer, readPrefs, TRACK, VOLUME } from './music.js';

class FakeAudio extends EventTarget {
  constructor({ blockAutoplay = false } = {}) {
    super();
    Object.assign(this, { paused: true, loop: false, src: '', volume: 1, blockAutoplay });
  }
  async play() {
    if (this.blockAutoplay) throw Object.assign(new Error('blocked'), { name: 'NotAllowedError' });
    this.paused = false;
    this.dispatchEvent(new Event('play'));
  }
  pause() { this.paused = true; this.dispatchEvent(new Event('pause')); }
}

class FakeControl extends EventTarget {
  constructor() { super(); Object.assign(this, { textContent: '', title: '', attrs: {} }); }
  setAttribute(name, value) { this.attrs[name] = value; }
  click() { this.dispatchEvent(new Event('click')); }
}

function memoryStorage(initial) {
  const map = new Map(initial ? [['rosu-coast-music', JSON.stringify(initial)]] : []);
  return { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
}

function mount(audioOptions, storage = memoryStorage()) {
  const parts = { audio: new FakeAudio(audioOptions), button: new FakeControl(), status: new FakeControl(), storage };
  return { ...parts, player: musicPlayer(parts) };
}
const settle = () => new Promise(resolve => setTimeout(resolve));

test('starts the looping track at a gentle fixed volume on first visit', async () => {
  const { audio, button } = mount();
  await settle();
  assert.equal(audio.src, TRACK.src);
  assert.equal(audio.loop, true);
  assert.equal(audio.volume, VOLUME);
  assert.equal(audio.paused, false);
  assert.equal(button.attrs['aria-pressed'], 'true');
  assert.equal(button.title, 'Pause music');
});

test('blocked autoplay leaves the speaker as a manual play entry', async () => {
  const { audio, button, status } = mount({ blockAutoplay: true });
  await settle();
  assert.equal(audio.paused, true);
  assert.equal(button.attrs['aria-pressed'], 'false');
  assert.match(status.textContent, /speaker button/);
  audio.blockAutoplay = false;
  button.click();
  await settle();
  assert.equal(audio.paused, false);
  assert.equal(status.textContent, '');
});

test('pausing is remembered so the next visit stays quiet', async () => {
  const storage = memoryStorage();
  const first = mount({}, storage);
  await settle();
  first.button.click();
  assert.equal(first.audio.paused, true);
  assert.equal(readPrefs(storage).paused, true);
  const second = mount({}, storage);
  await settle();
  assert.equal(second.audio.paused, true);
  assert.equal(second.button.title, 'Play music');
});

test('bad or missing storage falls back to playing', () => {
  assert.deepEqual(readPrefs(null), { paused: false });
  assert.deepEqual(readPrefs({ getItem: () => '{oops' }), { paused: false });
  assert.deepEqual(readPrefs({ getItem: () => { throw new Error('denied'); } }), { paused: false });
});
