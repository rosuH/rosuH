import test from 'node:test';
import assert from 'node:assert/strict';
import { musicPlayer, TRACK, VOLUME } from './music.js';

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

function mount(audioOptions) {
  const parts = { audio: new FakeAudio(audioOptions), button: new FakeControl(), status: new FakeControl(), root: new EventTarget() };
  return { ...parts, player: musicPlayer(parts) };
}
const settle = () => new Promise(resolve => setTimeout(resolve));
const gesture = (root, type, target) => {
  const event = new Event(type);
  if (target) Object.defineProperty(event, 'target', { value: target });
  root.dispatchEvent(event);
};

test('plays the looping track by default at a gentle volume', async () => {
  const { audio, button } = mount();
  await settle();
  assert.equal(audio.src, TRACK.src);
  assert.equal(audio.loop, true);
  assert.equal(audio.volume, VOLUME);
  assert.equal(audio.paused, false);
  assert.equal(button.attrs['aria-pressed'], 'true');
  assert.equal(button.title, 'Pause music');
});

test('when autoplay is blocked, the first gesture anywhere starts the music', async () => {
  const { audio, root, status } = mount({ blockAutoplay: true });
  await settle();
  assert.equal(audio.paused, true);
  assert.match(status.textContent, /first click/);
  audio.blockAutoplay = false;
  gesture(root, 'pointerdown');
  await settle();
  assert.equal(audio.paused, false);
  assert.equal(status.textContent, '');
  audio.pause();
  gesture(root, 'keydown');
  await settle();
  assert.equal(audio.paused, true, 'the unlock listener is removed once music plays');
});

test('clicking the speaker while blocked plays once instead of play-then-pause', async () => {
  const { audio, root, button } = mount({ blockAutoplay: true });
  await settle();
  audio.blockAutoplay = false;
  gesture(root, 'pointerdown', { closest: selector => (selector === '#music' ? button : null) });
  button.click();
  await settle();
  assert.equal(audio.paused, false);
});

test('the speaker pauses and resumes', async () => {
  const { audio, button } = mount();
  await settle();
  button.click();
  assert.equal(audio.paused, true);
  assert.equal(button.title, 'Play music');
  button.click();
  await settle();
  assert.equal(audio.paused, false);
});
