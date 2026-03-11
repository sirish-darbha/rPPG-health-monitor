# Implementation Plan: Browser-based rPPG Heart Rate Monitor

**Goal:** Build a zero-dependency browser app that estimates heart rate (BPM) from webcam video using green channel rPPG, accurate to ±5 BPM under controlled conditions. Pure signal processing functions live in `signal.js` (importable, unit-tested via Node); all DOM/camera/UI wiring lives in `index.html`.

**Scope:**
- In scope: Webcam capture, ROI overlay, green channel extraction, signal preprocessing, FFT-based BPM estimation, signal quality gating, waveform display, calibration state, automated unit tests for pure functions
- Out of scope: SpO₂, HRV, motion compensation, multi-face, mobile optimization, backend, persistence

**Prerequisites:**
- All project docs (PRD, architecture, design, ADRs) are finalized and agreed upon
- Development machine has Chrome or Safari with webcam access
- Node.js installed (for running unit tests via `node --test`)

---

## Project Structure

```
hr_poc/
├── index.html          ← app shell: HTML, CSS, CONFIG, DOM wiring, camera, frame loop, UI
├── signal.js           ← pure functions: buffer, preprocessing, FFT, peak search, variance
├── package.json        ← {"type": "module"} — enables ES module imports for Node test runner
├── tests/
│   └── unit.test.js    ← automated tests: node --test tests/unit.test.js
└── docs/               ← project documentation (already exists)
```

**Separation of concerns:**
- `signal.js`: All pure, testable functions. No DOM access, no browser APIs, no global CONFIG reads. Functions accept algorithm parameters explicitly so they can be tested in isolation.
- `index.html`: CONFIG object (single source of truth per CLAUDE.md), DOM event handlers, camera/frame loop, `updateBPM()` orchestration (calls `signal.js` functions with CONFIG values), UI rendering, `extractGreenFromROI` (needs canvas API).
- `tests/unit.test.js`: Imports named exports from `../signal.js`. Uses Node's built-in `node:test` and `node:assert/strict`. Zero dependencies.
- `package.json`: Contains only `{"type": "module"}`. No dependencies, no scripts. Exists solely to enable ES module `import` syntax in Node.

---

## Task 1: Scaffold project files

**Context:** Establishes the project structure before any logic is written. The CONFIG object is the single source of truth for all tunable values (per CLAUDE.md). `signal.js` starts as an empty module. `package.json` with `{"type": "module"}` is the minimum needed to run ES module tests in Node — no packages are installed.

**Depends on:** None

**Changes:**
- `package.json`: Create with `{"type": "module"}`. No dependencies.
- `signal.js`: Create as an empty ES module with a placeholder comment.
- `tests/unit.test.js`: Create with `import { test } from 'node:test'; import assert from 'node:assert/strict';`. No test cases yet.
- `index.html`: Create with `<!DOCTYPE html>`, `<head>` (title, meta charset/viewport), `<body>` with placeholder elements: `<video id="video">`, `<canvas id="overlay">` (ROI), `<canvas id="capture">` (hidden, pixel access), `<canvas id="waveform">`, `<div id="bpm">`, `<span id="status">`, `<p id="hint">`. Add `<script type="module">` block containing:
  - `import {} from './signal.js';` (placeholder, updated as exports are added)
  - `const CONFIG = { ... }` with all tunable values:
    - `BUFFER_SIZE: 256`
    - `UPDATE_INTERVAL_MS: 2000`
    - `MIN_VARIANCE: 0.5`
    - `MAX_VARIANCE: 500`
    - `MIN_PEAK_PROMINENCE: 0.4`
    - `FREQ_MIN: 0.75`
    - `FREQ_MAX: 3.0`
    - `DETREND_WINDOW: 75`
    - `SMOOTH_WINDOW: 5`
    - `ROI_WIDTH_RATIO: 0.25`
    - `ROI_HEIGHT_RATIO: 0.15`
    - `ROI_Y_OFFSET_RATIO: 0.15`

