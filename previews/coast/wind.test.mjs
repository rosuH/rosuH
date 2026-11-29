import test from 'node:test';
import assert from 'node:assert/strict';
import { createBreeze } from './wind.js';

const sample = (breeze, seconds, step = 1 / 30) => Array.from({ length: Math.round(seconds / step) }, (_, i) => breeze.gustAt(i * step));

test('gusts are occasional: calm most of the time, a first gust within seconds', () => {
  const breeze = createBreeze();
  const levels = sample(breeze, 300);
  assert.ok(levels.every(v => v >= 0 && v <= 1));
  const calm = levels.filter(v => v < .1).length / levels.length;
  assert.ok(calm > .4 && calm < .8, `calm share ${calm}`);
  assert.ok(Math.max(...levels.slice(0, 30 * 8)) > .5, 'a gust arrives within the first 8 s');
  const starts = breeze.gusts.map(g => g.start).filter(t => t < 300);
  for (let i = 1; i < starts.length; i++) assert.ok(starts[i] - starts[i - 1] >= 10 && starts[i] - starts[i - 1] <= 32);
});

test('the breeze changes smoothly between frames', () => {
  const levels = sample(createBreeze(), 120);
  for (let i = 1; i < levels.length; i++) assert.ok(Math.abs(levels[i] - levels[i - 1]) < .05);
});

test('wind blows from the sea towards the land', () => {
  const breeze = createBreeze();
  for (const t of [0, 40, 90, 200]) {
    const [x, z] = breeze.directionAt(t);
    assert.ok(z > .5 && x > .4 && Math.abs(Math.hypot(x, z) - 1) < 1e-9);
  }
});
