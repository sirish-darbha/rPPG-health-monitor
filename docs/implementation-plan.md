# Implementation Plan: Browser-based rPPG Heart Rate Monitor

**Goal:** Build a single-file, zero-dependency browser app that estimates heart rate (BPM) from webcam video using green channel rPPG, accurate to ±5 BPM under controlled conditions.

**Scope:**
- In scope: Webcam capture, ROI overlay, green channel extraction, signal preprocessing, FFT-based BPM estimation, signal quality gating, waveform display, calibration state
- Out of scope: SpO₂, HRV, motion compensation, multi-face, mobile optimization, backend, persistence

**Prerequisites:**
- All project docs (PRD, architecture, design, ADRs) are finalized and agreed upon
- Development machine has Chrome or Safari with webcam access

---

## Task 1: Create HTML skeleton with CONFIG object

**Context:** Every subsequent task builds on a base HTML file. The CONFIG object is the single source of truth for all tunable values (per CLAUDE.md). Establishing the file structure and config first prevents scattering magic numbers across later tasks.

**Depends on:** None

**Changes:**
- `index.html`: Create file with `<!DOCTYPE html>`, `<head>` (title, meta charset/viewport), `<body>` with placeholder elements (`<video>`, two `<canvas>` elements — one hidden for pixel access, one for waveform), BPM display `<div>`, status `<span>`, hint `<p>`. Add `<script>` block containing `const CONFIG = { ... }` with all tunable values:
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
- [ ] `CONFIG` object is accessible from the browser console and contains all keys listed above
- [ ] All DOM elements (`video`, both canvases, BPM display, status span, hint text) are present in the DOM

**Complexity:** Trivial

---

## Task 2: Implement webcam capture and video display

**Context:** The app needs live webcam video as its input source. This task requests camera access via `getUserMedia` and pipes the stream to the `<video>` element. It also handles the permission-denied case gracefully.

**Depends on:** Task 1

**Changes:**
- `index.html` `<script>`: Add `async function startCamera()` that calls `navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } })`, sets `video.srcObject`, and calls `video.play()`. On error, display a message in the BPM display area. Call `startCamera()` on page load.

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
- `index.html`: Style the video and overlay canvas to stack via CSS (`position: relative` container, `position: absolute` overlay canvas)
- `index.html` `<script>`: Add `function drawROI(canvas, videoWidth, videoHeight)` that computes ROI rectangle from `CONFIG.ROI_WIDTH_RATIO`, `CONFIG.ROI_HEIGHT_RATIO`, `CONFIG.ROI_Y_OFFSET_RATIO` relative to the video dimensions, and draws a semi-transparent green rectangle with a border. Call `drawROI` once video dimensions are known (on `loadedmetadata` event) and resize the overlay canvas to match video display size.

**Acceptance Criteria:**
- [ ] A green-bordered rectangle is visible overlaying the video, centered horizontally and in the upper portion of the frame
- [ ] The ROI rectangle resizes correctly if CONFIG ratios are changed
- [ ] The overlay does not block or obscure the video feed underneath

**Complexity:** Low

---

## Task 4: Extract green channel average from ROI pixels

**Context:** Each video frame must yield a single green channel scalar — the raw rPPG signal. This uses the hidden canvas to access pixel data via `getImageData`, restricted to the ROI region.

**Depends on:** Task 3

**Changes:**
- `index.html` `<script>`: Add `function extractGreenFromROI(video, hiddenCanvas)` that draws the current video frame onto the hidden canvas, computes ROI bounds (same formula as Task 3), calls `getImageData` for the ROI region, iterates pixels to compute the average green channel value (index 1 of every 4-byte pixel), and returns the scalar.

**Acceptance Criteria:**
- [ ] `extractGreenFromROI` returns a number between 0 and 255 when video is active
- [ ] Calling the function twice on the same frame returns the same value (deterministic)
- [ ] The function uses the ROI bounds from CONFIG, not hardcoded coordinates

**Complexity:** Low

---

## Task 5: Implement circular signal buffer with timestamps

**Context:** The signal buffer stores the last 256 green channel samples and their timestamps. It must handle variable frame rates and provide the data needed for FFT and preprocessing.

**Depends on:** Task 1 (uses CONFIG.BUFFER_SIZE)

**Changes:**
- `index.html` `<script>`: Add signal buffer state: `const signalBuffer = { values: new Float64Array(CONFIG.BUFFER_SIZE), timestamps: new Float64Array(CONFIG.BUFFER_SIZE), count: 0, index: 0 }`. Add `function pushSample(value, timestamp)` that writes to the current index (mod BUFFER_SIZE), increments count and index. Add `function getBufferContents()` that returns the filled portion of values and timestamps in chronological order (handles wrap-around). Add `function computeSamplingRate()` that returns the average sampling rate from the timestamp series.