**Acceptance Criteria:**
- [ ] `index.html` opens in Chrome without errors in the console
- [ ] `CONFIG` object contains all 12 keys listed above (verified via browser console)
- [ ] All DOM elements (`video`, `overlay`, `capture`, `waveform`, `bpm`, `status`, `hint`) are present
- [ ] `node --test tests/unit.test.js` exits with code 0

**Complexity:** Trivial

---

## Task 2: Implement webcam capture and video display

**Context:** The app needs live webcam video as its input source. This task requests camera access via `getUserMedia` and pipes the stream to the `<video>` element. Handles the permission-denied case gracefully.

**Depends on:** Task 1

**Changes:**
- `index.html` `<script>`: Add `async function startCamera()` that calls `navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } })`, sets `video.srcObject`, calls `video.play()`. On error, set `bpm.textContent` to an error message. Call `startCamera()` on page load.

**Acceptance Criteria:**
- [ ] Opening `index.html` triggers a webcam permission prompt
- [ ] After granting permission, live video is visible in the `<video>` element
- [ ] If permission is denied, the BPM display shows an error message (no unhandled exceptions in console)

**Complexity:** Low

---

## Task 3: Draw ROI overlay on video preview

**Context:** The user needs a visual guide to position their forehead. A rectangle is drawn on a canvas overlaying the video element, positioned per the design doc (centered horizontally, upper third vertically). Uses CONFIG ratios for ROI dimensions.

**Depends on:** Task 2

**Changes:**
- `index.html` CSS: Wrap video and overlay canvas in a `position: relative` container; overlay canvas gets `position: absolute; top: 0; left: 0; pointer-events: none`.
- `index.html` `<script>`: Add `function drawROI(canvas, videoWidth, videoHeight)` that computes the ROI rectangle from `CONFIG.ROI_WIDTH_RATIO`, `CONFIG.ROI_HEIGHT_RATIO`, `CONFIG.ROI_Y_OFFSET_RATIO`, draws a semi-transparent green rectangle with a 2px border. On `video.loadedmetadata`, resize overlay canvas to match video display size and call `drawROI`.

**Acceptance Criteria:**
- [ ] A green-bordered rectangle is visible overlaying the video, centered horizontally and in the upper portion of the frame
- [ ] The ROI rectangle resizes proportionally if CONFIG ratios are changed
- [ ] The overlay does not block pointer events or obscure the video feed

**Complexity:** Low

---

## Task 4: Extract green channel average from ROI pixels

**Context:** Each video frame must yield a single green channel scalar — the raw rPPG signal. Uses the hidden capture canvas to access pixel data via `getImageData`, restricted to the ROI region. Requires canvas API — stays in `index.html`.

**Depends on:** Task 3

**Changes:**
- `index.html` `<script>`: Add `function extractGreenFromROI(video, captureCanvas)` that draws the current video frame onto the capture canvas at native resolution, computes ROI bounds using the same CONFIG-based formula as `drawROI` (with `video.videoWidth`/`video.videoHeight`), calls `getImageData` for the ROI, iterates every 4th byte (green = index 1), and returns the scalar average.

**Acceptance Criteria:**
- [ ] `extractGreenFromROI` returns a number in [0, 255] when video is active
- [ ] Calling the function twice on the same paused frame returns the same value (deterministic)
- [ ] The function uses CONFIG ratios for ROI bounds — no hardcoded coordinates

**Complexity:** Low

---

## Task 5: Implement circular signal buffer with timestamps

**Context:** The signal buffer stores the last 256 green channel samples and their timestamps. Must handle variable frame rates and provide data for FFT and preprocessing. Pure data structure operations — lives in `signal.js` with unit tests.

**Depends on:** Task 1

**Changes:**
- `signal.js`: Add and export:
  - `export function createBuffer(size)` — returns `{ values: new Float64Array(size), timestamps: new Float64Array(size), count: 0, index: 0 }`
  - `export function pushSample(buf, value, timestamp)` — writes to `buf.index % size`, increments count (capped at size) and index
  - `export function getBufferContents(buf)` — returns `{ values, timestamps }` as chronologically ordered `Float64Array` slices (handles circular wrap)
  - `export function computeSamplingRate(buf)` — returns mean samples/second from timestamps; returns 30 as default if < 2 samples
