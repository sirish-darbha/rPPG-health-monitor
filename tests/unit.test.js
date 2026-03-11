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
  findDominantPeak,
  computeVariance,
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

// --- Peak search tests ---

// Generate a 1.2 Hz sine wave (72 BPM) at 30 Hz sampling into 256 samples,
// run FFT, then find the dominant peak in the 0.75–3.0 Hz band.
// Pass: returned bpm is in [70, 74].
test('findDominantPeak returns ~72 BPM for a 1.2 Hz sine', () => {
  const N = 256;
  const samplingRate = 30;
  const real = new Float64Array(N);
  const imag = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    real[i] = Math.sin(2 * Math.PI * 1.2 * i / samplingRate);
  }
  fft(real, imag);
  const mag = computeMagnitude(real, imag);
  const result = findDominantPeak(mag, samplingRate, N, 0.75, 3.0);
  assert.ok(result.bpm >= 70 && result.bpm <= 74,
    `Expected BPM in [70,74], got ${result.bpm}`);
});

// The peak must always be within [freqMin, freqMax] even if a stronger
// frequency exists outside the band (e.g. a DC offset or high-freq noise).
// Pass: frequencyHz is between 0.75 and 3.0.
test('findDominantPeak returns frequency within the specified band', () => {
  const N = 256;
  const samplingRate = 30;
  // Put a huge spike at bin 1 (~0.117 Hz, below freqMin) and a smaller one in-band
  const mag = new Float64Array(N / 2);
  mag[1] = 1000;  // out of band
  const inBandBin = Math.round(1.5 / (samplingRate / N));  // ~1.5 Hz
  mag[inBandBin] = 10;
  const result = findDominantPeak(mag, samplingRate, N, 0.75, 3.0);
  assert.ok(result.frequencyHz >= 0.75 && result.frequencyHz <= 3.0,
    `Expected frequency in [0.75, 3.0], got ${result.frequencyHz}`);
});

// A sharp spike in an otherwise flat spectrum should have high prominence (> 2.0).
// A flat spectrum (all bins equal) should have prominence ≈ 1.0.
// Pass: sharp peak prominence > 2.0, flat prominence within [0.9, 1.1].
test('findDominantPeak prominence is high for sharp peak, ~1 for flat', () => {
  const N = 256;
  const samplingRate = 30;
  const freqRes = samplingRate / N;
  const binMin = Math.ceil(0.75 / freqRes);
  const binMax = Math.floor(3.0 / freqRes);

  // Sharp peak: one bin is much larger than the rest
  const sharpMag = new Float64Array(N / 2).fill(1);
  const peakBin = Math.round(1.5 / freqRes);
  sharpMag[peakBin] = 100;
  const sharp = findDominantPeak(sharpMag, samplingRate, N, 0.75, 3.0);
  assert.ok(sharp.prominence > 2.0,
    `Expected prominence > 2.0 for sharp peak, got ${sharp.prominence}`);

  // Flat spectrum: all bins equal
  const flatMag = new Float64Array(N / 2).fill(5);
  const flat = findDominantPeak(flatMag, samplingRate, N, 0.75, 3.0);
  assert.ok(flat.prominence >= 0.9 && flat.prominence <= 1.1,
    `Expected prominence ~1.0 for flat spectrum, got ${flat.prominence}`);
});

// All-zero magnitudes in the band — no signal at all. This simulates a
// completely dark or static camera feed with no pulse information.
// Pass: prominence is 0 (no peak stands out), bpm is still a number.
test('findDominantPeak returns prominence 0 for all-zero magnitudes', () => {
  const N = 256;
  const mag = new Float64Array(N / 2);  // all zeros
  const result = findDominantPeak(mag, 30, N, 0.75, 3.0);
  assert.equal(result.prominence, 0);
  assert.equal(typeof result.bpm, 'number');
});

