# Remote PPG Heart Rate Monitor — Build Prompt

## Goal

Build a **minimum viable proof-of-concept** that detects heart rate (BPM) from a user's face using their webcam, running entirely in the browser. No backend, no install, instant demo.

## Background

Remote photoplethysmography (rPPG) detects heart rate by measuring tiny periodic color changes in skin caused by blood flow. Each heartbeat changes blood volume in skin capillaries, which slightly changes reflected light — particularly in the green channel. A camera can capture these sub-pixel intensity shifts, and signal processing can extract the pulse frequency.

Heart rate via rPPG is the most validated camera-based vital sign. Other vitals (SpO₂, blood pressure, stress) are experimental and out of scope.

## Why browser over Python

No dependency installation, no environment setup, no packaging. The Canvas API gives direct pixel access to webcam frames. Instant preview in artifact.

**Key tradeoff:** Skip a real face detector (TensorFlow.js / BlazeFace) in favor of a fixed region-of-interest (ROI) that the user aligns manually. This eliminates a heavy dependency and cuts build time.

---

For full functional requirements, scope, constraints, and success criteria, see [`PRD.md`](PRD.md) (same directory).