- `index.html` `<script>`: Update import to include buffer functions. Add `const signalBuffer = createBuffer(CONFIG.BUFFER_SIZE);`
- `tests/unit.test.js`: Add tests for all four buffer functions.

**Acceptance Criteria:**
- [ ] After pushing 10 samples, `getBufferContents` returns exactly 10 values in insertion order
- [ ] After pushing 300 samples into a size-256 buffer, `getBufferContents` returns exactly 256 values, oldest discarded
- [ ] `computeSamplingRate` returns ~30 Hz given 30 timestamps spaced 1/30s apart
- [ ] `node --test tests/unit.test.js` passes all buffer tests

**Complexity:** Low

---

## Task 6: Implement frame capture loop using requestVideoFrameCallback

**Context:** Frames must be captured in sync with actual video frame delivery. Per ADR-004, `requestVideoFrameCallback` is preferred with `requestAnimationFrame` as fallback. Each frame pushes a green channel sample into the buffer. Requires DOM/video — stays in `index.html`.

**Depends on:** Task 4, Task 5

**Changes:**
- `index.html` `<script>`: Add `function onFrame(now, metadata)` that calls `extractGreenFromROI`, calls `pushSample(signalBuffer, greenValue, metadata?.mediaTime ?? now / 1000)`, and re-registers the callback. Add `function startCapture(video)` that checks `'requestVideoFrameCallback' in HTMLVideoElement.prototype` and registers accordingly. Call `startCapture(video)` after camera starts.

**Acceptance Criteria:**
- [ ] After starting the camera and waiting 3 seconds, `signalBuffer.count` is > 0 and increasing (verified via browser console)
- [ ] In Chrome, `requestVideoFrameCallback` is used (verified by temporary console.log)
- [ ] The frame loop continues indefinitely without errors

**Complexity:** Low

---

## Task 7: Implement signal preprocessing (detrend, zero-mean, smooth)

**Context:** Raw green channel values contain slow drift and high-frequency noise. The preprocessing pipeline removes these before FFT. Parameters are passed explicitly (not read from CONFIG) for testability. Pure function — lives in `signal.js`.

**Depends on:** Task 5

**Changes:**
- `signal.js`: Add and export `export function preprocessSignal(values, detrendWindow, smoothWindow)` that:
  1. Detrends: for each sample, subtracts the mean of the surrounding `detrendWindow` samples (shrinks window at edges)
  2. Zero-means: subtracts overall mean of the detrended array
  3. Smooths: applies `smoothWindow`-sample moving average (shrinks window at edges)
  Returns a new `Float64Array`.
- `index.html` `<script>`: Update import. Called in `updateBPM()` (Task 10) as `preprocessSignal(values, CONFIG.DETREND_WINDOW, CONFIG.SMOOTH_WINDOW)`.
- `tests/unit.test.js`: Add tests for `preprocessSignal`.

**Acceptance Criteria:**
- [ ] Given a constant input array, output is all zeros
- [ ] Given a 1 Hz sine wave sampled at 30 Hz, output retains recognizable oscillations
- [ ] Output length equals input length
- [ ] `node --test tests/unit.test.js` passes all preprocessing tests

**Complexity:** Medium

---

## Task 8: Implement vanilla JS FFT

**Context:** Per ADR-006, FFT is implemented in vanilla JS. Cooley-Tukey radix-2 DIT algorithm, since 256 is a power of 2. Pure computation — lives in `signal.js`.

**Depends on:** Task 1

**Changes:**
- `signal.js`: Add and export:
  - `export function fft(real, imag)` — in-place Cooley-Tukey radix-2 DIT FFT; arrays must be same power-of-2 length
  - `export function computeMagnitude(real, imag)` — returns `Float64Array` of length `N/2` with `sqrt(re² + im²)` per bin
- `index.html` `<script>`: Update import.
- `tests/unit.test.js`: Add tests for `fft` and `computeMagnitude`.