**Acceptance Criteria:**
- [ ] After pushing 10 samples, `getBufferContents()` returns exactly 10 values in insertion order
- [ ] After pushing 300 samples (more than BUFFER_SIZE=256), `getBufferContents()` returns exactly 256 values, oldest samples discarded
- [ ] `computeSamplingRate()` returns a plausible value (~30 Hz) given evenly spaced timestamps

**Complexity:** Low

---

## Task 6: Implement frame capture loop using requestVideoFrameCallback

**Context:** Frames must be captured in sync with actual video frame delivery. Per ADR-004, `requestVideoFrameCallback` is preferred with `requestAnimationFrame` as fallback. Each frame pushes a green channel sample into the buffer.

**Depends on:** Task 4, Task 5

**Changes:**
- `index.html` `<script>`: Add `function onFrame(now, metadata)` (rVFC signature) that calls `extractGreenFromROI`, calls `pushSample` with the green value and `metadata.mediaTime` (or `performance.now()` for rAF fallback), and re-registers the callback. Add `function startCapture(video)` that checks for rVFC support and registers accordingly. Call `startCapture` after camera starts in Task 2's flow.

**Acceptance Criteria:**
- [ ] After starting the camera and waiting 3 seconds, `signalBuffer.count` is > 0 and increasing
- [ ] In Chrome, `requestVideoFrameCallback` is used (verified by logging or breakpoint)
- [ ] The frame loop continues running without stopping or throwing errors

**Complexity:** Low

---

## Task 7: Implement signal preprocessing (detrend, zero-mean, smooth)

**Context:** Raw green channel values contain slow drift (lighting changes) and high-frequency noise. The preprocessing pipeline (per design doc) removes these before FFT: detrend via rolling mean subtraction, zero-mean centering, and 5-sample moving average smoothing.

**Depends on:** Task 5 (needs buffer data)

**Changes:**
- `index.html` `<script>`: Add `function preprocessSignal(values)` that:
  1. Detrends: for each sample, subtracts the mean of the surrounding `CONFIG.DETREND_WINDOW` samples (handles edges by shrinking the window)
  2. Zero-means: subtracts the overall mean of the detrended signal
  3. Smooths: applies a `CONFIG.SMOOTH_WINDOW`-sample moving average
  Returns a new `Float64Array` of processed values.

**Acceptance Criteria:**
- [ ] Given a constant input array (all same value), output is all zeros (detrend + zero-mean eliminates DC)
- [ ] Given a sine wave input, output retains the sine wave shape (not flattened)
- [ ] Output length equals input length

**Complexity:** Medium

---

## Task 8: Implement vanilla JS FFT

**Context:** Per ADR-006, FFT is implemented in vanilla JS. The Cooley-Tukey radix-2 DIT algorithm is used since the buffer size (256) is a power of 2. This is the core frequency analysis step.

**Depends on:** Task 1 (uses CONFIG.BUFFER_SIZE)

**Changes:**
- `index.html` `<script>`: Add `function fft(real, imag)` that performs an in-place Cooley-Tukey radix-2 FFT on the `real` and `imag` arrays (both length must be power of 2). Add `function computeMagnitude(real, imag)` that returns an array of magnitudes (`sqrt(re² + im²)`) for the first half of the spectrum (up to Nyquist).

**Acceptance Criteria:**
- [ ] FFT of a buffer containing a pure sine wave at 1.0 Hz (given known sampling rate) produces a dominant peak at the 1.0 Hz bin
- [ ] FFT of an all-zero input returns all-zero magnitudes
- [ ] `computeMagnitude` returns an array of length `N/2`

**Complexity:** Medium

---

## Task 9: Implement peak search in physiological band

**Context:** After FFT, the dominant frequency peak must be found within 0.75–3.0 Hz (45–180 BPM). This converts the frequency to BPM. Also computes peak prominence for quality gating (Task 11).

**Depends on:** Task 8, Task 5 (needs sampling rate)

**Changes:**
- `index.html` `<script>`: Add `function findDominantPeak(magnitudes, samplingRate, bufferSize)` that:
  1. Computes frequency resolution: `samplingRate / bufferSize`
  2. Finds the bin range corresponding to `CONFIG.FREQ_MIN` – `CONFIG.FREQ_MAX`
  3. Finds the bin with the maximum magnitude in that range
  4. Returns `{ frequencyHz, bpm, prominence }` where `bpm = frequencyHz * 60` and `prominence = peakMagnitude / meanMagnitude` (mean of magnitudes in the band)