// Two equally strong peaks in the band — ambiguous signal where two
// frequencies compete. Should still return a valid result (picks one).
// Prominence should be lower than a single-peak case because energy is
// split across two bins, raising the band mean.
// Pass: bpm is in valid range, prominence is lower than a single sharp peak.
test('findDominantPeak handles two equal-strength peaks', () => {
  const N = 256;
  const samplingRate = 30;
  const freqRes = samplingRate / N;

  // Single peak for comparison
  const singleMag = new Float64Array(N / 2).fill(1);
  singleMag[Math.round(1.0 / freqRes)] = 50;
  const singleResult = findDominantPeak(singleMag, samplingRate, N, 0.75, 3.0);

  // Two equal peaks
  const dualMag = new Float64Array(N / 2).fill(1);
  dualMag[Math.round(1.0 / freqRes)] = 50;
  dualMag[Math.round(2.0 / freqRes)] = 50;
  const dualResult = findDominantPeak(dualMag, samplingRate, N, 0.75, 3.0);

  assert.ok(dualResult.bpm >= 45 && dualResult.bpm <= 180,
    `Expected bpm in [45,180], got ${dualResult.bpm}`);
  assert.ok(dualResult.prominence < singleResult.prominence,
    `Expected dual-peak prominence (${dualResult.prominence}) < single-peak (${singleResult.prominence})`);
});

// --- Variance tests ---

// All values identical — zero spread from the mean, so variance must be 0.
// Pass: returns exactly 0.
test('computeVariance of constant array returns 0', () => {
  const values = new Float64Array(64).fill(42);
  assert.equal(computeVariance(values), 0);
});

// Alternating [1, -1, 1, -1, ...] has mean 0. Each value is distance 1
// from the mean, so variance = mean of squared distances = 1.0.
// Pass: returns exactly 1.0.
test('computeVariance of [1,-1,1,-1,...] returns 1.0', () => {
  const values = new Float64Array(64);
  for (let i = 0; i < 64; i++) values[i] = i % 2 === 0 ? 1 : -1;
  assert.ok(Math.abs(computeVariance(values) - 1.0) < 1e-10,
    `Expected 1.0, got ${computeVariance(values)}`);
});

// Empty array edge case — no data means no spread.
// Pass: returns 0.
test('computeVariance of empty array returns 0', () => {
  assert.equal(computeVariance(new Float64Array(0)), 0);
});

// A signal with large random swings should have high variance.
// A near-constant signal should have near-zero variance.
// Pass: high-swing variance is much larger than near-constant variance.
test('computeVariance is higher for noisy signal than quiet signal', () => {
  const quiet = new Float64Array(64).fill(100);
  quiet[0] = 100.1;  // tiny perturbation so it's not exactly zero
  const noisy = new Float64Array(64);
  for (let i = 0; i < 64; i++) noisy[i] = i % 2 === 0 ? 200 : 0;
  assert.ok(computeVariance(noisy) > computeVariance(quiet),
    'Expected noisy variance > quiet variance');
});

// Single-element array — only one value, no spread possible.
// Pass: returns 0.
test('computeVariance of single-element array returns 0', () => {
  assert.equal(computeVariance(new Float64Array([999])), 0);
});

// All-zero array — degenerate case with no signal at all (e.g., black frame).
// Pass: returns 0.
test('computeVariance of all-zero array returns 0', () => {
  assert.equal(computeVariance(new Float64Array(128)), 0);
});

// Variance should not depend on the overall level — shifting all values
// by a constant should not change variance (translation invariance).
// Pass: variance of [1,2,3] equals variance of [101,102,103].
test('computeVariance is translation-invariant', () => {
  const a = new Float64Array([1, 2, 3, 4, 5]);
  const b = new Float64Array([101, 102, 103, 104, 105]);
  assert.ok(Math.abs(computeVariance(a) - computeVariance(b)) < 1e-10,
    'Expected same variance regardless of offset');
});

// Variance must always be non-negative — it's a sum of squares.
// Pass: variance >= 0 even for negative input values.
test('computeVariance is non-negative for negative inputs', () => {
  const values = new Float64Array([-100, -200, -50, -300]);
  assert.ok(computeVariance(values) >= 0,
    `Expected non-negative variance, got ${computeVariance(values)}`);
});