**Acceptance Criteria:**
- [ ] FFT of 256 samples of a 1.0 Hz sine wave at 30 Hz sampling rate has its max-magnitude bin at the 1.0 Hz frequency (±1 bin)
- [ ] FFT of all-zero input returns all-zero magnitudes
- [ ] `computeMagnitude` returns a `Float64Array` of length `N/2`
- [ ] `node --test tests/unit.test.js` passes all FFT tests

**Complexity:** Medium

---

## Task 9: Implement peak search in physiological band

**Context:** After FFT, the dominant frequency peak is found within 0.75–3.0 Hz (45–180 BPM). Prominence is computed for quality gating (Task 11). Parameters passed explicitly — pure function in `signal.js`.

**Depends on:** Task 8

**Changes:**
- `signal.js`: Add and export `export function findDominantPeak(magnitudes, samplingRate, bufferSize, freqMin, freqMax)` that:
  1. Computes frequency resolution: `samplingRate / bufferSize`
  2. Determines bin range for `[freqMin, freqMax]`
  3. Finds the bin with maximum magnitude in that range
  4. Returns `{ frequencyHz, bpm: frequencyHz * 60, prominence: peakMagnitude / meanBandMagnitude }`
- `index.html` `<script>`: Update import. Called in `updateBPM()` (Task 10) as `findDominantPeak(magnitudes, samplingRate, CONFIG.BUFFER_SIZE, CONFIG.FREQ_MIN, CONFIG.FREQ_MAX)`.
- `tests/unit.test.js`: Add tests for `findDominantPeak`.

**Acceptance Criteria:**
- [ ] Given magnitudes with a clear spike at the 1.2 Hz bin (30 Hz sampling, 256 buffer), returns `bpm` in [70, 74]
- [ ] Returns `frequencyHz` within [freqMin, freqMax] regardless of where the global max lies
- [ ] `prominence` > 2.0 for a sharp peak, ≈ 1.0 for flat magnitudes
- [ ] `node --test tests/unit.test.js` passes all peak search tests

**Complexity:** Low

---

## Task 10: Wire up BPM estimation on a 2-second update interval

**Context:** All signal processing components (Tasks 5–9) are ready. This task orchestrates them in `index.html`: every ~2 seconds, pull the buffer, preprocess, FFT, find peak, store result. Reads CONFIG and calls `signal.js` functions with CONFIG values.

**Depends on:** Task 6, Task 7, Task 8, Task 9

**Changes:**
- `index.html` `<script>`: Add state: `let currentBPM = null; let signalQuality = 'calibrating'; let lastProcessed = null;`. Add `function updateBPM()` that:
  1. Returns early if `signalBuffer.count < CONFIG.BUFFER_SIZE`
  2. `getBufferContents(signalBuffer)` → `{ values, timestamps }`
  3. `computeSamplingRate(signalBuffer)` → `samplingRate`
  4. `preprocessSignal(values, CONFIG.DETREND_WINDOW, CONFIG.SMOOTH_WINDOW)` → `processed`
  5. `fft(Float64Array.from(processed), new Float64Array(processed.length))` (copy to avoid mutating)
  6. `computeMagnitude(real, imag)` → `magnitudes`
  7. `findDominantPeak(magnitudes, samplingRate, CONFIG.BUFFER_SIZE, CONFIG.FREQ_MIN, CONFIG.FREQ_MAX)` → `{ bpm, prominence }`
  8. Store `currentBPM = bpm; lastProcessed = processed;`
  Add `setInterval(updateBPM, CONFIG.UPDATE_INTERVAL_MS)`.

**Acceptance Criteria:**
- [ ] After buffer fills (~8.5s with face in ROI), `currentBPM` is a number in [45, 180] (browser console)
- [ ] `currentBPM` changes at most once per ~2 seconds
- [ ] Before buffer is full, `currentBPM` remains null

**Complexity:** Low

---

## Task 11: Implement signal quality gating

**Context:** Per PRD, readings are marked Unstable when variance is out of range or peak prominence is too low. `computeVariance` is pure — lives in `signal.js`. The gating logic that reads CONFIG thresholds lives in `updateBPM()` in `index.html`.

