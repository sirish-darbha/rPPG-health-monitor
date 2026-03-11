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

// Fast Fourier Transform — converts a time-domain signal into its frequency
// components. This lets us find which frequencies (i.e. heart rates) are
// present in the preprocessed green channel signal.
//
// Uses the Cooley-Tukey radix-2 decimation-in-time algorithm. This is the
// standard efficient FFT approach that works by:
//   1. Reordering the input by bit-reversing the sample indices
//   2. Combining pairs of frequency components in log2(N) stages
//
// Operates in-place: the real[] and imag[] arrays are modified directly.
// Both arrays must be the same length, which must be a power of 2.
export function fft(real, imag) {
  const N = real.length;

  // Bit-reversal permutation: rearrange samples so that the butterfly
  // operations in the next phase can work on adjacent elements.
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
  }

  // Butterfly stages: combine pairs of sub-transforms at increasing sizes.
  // At each stage, we multiply by "twiddle factors" (complex roots of unity)
  // to recombine the frequency components correctly.
  for (let size = 2; size <= N; size *= 2) {
    const halfSize = size / 2;
    const angle = -2 * Math.PI / size;
    const wR = Math.cos(angle);
    const wI = Math.sin(angle);

    for (let i = 0; i < N; i += size) {
      let tR = 1, tI = 0;
      for (let j = 0; j < halfSize; j++) {
        const a = i + j;
        const b = a + halfSize;
        const tr = tR * real[b] - tI * imag[b];
        const ti = tR * imag[b] + tI * real[b];
        real[b] = real[a] - tr;
        imag[b] = imag[a] - ti;
        real[a] += tr;
        imag[a] += ti;
        const newTR = tR * wR - tI * wI;
        tI = tR * wI + tI * wR;
        tR = newTR;
      }
    }
  }
}

// Convert FFT output (complex numbers) to magnitudes — how strong each
// frequency is. Returns only the first N/2 bins because the second half
// is a mirror image (for real-valued input signals).
// Each magnitude = sqrt(real² + imag²) for that frequency bin.
export function computeMagnitude(real, imag) {
  const half = real.length / 2;
  const mag = new Float64Array(half);
  for (let i = 0; i < half; i++) {
    mag[i] = Math.sqrt(real[i] * real[i] + imag[i] * imag[i]);
  }
  return mag;
}

// Find the strongest frequency (i.e. heart rate) within the physiological
// range (freqMin to freqMax Hz, typically 0.75–3.0 Hz = 45–180 BPM).
//
// How it works:
//   1. Each FFT bin represents a specific frequency: bin_index * samplingRate / bufferSize.
//   2. We only look at bins within the heart rate range (ignore everything else).
//   3. The bin with the highest magnitude is our best guess for the pulse frequency.
//   4. "Prominence" measures how much the peak stands out from the average —
//      a sharp, clear peak means a strong pulse signal; a flat spectrum means noise.
//
// Returns { frequencyHz, bpm, prominence }.
export function findDominantPeak(magnitudes, samplingRate, bufferSize, freqMin, freqMax) {
  const freqResolution = samplingRate / bufferSize;
  const binMin = Math.ceil(freqMin / freqResolution);
  const binMax = Math.min(Math.floor(freqMax / freqResolution), magnitudes.length - 1);

  let peakBin = binMin;
  let peakMag = magnitudes[binMin];
  let bandSum = magnitudes[binMin];

  for (let i = binMin + 1; i <= binMax; i++) {
    bandSum += magnitudes[i];
    if (magnitudes[i] > peakMag) {
      peakMag = magnitudes[i];
      peakBin = i;
    }
  }

  const binCount = binMax - binMin + 1;
  const meanBandMag = bandSum / binCount;
  const prominence = meanBandMag > 0 ? peakMag / meanBandMag : 0;
  const frequencyHz = peakBin * freqResolution;

  return { frequencyHz, bpm: frequencyHz * 60, prominence };
}

// Compute the population variance of a signal — measures how spread out
// the values are from their mean. Used for signal quality gating:
//   - Very low variance → camera covered or no face (flat signal, no pulse)
//   - Very high variance → excessive motion or lighting changes (noisy signal)
//   - Moderate variance → likely a real pulse signal
export function computeVariance(values) {
  const n = values.length;
  if (n === 0) return 0;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += values[i];
  mean /= n;
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const diff = values[i] - mean;
    sumSq += diff * diff;
  }
  return sumSq / n;
}

export function computeSamplingRate(buf) {
  if (buf.count < 2) return 30;
  const { timestamps } = getBufferContents(buf);
  const duration = timestamps[timestamps.length - 1] - timestamps[0];
  if (duration <= 0) return 30;
  return (timestamps.length - 1) / duration;
}
