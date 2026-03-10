# Architecture — Remote PPG Heart Rate Monitor

## Overview

Entirely client-side, single HTML file. No backend, no ML models, no frameworks, no dependencies. All signal processing and rendering are implemented in vanilla JS with native browser APIs.

## Data Flow

```
getUserMedia (webcam)
  → <video> element           # live preview with ROI overlay
    → hidden <canvas>         # per-frame pixel access
      → ROI extraction        # forehead region: centered, upper third
        → green channel avg   # scalar value per frame
          → rolling buffer    # 256 samples / ~8.5s
            → preprocessing   # detrend → zero-mean → 5-sample moving avg
              → FFT
                → peak search # 0.75–3.0 Hz band (45–180 BPM)
                  → BPM display (updated every ~2s)
```

## Components

| Layer | Mechanism | Notes |
|-------|-----------|-------|
| Capture | `getUserMedia` + `requestVideoFrameCallback` (falls back to `requestAnimationFrame`) | Fires once per new video frame; provides accurate media timestamps |
| Pixel access | Hidden `<canvas>` + `getImageData` | No server round-trips |
| Signal buffer | Circular array with timestamps | Handles variable frame rates |
| FFT | Vanilla JS implementation | No external DSP library |
| UI | Plain HTML + CSS + Canvas 2D API | Waveform drawn on `<canvas>`; DOM updated directly |

## Constraints

- Single `.html` file; zero external dependencies
- No TensorFlow.js, no ML models, no frameworks
- Open directly in browser (no server needed); must work in Chrome and Safari with webcam permission