**Depends on:** Task 10

**Changes:**
- `signal.js`: Add and export `export function computeVariance(values)` — returns the population variance of a `Float64Array`.
- `index.html` `<script>`: Update import. In `updateBPM()`, after step 8:
  - `const variance = computeVariance(processed);`
  - If `variance < CONFIG.MIN_VARIANCE || variance > CONFIG.MAX_VARIANCE || prominence < CONFIG.MIN_PEAK_PROMINENCE`: set `signalQuality = 'unstable'; currentBPM = null;`
  - Else: set `signalQuality = 'stable';`
- `tests/unit.test.js`: Add tests for `computeVariance`.

**Acceptance Criteria:**
- [ ] `computeVariance` of a constant array returns 0
- [ ] `computeVariance` of `[1, -1, 1, -1, ...]` returns 1.0
- [ ] When camera is covered, `signalQuality` is `'unstable'` (browser console)
- [ ] When face is properly positioned and still, `signalQuality` is `'stable'`
- [ ] `node --test tests/unit.test.js` passes all variance tests

**Complexity:** Low

---

## Task 12: Implement BPM display and status UI updates

**Context:** Wires computed state to the DOM. Shows BPM / `---` / `Calibrating...` and the Stable/Unstable indicator. All DOM access — stays in `index.html`.

**Depends on:** Task 10, Task 11

**Changes:**
- `index.html` `<script>`: Add `function updateUI()` that:
  - If `signalBuffer.count < CONFIG.BUFFER_SIZE`: `bpm.textContent = 'Calibrating...'`, hide status
  - Else if `signalQuality === 'unstable'`: `bpm.textContent = '---'`, `status.textContent = 'Unstable'` in red
  - Else: `bpm.textContent = Math.round(currentBPM)`, `status.textContent = 'Stable'` in green
  Call `updateUI()` at the end of `updateBPM()`.
- `index.html` CSS: Style `#bpm` (≥48px font), `#status` (color-coded), `#hint` (muted, smaller)

**Acceptance Criteria:**
- [ ] On page load, BPM area shows `Calibrating...`
- [ ] After buffer fills with face in ROI, BPM shows an integer in [45, 180] and status shows `Stable` in green
- [ ] When face is removed, BPM shows `---` and status shows `Unstable` in red

**Complexity:** Low

---

## Task 13: Implement rolling waveform chart

**Context:** Per PRD, a rolling waveform of the preprocessed signal helps the user see their pulse. Drawn on a `<canvas>` via Canvas 2D API (per ADR-002). Requires DOM — stays in `index.html`.

**Depends on:** Task 10

**Changes:**
- `index.html` `<script>`: Add `function drawWaveform(canvas, values)` that:
  - Clears the canvas
  - Draws a horizontal center line (zero reference)
  - Auto-ranges y-axis to `max(abs(values))` (minimum 1 to avoid division by zero)
  - Maps sample index → x, value → y, draws a continuous green polyline
  Call `drawWaveform(waveformCanvas, lastProcessed)` at the end of `updateBPM()` when `lastProcessed` is non-null.
- `index.html` CSS: Style `#waveform` with dark background, fixed height (~120px)

**Acceptance Criteria:**
- [ ] A green line waveform is visible on the waveform canvas after the buffer fills
- [ ] The waveform updates every ~2 seconds (in sync with `updateBPM`)
- [ ] The waveform shows oscillations when a face is present (not a flat line)

**Complexity:** Low

---

## Task 14: Style the complete UI layout

**Context:** All functional pieces are in place. Applies the final layout per the design doc's wireframe and ensures a clean, usable appearance.

**Depends on:** Task 12, Task 13

**Changes:**
- `index.html` CSS: Apply final layout:
  - Centered container, max-width 720px, dark background (`#111`), light text
  - Video + ROI overlay at top, full container width
  - BPM and status on a single row below video
  - Waveform canvas below BPM row, full container width
  - Hint text at bottom, muted color
  - Responsive: `width: 100%` on video and canvases

