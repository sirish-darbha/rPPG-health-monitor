# High-Level Design — Remote PPG Heart Rate Monitor

## Signal Extraction

**Why green channel?** Blood absorbs green light more strongly than red or blue, making the green channel most sensitive to pulse-driven intensity changes in skin.

**ROI strategy:** Fixed forehead rectangle (centered, upper third of frame) rather than a face detector. Eliminates heavy ML dependencies; user manually aligns their forehead using the on-screen overlay.

**Sampling rate:** Timestamps are tracked per sample. Actual fps is computed from the timestamp series rather than assumed to be 30fps, since browsers do not guarantee a fixed frame rate.

**Frame callback:** `requestVideoFrameCallback` is used where available (Chrome, Safari) so the callback fires exactly once per new decoded video frame and receives an accurate media timestamp. Falls back to `requestAnimationFrame` on unsupported browsers.

## Signal Preprocessing Pipeline

| Step | Method | Purpose |
|------|--------|---------|
| Detrend | Subtract rolling mean (75-sample window, ~2.5s at 30fps) | Remove slow illumination drift without attenuating the ~1Hz pulse signal |
| Zero-mean | Subtract buffer mean | Center signal around zero |
| Smooth | 5-sample moving average | Suppress high-frequency noise |

## Heart Rate Estimation

FFT is run on the full preprocessed buffer (256 samples, ~8.5s at 30fps). 256 is a power of 2, which satisfies the Cooley-Tukey FFT requirement without zero-padding. The dominant frequency peak is identified within the physiological band of **0.75–3.0 Hz (45–180 BPM)**. BPM is derived as `peak_frequency × 60`.

Estimates are updated every ~2 seconds to balance responsiveness with stability.
## Signal Quality Gating

Three conditions trigger an `Unstable` state:

| Condition | Likely cause |
|-----------|-------------|
| Variance below minimum | No face in ROI, or user too far from camera |
| Variance above maximum | Excessive motion or lighting change |
| FFT peak prominence too low | No clear periodic signal (no detectable heartbeat) |

During `Unstable`, BPM is hidden (`---`) to avoid displaying meaningless readings. During the initial ~10s buffer fill, `Calibrating...` is shown instead.

## UI Layout

```
┌─────────────────────────────────────┐
│  [Webcam preview + ROI box overlay] │
├─────────────────────────────────────┤
│  BPM: 72          Stable            │
│  [Rolling green channel waveform]   │
│  "Center your forehead in the box…" │
└─────────────────────────────────────┘
```
