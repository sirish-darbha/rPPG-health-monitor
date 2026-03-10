import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createBuffer,
  pushSample,
  getBufferContents,
  computeSamplingRate,
  preprocessSignal,
  fft,
  computeMagnitude,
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

// --- Preprocessing tests ---

// A constant signal has no drift, no oscillation — preprocessing should
// remove the constant and leave all zeros.
// Pass: every output value is 0.
test('preprocessSignal of constant input is all zeros', () => {
  const values = new Float64Array(64).fill(100);
  const result = preprocessSignal(values, 15, 5);
  assert.equal(result.length, 64);
  for (let i = 0; i < result.length; i++) {
    assert.ok(Math.abs(result[i]) < 1e-10, `Expected ~0 at index ${i}, got ${result[i]}`);
  }
});

// A 1 Hz sine wave sampled at 30 Hz should survive preprocessing with
// recognizable oscillations (positive and negative peaks).
// Pass: output has both values > 0.01 and values < -0.01.
test('preprocessSignal of sine wave retains oscillations', () => {
  const n = 256;
  const values = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    values[i] = Math.sin(2 * Math.PI * 1.0 * i / 30);
  }
  const result = preprocessSignal(values, 75, 5);
  let hasPositive = false;
  let hasNegative = false;
  for (let i = 0; i < result.length; i++) {
    if (result[i] > 0.01) hasPositive = true;
    if (result[i] < -0.01) hasNegative = true;
  }
  assert.ok(hasPositive, 'Expected positive values in output');
  assert.ok(hasNegative, 'Expected negative values in output');
});

// Output array must be the same length as input — no samples added or lost.
// Pass: result.length === input.length.
test('preprocessSignal output length equals input length', () => {
  const values = new Float64Array(128).fill(50);
  const result = preprocessSignal(values, 15, 5);
  assert.equal(result.length, 128);
});

// --- FFT tests ---

// Generate a pure 1.0 Hz sine wave sampled at 30 Hz into a 256-sample buffer.
// After FFT, the highest-magnitude bin should correspond to ~1.0 Hz.
// Frequency resolution = 30/256 ≈ 0.117 Hz/bin, so 1.0 Hz ≈ bin 8–9.
// Pass: peak bin frequency is within ±1 bin of 1.0 Hz.
test('FFT of 1 Hz sine at 30 Hz sampling peaks at ~1 Hz', () => {
  const N = 256;
  const samplingRate = 30;
  const real = new Float64Array(N);
  const imag = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    real[i] = Math.sin(2 * Math.PI * 1.0 * i / samplingRate);
  }
  fft(real, imag);
  const mag = computeMagnitude(real, imag);

  // Find peak bin (skip bin 0 = DC component)
  let maxBin = 1;
  for (let i = 2; i < mag.length; i++) {
    if (mag[i] > mag[maxBin]) maxBin = i;
  }
  const peakFreq = maxBin * samplingRate / N;
  assert.ok(
    Math.abs(peakFreq - 1.0) < samplingRate / N + 0.01,
    `Expected peak at ~1.0 Hz, got ${peakFreq} Hz (bin ${maxBin})`
  );
});

// All-zero input should produce all-zero magnitudes — no energy at any frequency.
// Pass: every magnitude bin is 0.
test('FFT of all-zero input returns all-zero magnitudes', () => {
  const N = 256;
  const real = new Float64Array(N);
  const imag = new Float64Array(N);
  fft(real, imag);
  const mag = computeMagnitude(real, imag);
  for (let i = 0; i < mag.length; i++) {
    assert.ok(Math.abs(mag[i]) < 1e-10, `Expected ~0 at bin ${i}, got ${mag[i]}`);
  }
});

// computeMagnitude should return exactly N/2 values (the non-mirrored half
// of the frequency spectrum).
// Pass: output length is N/2.
test('computeMagnitude returns Float64Array of length N/2', () => {
  const N = 256;
  const real = new Float64Array(N);
  const imag = new Float64Array(N);
  const mag = computeMagnitude(real, imag);
  assert.ok(mag instanceof Float64Array);
  assert.equal(mag.length, N / 2);
});