**Acceptance Criteria:**
- [ ] Layout matches the design doc's wireframe (video top, BPM + status middle, waveform below, hint bottom)
- [ ] All elements visible without scrolling on a 1280×720 viewport
- [ ] BPM value is ≥48px font and legible against dark background

**Complexity:** Low

---

## Task 15: Add favicon to suppress 404 error

**Context:** Browsers automatically request `/favicon.ico` on page load. When served via a local HTTP server (e.g., `python3 -m http.server`), this generates a 404 console error. Adding a minimal inline favicon in `index.html` suppresses this.

**Depends on:** Task 1

**Changes:**
- `index.html` `<head>`: Add `<link rel="icon" href="data:,">` — an empty data URI that satisfies the browser's favicon request with zero bytes and no external file.

**Acceptance Criteria:**
- [ ] No `favicon.ico` 404 error in the browser console
- [ ] No new files added to the project

**Complexity:** Trivial

---

## Task 16: Apply Hann window before FFT to reduce spectral leakage

**Context:** The raw signal buffer rarely contains an exact integer number of pulse cycles. When fed directly into the FFT, the sharp discontinuity at the buffer edges causes spectral leakage — energy from the true peak smears into neighboring frequency bins. This makes nearby bins appear artificially strong, causing BPM estimates to jump between bins (e.g., 50 ↔ 70). A Hann window tapers the signal to zero at both edges, eliminating the discontinuity and producing cleaner frequency peaks.

**Depends on:** Task 10

**Changes:**
- `signal.js`: Add and export `export function applyHannWindow(values)` — multiplies each sample by `0.5 * (1 - cos(2π * i / (N-1)))`, returns a new `Float64Array`.
- `index.html` `<script>`: Update import. In `updateBPM()`, apply the Hann window to the preprocessed signal before copying into the FFT input arrays.
- `tests/unit.test.js`: Add tests for `applyHannWindow`.

**Acceptance Criteria:**
- [ ] First and last samples of the windowed output are ~0 (tapered to zero at edges)
- [ ] Middle samples retain most of their amplitude
- [ ] Output length equals input length
- [ ] BPM estimates are more stable (less bin-hopping) when tested in browser
- [ ] `node --test tests/unit.test.js` passes all window tests

**Complexity:** Low

---

## Task 17: Add temporal smoothing to BPM estimates

**Context:** Even with windowing, individual BPM estimates can vary between updates due to noise, minor motion, or breathing. Real heart rate changes slowly (a few BPM over seconds), so averaging consecutive estimates rejects outlier jumps and produces a more stable reading. An exponential moving average (EMA) is the simplest approach — it weights recent estimates more heavily while smoothing out spikes.

**Depends on:** Task 10

**Changes:**
- `index.html` `<script>`: Add a CONFIG value `BPM_SMOOTHING_FACTOR: 0.3` (controls how much weight the new estimate gets; lower = smoother, higher = more responsive). In `updateBPM()`, after computing `estimatedBPM`, apply EMA: if `currentBPM` is null, set it directly; otherwise `currentBPM = CONFIG.BPM_SMOOTHING_FACTOR * estimatedBPM + (1 - CONFIG.BPM_SMOOTHING_FACTOR) * currentBPM`.

**Acceptance Criteria:**
- [ ] `CONFIG` object contains `BPM_SMOOTHING_FACTOR` key
- [ ] BPM display changes gradually rather than jumping between distant values
- [ ] First valid BPM estimate is used directly (no smoothing applied to the first reading)
- [ ] Adjusting `BPM_SMOOTHING_FACTOR` changes responsiveness (verified manually)

**Complexity:** Trivial

---

### Milestone 1: Live Video with ROI Overlay

**Completes:** Webcam video streaming with a visible forehead alignment guide and project scaffolding

**Tasks:** 1 through 3

**Demo:**
1. Open `index.html` in Chrome
2. Grant webcam permission
3. Verify: live video is visible with a green rectangle overlay in the upper-center area
4. Run `node --test tests/unit.test.js` → exits 0

**Caveats:** No signal processing yet. BPM display is placeholder only.

