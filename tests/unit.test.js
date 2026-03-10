import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuffer,
  pushSample,
  getBufferContents,
  computeSamplingRate,
} from '../signal.js';

// --- Buffer tests ---

// Verify createBuffer returns an object with correctly sized Float64Arrays
// and zeroed count/index. Pass: all fields match expected types and values.
test('createBuffer returns correct structure', () => {
  const buf = createBuffer(8);
  assert.equal(buf.values.length, 8);
  assert.equal(buf.timestamps.length, 8);
  assert.equal(buf.count, 0);
  assert.equal(buf.index, 0);
});

// Push 10 samples into a 256-slot buffer (no wrap).
// Pass: getBufferContents returns exactly 10 values in insertion order.
test('getBufferContents returns 10 values after pushing 10 samples', () => {
  const buf = createBuffer(256);
  for (let i = 0; i < 10; i++) {
    pushSample(buf, i * 10, i / 30);
  }
  const { values, timestamps } = getBufferContents(buf);
  assert.equal(values.length, 10);
  assert.equal(timestamps.length, 10);
  assert.equal(values[0], 0);
  assert.equal(values[9], 90);
});

// Push 300 samples into a 256-slot buffer, forcing circular wrap.
// Pass: count is 256, oldest 44 samples are discarded, values are chronological.
test('circular buffer discards oldest after overflow', () => {
  const buf = createBuffer(256);
  for (let i = 0; i < 300; i++) {
    pushSample(buf, i, i / 30);
  }
  assert.equal(buf.count, 256);
  const { values } = getBufferContents(buf);
  assert.equal(values.length, 256);
  assert.equal(values[0], 44);
  assert.equal(values[255], 299);
});

// Push 30 samples spaced 1/30s apart to simulate 30 fps.
// Pass: computeSamplingRate returns a value within 0.5 of 30 Hz.
test('computeSamplingRate returns ~30 Hz for 30 fps timestamps', () => {
  const buf = createBuffer(256);
  for (let i = 0; i < 30; i++) {
    pushSample(buf, 100, i / 30);
  }
  const rate = computeSamplingRate(buf);
  assert.ok(Math.abs(rate - 30) < 0.5, `Expected ~30 Hz, got ${rate}`);
});

// With 0 or 1 samples there's not enough data to compute a rate.
// Pass: returns the default fallback of 30.
test('computeSamplingRate returns 30 as default with < 2 samples', () => {
  const buf = createBuffer(256);
  assert.equal(computeSamplingRate(buf), 30);
  pushSample(buf, 100, 0);
  assert.equal(computeSamplingRate(buf), 30);
});
