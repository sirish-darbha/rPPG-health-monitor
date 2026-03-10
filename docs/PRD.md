# Product Requirements Document — Remote PPG Heart Rate Monitor

## Overview

Browser-based heart rate monitor that detects BPM from webcam video of a user's face. No backend, no install.

**Accuracy target:** ±5 BPM of actual heart rate under controlled conditions (user still, well-lit, forehead centered in ROI).

## Scope

**In scope:**
- Heart rate (BPM) detection from webcam video

**Out of scope:**
- SpO₂, HRV, blood pressure, stress detection
- Motion compensation, multi-face support, mobile/touch optimization
- Backend, data persistence, or clinical-grade certification

## Functional Requirements

### Webcam & ROI
- Request webcam access via `getUserMedia`
- Render live video in a `<video>` element
- Overlay a forehead ROI box on the preview for user alignment (centered horizontally, upper-third vertically)
- Extract the average green channel value from all ROI pixels each frame

### Signal Processing
- Maintain a rolling buffer of ~300 green channel samples (~10s)
- Track per-sample timestamps to compute actual sampling rate
- Preprocess: detrend (subtract rolling mean), zero-mean, apply 5-sample moving average
- Run FFT on the processed buffer; find dominant peak in 0.75–3.0 Hz (45–180 BPM)
- Update BPM estimate every ~2 seconds

### UI
- Live webcam preview with ROI overlay
- Prominent BPM display; shows `---` when signal is unstable
- `Calibrating...` state for first ~10s while buffer fills
- Signal quality indicator: `Stable` / `Unstable`
- Rolling waveform chart of the green channel signal
- Usage hint: "Center your forehead in the box. Stay still. Ensure good lighting."

### Signal Quality Guardrails
Mark reading as `Unstable` when any of the following are true:
- Signal variance is below minimum threshold (no face detected or user too far)
- Signal variance is above maximum threshold (too much motion)
- FFT peak prominence is too low (no clear heartbeat)

BPM display is clamped to 45–180 BPM at all times.

## Success Criteria

BPM reading within ±5 BPM of actual heart rate when the user is sitting still, well-lit, with forehead centered in the ROI box. Validated by comparison against a manual pulse count.
