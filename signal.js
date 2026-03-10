// signal.js — pure signal processing functions (no DOM, no browser APIs)

export function createBuffer(size) {
  return {
    values: new Float64Array(size),
    timestamps: new Float64Array(size),
    count: 0,
    index: 0,
  };
}

export function pushSample(buf, value, timestamp) {
  const size = buf.values.length;
  const pos = buf.index % size;
  buf.values[pos] = value;
  buf.timestamps[pos] = timestamp;
  buf.index++;
  if (buf.count < size) buf.count++;
}

export function getBufferContents(buf) {
  const size = buf.values.length;
  if (buf.count < size) {
    return {
      values: buf.values.slice(0, buf.count),
      timestamps: buf.timestamps.slice(0, buf.count),
    };
  }
  // Buffer has wrapped — return in chronological order
  const start = buf.index % size;
  const values = new Float64Array(size);
  const timestamps = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    const src = (start + i) % size;
    values[i] = buf.values[src];
    timestamps[i] = buf.timestamps[src];
  }
  return { values, timestamps };
}

// Clean up the raw green channel signal before analyzing it for heart rate.
// The raw values have two problems we need to fix:
//   - Slow drift: brightness changes from lighting or movement shift the
//     whole signal up or down over time (not related to pulse).
//   - High-frequency noise: random pixel-level jitter from the camera sensor.
//
// This function applies three steps in order:
//   1. Detrend  — removes the slow drift
//   2. Zero-mean — centers the signal around zero
//   3. Smooth   — reduces high-frequency noise
//
// Returns a new Float64Array of the same length as the input.
export function preprocessSignal(values, detrendWindow, smoothWindow) {
  const n = values.length;

  // Step 1: Detrend — remove slow drift.
  // For each sample, compute the average of its nearby neighbors (within
  // detrendWindow samples), then subtract that average. This removes any
  // slow-moving baseline shift while preserving the faster pulse oscillation.
  // At the edges of the array, the window shrinks so we don't go out of bounds.
  const detrended = new Float64Array(n);
  const halfDt = Math.floor(detrendWindow / 2);
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - halfDt);
    const hi = Math.min(n - 1, i + halfDt);
    let sum = 0;
    for (let j = lo; j <= hi; j++) sum += values[j];
    detrended[i] = values[i] - sum / (hi - lo + 1);
  }

  // Step 2: Zero-mean — center the signal around zero.
  // After detrending there may still be a small overall offset.
  // Subtracting the mean ensures the signal oscillates symmetrically
  // around zero, which is important for the FFT to work correctly.
  let mean = 0;
  for (let i = 0; i < n; i++) mean += detrended[i];
  mean /= n;
  for (let i = 0; i < n; i++) detrended[i] -= mean;

  // Step 3: Smooth — reduce high-frequency noise.
  // Replace each sample with the average of itself and its immediate
  // neighbors (within smoothWindow samples). This acts as a simple
  // low-pass filter, dampening rapid random fluctuations while keeping
  // the slower pulse waveform intact. Window shrinks at edges.
  const smoothed = new Float64Array(n);
  const halfSm = Math.floor(smoothWindow / 2);
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - halfSm);
    const hi = Math.min(n - 1, i + halfSm);
    let sum = 0;
    for (let j = lo; j <= hi; j++) sum += detrended[j];
    smoothed[i] = sum / (hi - lo + 1);
  }

  return smoothed;
}

export function computeSamplingRate(buf) {
  if (buf.count < 2) return 30;
  const { timestamps } = getBufferContents(buf);
  const duration = timestamps[timestamps.length - 1] - timestamps[0];
  if (duration <= 0) return 30;
  return (timestamps.length - 1) / duration;
}