**Acceptance Criteria:**
- [ ] Given magnitudes with a clear peak at the bin for 1.2 Hz, returns `bpm` ≈ 72
- [ ] Returns a frequency within [0.75, 3.0] Hz regardless of where the global maximum lies
- [ ] `prominence` is > 1.0 when there is a clear peak, and close to 1.0 when magnitudes are flat

**Complexity:** Low

---

## Task 10: Wire up BPM estimation on a 2-second update interval

**Context:** All signal processing components (Tasks 7–9) are now ready. This task connects them: every ~2 seconds, pull the buffer contents, preprocess, run FFT, find the peak, and update the BPM value.

**Depends on:** Task 6, Task 7, Task 8, Task 9

**Changes:**
- `index.html` `<script>`: Add state variables `let currentBPM = null; let signalQuality = 'calibrating';`. Add `function updateBPM()` that: checks if buffer has enough samples (at least `CONFIG.BUFFER_SIZE`), calls `getBufferContents`, `computeSamplingRate`, `preprocessSignal`, runs `fft`, calls `findDominantPeak`, stores result in `currentBPM`. Add `setInterval(updateBPM, CONFIG.UPDATE_INTERVAL_MS)`.

**Acceptance Criteria:**
- [ ] After the buffer fills (~8.5s), `currentBPM` becomes a non-null number between 45 and 180
- [ ] `currentBPM` updates approximately every 2 seconds (not every frame)
- [ ] Before the buffer is full, `currentBPM` remains null (calibrating state)

**Complexity:** Low

---

## Task 11: Implement signal quality gating

**Context:** Per PRD, readings are marked `Unstable` when signal variance is out of range or FFT peak prominence is too low. This prevents displaying meaningless BPM values.

**Depends on:** Task 10

**Changes:**
- `index.html` `<script>`: Modify `updateBPM()` to: compute variance of the preprocessed signal, check `variance < CONFIG.MIN_VARIANCE` or `variance > CONFIG.MAX_VARIANCE` or `prominence < CONFIG.MIN_PEAK_PROMINENCE`. Set `signalQuality = 'stable'` or `'unstable'` accordingly. When unstable, set `currentBPM = null`. Add helper `function computeVariance(values)`.

**Acceptance Criteria:**
- [ ] When the camera is covered (very low variance), `signalQuality` is `'unstable'`
- [ ] When a face is properly positioned and still, `signalQuality` is `'stable'`
- [ ] When `signalQuality` is `'unstable'`, `currentBPM` is null

**Complexity:** Low

---

## Task 12: Implement BPM display and status UI updates

**Context:** The user-facing display must show the current BPM (or `---`), the calibration/stable/unstable state, and the usage hint. This wires the computed state to the DOM.

**Depends on:** Task 10, Task 11

**Changes:**
- `index.html` `<script>`: Add `function updateUI()` that:
  - If `signalBuffer.count < CONFIG.BUFFER_SIZE`: show `Calibrating...` for BPM, hide status
  - If `signalQuality === 'unstable'`: show `---` for BPM, show `Unstable` in red
  - If `signalQuality === 'stable'`: show `currentBPM` rounded to nearest integer, show `Stable` in green
  Call `updateUI()` at the end of `updateBPM()`.
- `index.html` CSS: Style BPM display (large font), status indicator (color-coded), hint text (muted)

**Acceptance Criteria:**
- [ ] On page load (after camera starts), BPM area shows `Calibrating...`
- [ ] After buffer fills with face in ROI, BPM area shows a number (45–180) and status shows `Stable` in green
- [ ] When face is removed from ROI, BPM shows `---` and status shows `Unstable` in red

**Complexity:** Low

---

## Task 13: Implement rolling waveform chart

**Context:** Per PRD, a rolling waveform of the green channel signal helps the user see their pulse visually and judge signal quality. Drawn on a dedicated canvas using Canvas 2D API (per ADR-002).

**Depends on:** Task 5, Task 7

**Changes:**
- `index.html` `<script>`: Add `function drawWaveform(canvas, values)` that:
  - Clears the canvas
  - Draws a horizontal zero line
  - Maps the preprocessed signal values to canvas coordinates (x = sample index scaled to canvas width, y = value scaled to canvas height with auto-ranging)
  - Draws the signal as a continuous green line
  Call `drawWaveform` at the end of `updateBPM()` with the preprocessed signal.
- `index.html` CSS: Style waveform canvas with dark background, fixed height

**Acceptance Criteria:**
- [ ] A green line waveform is visible on the waveform canvas after the buffer starts filling
- [ ] The waveform updates every ~2 seconds (in sync with BPM updates)
- [ ] The waveform shows oscillations when a face is present (not a flat line)

**Complexity:** Low

---

## Task 14: Style the complete UI layout