**Regression Tests:**
- [ ] Webcam video is visible after granting permission
- [ ] ROI overlay rectangle is visible and correctly positioned
- [ ] `node --test tests/unit.test.js` exits 0

---

### Milestone 2: Signal Capture Pipeline

**Completes:** Green channel extraction from video frames filling a circular buffer, running continuously

**Tasks:** 4 through 6

**Demo:**
1. Open `index.html` in Chrome, grant webcam permission
2. Open browser console
3. After 3 seconds, type: `console.log(signalBuffer.count, getBufferContents(signalBuffer).values.slice(0, 5))`
4. Verify: count > 60, values are numbers in [0, 255]
5. Run `node --test tests/unit.test.js` → all buffer tests pass

**Caveats:** No BPM estimation yet. Buffer fills silently.

**Regression Tests:**
- [ ] `signalBuffer.count` increases over time while video is active
- [ ] `getBufferContents(signalBuffer).values` contains numbers in [0, 255]
- [ ] `node --test tests/unit.test.js` passes all buffer tests

---

### Milestone 3: BPM Estimation with Quality Gating

**Completes:** End-to-end heart rate estimation: preprocessing → FFT → peak detection → quality check → BPM value

**Tasks:** 7 through 11

**Demo:**
1. Open `index.html` in Chrome, grant webcam permission
2. Position forehead in ROI, stay still, good lighting
3. Open browser console
4. After ~10 seconds: `console.log(currentBPM, signalQuality)`
5. Verify: `currentBPM` is in [45, 180], `signalQuality` is `'stable'`
6. Cover the camera → `signalQuality` becomes `'unstable'`
7. Run `node --test tests/unit.test.js` → all tests pass

**Caveats:** BPM computed but UI not yet styled (visible via console only).

**Regression Tests:**
- [ ] `node --test tests/unit.test.js` passes all tests (buffer, preprocessing, FFT, peak search, variance)
- [ ] `currentBPM` is non-null and in [45, 180] when face is properly positioned
- [ ] `signalQuality` is `'unstable'` when camera is covered
- [ ] `currentBPM` is null during calibration phase

---

### Milestone 4: Complete UI

**Completes:** Full user-facing application with BPM display, status indicator, waveform chart, and polished layout

**Tasks:** 12 through 14

**Demo:**
1. Open `index.html` in Chrome → see `Calibrating...`
2. Position forehead in ROI, stay still → after ~10s, see BPM and `Stable`
3. Observe rolling green waveform with visible oscillations
4. Move away → see `---` and `Unstable`
5. Compare BPM to manual 15-second pulse count × 4 → verify within ±5 BPM
6. Run `node --test tests/unit.test.js` → all tests still pass

**Caveats:** Accuracy depends on controlled conditions. CONFIG thresholds may need empirical tuning.

**Regression Tests:**
- [ ] UI shows `Calibrating...` during buffer fill phase
- [ ] UI shows integer BPM and `Stable` in green when signal is good
- [ ] UI shows `---` and `Unstable` in red when signal is poor
- [ ] Waveform canvas renders a visible green line
- [ ] `node --test tests/unit.test.js` passes all tests

---

## Verification
- [ ] `node --test tests/unit.test.js` exits 0 with all tests passing
- [ ] `index.html` opens in Chrome and Safari via local HTTP server (e.g., `python3 -m http.server`) — zero external dependencies
- [ ] BPM reading within ±5 BPM of manual pulse count under controlled conditions (still, well-lit, forehead centered)
- [ ] All three quality guard conditions (low variance, high variance, low prominence) trigger `Unstable`
- [ ] All tunable values are in `CONFIG` in `index.html` — no magic numbers in `signal.js` or tests

## Open Questions
- Exact CONFIG threshold values (`MIN_VARIANCE`, `MAX_VARIANCE`, `MIN_PEAK_PROMINENCE`) will need empirical tuning during Milestone 3. Initial values are educated guesses.
- Whether `requestVideoFrameCallback` `metadata.mediaTime` is consistently available across Chrome and Safari versions; may fall back to `performance.now() / 1000`.
