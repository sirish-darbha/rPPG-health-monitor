# Architectural Decision Records — Remote PPG Heart Rate Monitor

---

## ADR-001: Vanilla HTML/JS over React

**Context:** The app is a single-view POC with straightforward state (signal buffer, BPM value, quality flag). A framework was considered to speed up UI development.

**Decision:** Use a single `.html` file with plain HTML, CSS, and vanilla JS. No React, no build step, no package manager.

**Rationale:**
- Zero dependencies means the file opens directly in any browser — no server, no install
- React adds value for component reuse and complex state; neither applies here
- Eliminates JSX transform, bundler config, and CDN loading overhead

**Consequences:** All DOM updates are done imperatively. Acceptable for a one-view POC with a handful of elements.

---

## ADR-002: Canvas 2D API for waveform rendering over charting library

**Context:** A rolling waveform of the green channel signal is required. Recharts was initially considered.

**Decision:** Draw the waveform directly on a `<canvas>` element using the Canvas 2D API.

**Rationale:**
- Recharts is ~200KB gzipped and requires React; both are excluded (see ADR-001)
- A rolling line chart for a single signal is ~30 lines of canvas code
- Canvas rendering is faster and has no layout overhead for real-time updates

**Consequences:** No interactive tooltips or axis labels from a library. Acceptable for a POC waveform display.

---

## ADR-003: Fixed forehead ROI over ML-based face detection

**Context:** Accurate rPPG requires sampling from skin pixels (ideally forehead). A face detector (TensorFlow.js / BlazeFace) would locate the forehead automatically.

**Decision:** Use a fixed rectangle (centered horizontally, upper third of frame) and ask the user to align manually via an on-screen overlay.

**Rationale:**
- TensorFlow.js is a heavy dependency (~1MB+) incompatible with the zero-dependency constraint
- Manual alignment is sufficient for a controlled POC environment
- Eliminates inference latency and complexity

**Consequences:** Requires user cooperation for correct positioning. Not suitable for production; acceptable for POC validation.

---

## ADR-004: `requestVideoFrameCallback` for frame capture

**Context:** Frames need to be sampled in sync with actual video frame delivery. `requestAnimationFrame` (rAF) fires at display refresh rate (~60Hz), causing duplicate frame processing when the webcam delivers ~30fps.

**Decision:** Use `requestVideoFrameCallback` (rVFC) where available; fall back to `requestAnimationFrame` on unsupported browsers.

**Rationale:**
- rVFC fires exactly once per new decoded video frame and provides an accurate media timestamp
- Avoids processing duplicate frames, improving signal fidelity
- Supported in Chrome and Safari; fallback ensures broad compatibility

**Consequences:** Timestamps from rVFC are more accurate than `performance.now()` in rAF, improving the computed sampling rate used in FFT frequency resolution.

---

## ADR-005: 256-sample buffer size

**Context:** The signal buffer size determines FFT input length, calibration time, and frequency resolution. The original spec used ~300 samples (~10s). Standard Cooley-Tukey FFT requires a power-of-2 input length.

**Decision:** Use a fixed buffer of 256 samples (~8.5s at 30fps).

**Rationale:**
- 256 is a power of 2 — satisfies FFT requirements without zero-padding logic
- ~8.5s calibration is acceptable (shorter than the original ~10s)
- 512 samples (~17s) was considered but the calibration delay was too long for a POC demo

**Consequences:** Slightly lower frequency resolution than a 512-sample buffer, but sufficient for the 0.75–3.0 Hz physiological band.

---

## ADR-006: Vanilla JS FFT over external DSP library

**Context:** FFT is required to extract the dominant frequency from the green channel signal buffer.

**Decision:** Implement FFT in vanilla JS with no external DSP library.

**Rationale:**
- External DSP libraries are unnecessary dependencies for a single FFT operation, violating the zero-dependency constraint (see ADR-001)
- A vanilla JS FFT for the ~300-sample buffer is manageable in scope

**Consequences:** Custom FFT implementation must be verified correct. Acceptable given the small, well-understood input size.