**Context:** All functional pieces are in place. This task applies the final layout (per design doc's UI Layout section) and ensures a clean, usable appearance.

**Depends on:** Task 12, Task 13

**Changes:**
- `index.html` CSS: Apply layout:
  - Centered container, max-width ~720px
  - Video + ROI overlay at top
  - BPM and status on a single row below video
  - Waveform canvas below BPM row
  - Hint text at the bottom
  - Dark theme (dark background, light text) for better contrast with green waveform
  - Responsive: video and waveform scale to container width

**Acceptance Criteria:**
- [ ] Layout matches the design doc's UI Layout wireframe (video top, BPM + status middle, waveform below, hint at bottom)
- [ ] All elements are visible without scrolling on a 1280×720 viewport
- [ ] Text is legible and BPM value is prominently sized (≥48px font)

**Complexity:** Low

---

### Milestone 1: Live Video with ROI Overlay

**Completes:** Webcam video streaming with a visible forehead alignment guide

**Tasks:** 1 through 3

**Demo:**
1. Open `index.html` in Chrome
2. Grant webcam permission
3. Verify: live video is visible with a green rectangle overlay in the upper-center area

**Caveats:** No signal processing yet. BPM display is placeholder only.

**Regression Tests:**
- [ ] Webcam video is visible after granting permission
- [ ] ROI overlay rectangle is visible and correctly positioned

---

### Milestone 2: Signal Capture Pipeline

**Completes:** Green channel extraction from video frames into a circular buffer, running continuously

**Tasks:** 4 through 6

**Demo:**
1. Open `index.html` in Chrome, grant webcam permission
2. Open browser console
3. After 3 seconds, run: `console.log(signalBuffer.count, getBufferContents().values.slice(0, 5))`
4. Verify: count is > 60, values are numbers between 0 and 255

**Caveats:** No BPM estimation or UI feedback yet. Buffer fills silently.

**Regression Tests:**
- [ ] `signalBuffer.count` increases over time while video is active
- [ ] `getBufferContents().values` contains numbers in the [0, 255] range

---

### Milestone 3: BPM Estimation with Quality Gating

**Completes:** End-to-end heart rate estimation: preprocessing → FFT → peak detection → quality check → BPM value

**Tasks:** 7 through 11

**Demo:**
1. Open `index.html` in Chrome, grant webcam permission
2. Position forehead in ROI box, stay still, ensure good lighting
3. Open browser console
4. After ~10 seconds, run: `console.log(currentBPM, signalQuality)`
5. Verify: `currentBPM` is a number between 45 and 180, `signalQuality` is `'stable'`
6. Cover the camera → verify `signalQuality` changes to `'unstable'`

**Caveats:** BPM is computed but UI display is not yet wired up (only visible via console).

**Regression Tests:**
- [ ] `currentBPM` is non-null and in [45, 180] range when face is properly positioned
- [ ] `signalQuality` is `'unstable'` when camera is covered
- [ ] `currentBPM` is null during calibration phase (first ~8.5s)

---

### Milestone 4: Complete UI

**Completes:** Full user-facing application with BPM display, status indicator, waveform chart, and polished layout

**Tasks:** 12 through 14

**Demo:**
1. Open `index.html` in Chrome
2. Grant webcam permission → see `Calibrating...` state
3. Position forehead in ROI box, stay still → after ~10s, see BPM number and `Stable` indicator
4. Observe rolling green waveform showing pulse oscillations
5. Move away from camera → see `---` and `Unstable` indicator
6. Compare displayed BPM against a manual 15-second pulse count × 4 → verify within ±5 BPM

**Caveats:** Accuracy depends on controlled conditions (still, well-lit, forehead centered). CONFIG thresholds may need manual tuning.

**Regression Tests:**
- [ ] UI shows `Calibrating...` during buffer fill phase
- [ ] UI shows numeric BPM and `Stable` when signal is good
- [ ] UI shows `---` and `Unstable` when signal is poor
- [ ] Waveform canvas renders a visible line

---

## Verification
- [ ] Single `index.html` file, zero external dependencies, opens directly in Chrome and Safari
- [ ] BPM reading within ±5 BPM of manual pulse count under controlled conditions (user still, well-lit, forehead centered in ROI)
- [ ] All three signal quality guard conditions (low variance, high variance, low prominence) correctly trigger `Unstable` state
- [ ] All tunable values are declared in the single `CONFIG` object — no magic numbers elsewhere in the script

## Open Questions
- Exact CONFIG threshold values (`MIN_VARIANCE`, `MAX_VARIANCE`, `MIN_PEAK_PROMINENCE`) will likely need empirical tuning during Milestone 3 testing. Initial values are educated guesses.
- Whether `requestVideoFrameCallback` provides `metadata.mediaTime` consistently across Chrome and Safari versions; may need to fall back to `performance.now()` for timestamps.
