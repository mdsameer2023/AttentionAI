## Latest desktop Chrome evidence - November 27, 2026

Apper integration preparation: see the [integration plan](docs/APPER_INTEGRATION_PLAN.md). The companion is separate from localhost. The controlled eye-state test is pending and the acceptance checklist remains **1/14**. Phase 3 is **NOT READY**.

Phase 2.6 is tracking the remaining live checks in the [final acceptance report](docs/PHASE2_FINAL_ACCEPTANCE.md). Desktop Chrome calibration passed with `success · 100%`. The final manual checklist is **1/14 complete** and the controlled OPEN/CLOSED/OPEN eye-state test is next. The latest screenshots show 9.4 FPS, 73.6 ms frame processing and 30 seconds of camera runtime. Calibration duration and sustained performance measurements remain pending. Phase 3 is **NOT READY**. Final regression counts will be recorded after the manual checks and any fixes.

Camera, preview, face detection and visible landmark rendering are confirmed. The screenshots added an open-eye EAR reading, rendered blink counters, CENTER gaze, FORWARD pose, a 9.1 FPS snapshot and 85.5 ms frame processing. Calibration collection was visible at 5%. Completion, controlled behavior, motion alignment and sustained timing still need live evidence. Phase 3 is **NOT READY**. See the [hardware verification log](docs/PHASE2_HARDWARE_VERIFICATION.md).

## Phase 2 closure checkpoint — November 26, 2026

Implementation is complete. The latest recorded automated run passed 55 backend tests, 25 frontend tests and the production build. Flask health, the Vite proxy on port 5173 and a real WebSocket ping were rechecked successfully. Desktop Chrome camera access, preview, one-face detection and landmark rendering passed based on the developer screenshot. It shows a single reading of 3.8 inference FPS. Test A stop/restart and the live calibration, motion alignment and sustained performance checks are pending. Phase 3 is **NOT READY**. See the [hardware verification log](docs/PHASE2_HARDWARE_VERIFICATION.md).

## Phase 2.5 verification — November 24, 2026

Local Flask, Vite and WebSocket checks passed. Development diagnostics are available at `/monitor?diagnostics=1` with a sanitized local JSON export. Backend 55/55, frontend 25/25 and production build passed. Desktop Chrome hardware, live overlay and live performance remain pending, so Phase 3 readiness is **NOT READY**. See the [hardware verification checklist](docs/PHASE2_HARDWARE_VERIFICATION.md) for observations, measurements and startup steps.

## Final fix and verification — November 22, 2026

This section supersedes the historical Phase 2 notes below. Phase 3 acceptance is **NOT READY** until real directional webcam behavior is validated. The separate attention-score change remains as explicitly requested by the user.

### Calibration root cause and fix

The previous algorithm required 20 samples inside a 3.5-second sliding window. At 3.6 FPS that window contains only about 13 samples, so it could never succeed even with perfect measurements. This was reproduced with controlled timestamps.

Collection now retains stable samples for a bounded 12-second attempt, requires at least three seconds of observations, and adapts the required sample target to measured arrival FPS (20 minimum, target capped at 45). Fast input can supply more than 45 samples while meeting the duration requirement. The original stability standard-deviation limits remain unchanged: EAR .035 per eye, gaze .06/.09, pose 3 degrees per axis. Low FPS receives additional time, not looser quality requirements. A gap over 1.25 seconds resets the stable collection; shorter dropped-frame gaps are tolerated. Missing/multiple faces still fail explicitly. Invalid gaze/pose observations are not counted. Timeout messages distinguish insufficient valid samples from unstable measurements.

The existing calibration button becomes Cancel Calibration during collection. Cancellation is handled through monitoring:calibration-cancel and returns calibration status. Retry remains available. A 13-second client watchdog ends the UI wait if frames stop arriving; stop/disconnect clears the watchdog. A previous successful baseline remains preserved on failed/cancelled recalibration.

| Simulated inference FPS | Completion seconds | Valid samples collected | Result |
|---|---:|---:|---|
| 3 | 6.667 | 20 | PASS |
| 3.6 | 5.556 | 20 | PASS |
| 5 | 4.000 | 20 | PASS |
| 10 | 3.100 | 31 | PASS |
| 15 | 3.067 | 46 | PASS |
| 30 | 3.033 | 91 | PASS |

These are stable synthetic observations with controlled timestamps, not a live-webcam speed claim. The server still caps frame submissions at 15 FPS; 30 FPS tests exercise tracker behavior independently.

### Profiling and focused optimization

Run ` .\.venv\Scripts\python.exe backend/tests/profile_pipeline.py ` from the root. The optional script downloads Google's public portrait into memory, warms the actual MediaPipe model for five frames, and measures 30 JPEG frames with longest edge 640 pixels. Measured median times on November 21:

| Stage | Median milliseconds |
|---|---:|
| OpenCV JPEG encoding | 2.383 |
| JPEG decoding | 2.660 |
| MediaPipe inference | 39.251 |
| Gaze/EAR/head geometry | 1.760 |
| Entire detector observation | 42.192 |
| Temporal tracking | 0.101 |
| Entire measured Python/JPEG loop | 46.890 |

Inference was the largest measured stage. No model, image-resolution or confidence reduction was made. The existing initialized model is reused per connection and backpressure remains one outstanding frame.

A separate verified scheduling issue added the entire target interval *after* processing. At a controlled 200ms processing/ack duration and a 10 FPS target, the old scheduler adds 100ms; the new scheduler adds 10ms (300ms versus 210ms cycle, theoretical 3.33 versus 4.76 FPS). This is a scheduling calculation covered by a regression test, not measured before/after hardware throughput. The new delay subtracts elapsed capture/encoding/roundtrip time from the target period and respects the 15 FPS cap.

The hook now exposes a transient timing ref with capture_ms, encoding_ms (including FileReader), roundtrip_ms, backend_ms, transport_overhead_ms and total_ms; frame acknowledgements include processing_ms. Transport overhead is roundtrip minus backend processing, not pure one-way network latency. No frame data is retained in these timings. Real browser capture/network/end-to-end benchmarks remain pending because the controlled browser denied webcam permission. The Python encode benchmark is not a browser encoding measurement.

### Regression and direction verification

Complete backend suite: **55/55 passed**. Complete frontend suite: **19/19 passed**. Production build: **PASS** (rebuilt after final CSS touch-target adjustment).

Added tests cover all six calibration FPS rates, temporary drops, invalid gaze, sparse data rejection, instability reasons, cancel/retry socket behavior, low-FPS observed blink cycles, rapid blinks, prolonged closure and missing/out-of-frame landmarks. Existing geometry, projected solvePnP rotation, six gaze directions, mirror mapping, camera cleanup, reconnect, frame backpressure and attention-score tests remain enabled. New frontend tests cover cancellation, no-frame watchdog, cleanup, scheduling delay and timing metadata. Camera denial was also exercised in the real browser.

EAR/eye transitions, blink, gaze and head-pose algorithms pass automated fixtures. A brief blink occurring entirely between low-FPS samples cannot be recovered. These tests do not establish human accuracy, vertical-gaze reliability, or robustness across glasses/lighting.

### Responsive verification and screenshots

Monitoring and dashboard were checked at 375, 768, 1024, 1440 and 1920 CSS pixels. Measured document widths were 360, 753, 1009, 1425 and 1905 respectively (the difference is the scrollbar), with no horizontal document overflow. Video and canvas bounding rectangles matched at measured tablet/desktop widths. Mobile navigation opened and navigated to Settings, then back to Monitoring. Expanded threshold controls were checked at 375px. Existing small-screen detection cards now stack; camera/calibration/navigation controls and threshold inputs/summary have minimum 44px touch targets. Final browser measurement confirmed seven expanded threshold targets at 44px height.

Screenshots are in `docs/verification/`; see [screenshot evidence](docs/verification/README.md). These are camera-off layouts. The dashboard had no recorded sessions, so chart containers/empty states were verified, not populated charts. Actual moving-face overlay alignment and camera-active responsive states still require hardware validation. Some screenshot captures returned stale frames immediately after viewport changes; DOM dimensions and subsequent visual observations were used for verification. Screenshots supplement, rather than replace, those measurements.

### Local WebSocket port issue

During manual testing, a second Vite process moved to 5174. The backend correctly rejected that unlisted origin with HTTP 400. Vite now uses explicit port 5173 and strictPort:true. A second launch was tested and failed clearly with 'Port 5173 is already in use' instead of silently moving to another origin. CORS origins were not broadened. Use http://127.0.0.1:5173/monitor and run only one frontend instance.

### Files changed in this final-fix pass

- backend/app/vision/tracking.py: adaptive bounded calibration, progress, reasoned failure, cancellation.
- backend/app/monitoring.py: cancellation event and processing duration in frame acknowledgements.
- backend/tests/test_phase2_final.py: calibration, blink and cancellation regressions.
- backend/tests/profile_pipeline.py: real-model public-image stage profiler.
- frontend/src/useMonitoring.js: calibration watchdog/cancel lifecycle, timing ref, elapsed-time capture scheduling and stale FileReader error guard.
- frontend/src/useMonitoring.test.jsx: lifecycle and performance regression checks.
- frontend/src/Monitor.jsx: cancellation using the existing calibration button.
- frontend/src/styles.css: narrow-screen stacking and touch-target fixes.
- frontend/vite.config.js: fixed dev port and strict port handling.
- PHASE2.md, docs/TESTING.md, docs/verification/: verification records and screenshot evidence.

### Hardware status and exact remaining checks

**PENDING.** A physical camera was enumerated, but the in-app browser denied camera access. The developer agreed to assist, then reported the 5174 WebSocket error. No subsequent successful calibration/directional results have been received. An earlier user screenshot establishes that face landmarks rendered, not that every directional/blink test passes.

1. Start the backend from the project root: `.\.venv\Scripts\python.exe backend\run.py`.
2. Start one frontend: `npm.cmd --prefix frontend run dev`. If 5173 is occupied, use the existing instance; do not switch to 5174.
3. In Chrome/Edge open http://127.0.0.1:5173/monitor, allow camera, hard refresh after code updates, and select Enable Camera.
4. Hold your face forward with eyes open; calibrate for up to 12 seconds. Record success/failure, FPS, completion time and the exact message. Cancel once and retry.
5. Perform 10 separated normal blinks, several rapid blinks and a two-second eye closure. Record observed count versus actual count, eye states and closure duration. Prolonged closure must not repeatedly increment blink count.
6. Hold center/left/right/up/down gaze for two seconds each, then repeat with head turns and tilt. Record gaze/head labels and yaw/pitch/roll; repeat with mirror toggled. UNKNOWN is appropriate when signals are unreliable.
7. Leave/return to frame; partially occlude eyes; add a second face; check unknown/multi-face behavior. Stop camera and confirm its activity indicator turns off. Restart and test disconnect recovery.
8. Repeat overlay alignment and controls at requested widths with live video. Check populated charts when genuine session data is available; do not insert fake sessions.

Needed evidence: browser/version, camera model, lighting, approximate FPS, calibration result/time, counted versus performed blinks, observed labels/angles for each direction, and stop/recovery outcome. Screenshots of metrics are sufficient; recording or saving private video is not required.

Remaining blockers: live webcam eye/blink and directional validation; camera-active overlay/responsive validation; populated-chart checks when real data is available; live end-to-end performance measurements. **Phase 3 readiness: NOT READY** under the requested final acceptance criteria.

---

> Update: requested total attention score is now shown in the existing monitoring ring. It is a heuristic visual-attention estimate, not cognitive attention. Valid samples use eyes 40%, gaze 35%, head alignment 25%; sustained eye closure scores zero, brief blinks (up to 350ms) retain the prior estimate. The total is a time-weighted average requiring one second of valid observations. Uncalibrated/unknown readings and gaps over 750ms are excluded. Restarting detection or recalibrating resets the average. No persistence or extra controls were added. The original Phase 2 record below predates this scoring update.

# Phase 2 — real-time webcam and computer vision

## Status and scope

Phase 2 is implemented in the existing project. The original theme, navigation, landing, dashboard, history, reports and settings pages remain. The monitoring page now uses a dedicated detection-only pipeline. It does not call attention classification, audio alerts, session persistence, analytics writes or CSV exports. Existing legacy APIs and records remain available for compatibility; they were not expanded for this phase.

Full acceptance remains conditional on physical-camera validation and the requested browser viewport checks. See the verification section below; automated tests do not establish accuracy across people or camera hardware.

## Audit and implementation plan

The original project already used React 19/Vite 7, Tailwind 4, Socket.IO client, Flask-SocketIO, SQLite and MediaPipe Tasks. The monitoring component was embedded in App.jsx and the camera hook coupled capture to session/scoring APIs. The detector combined geometry and model runtime. Existing tests used pytest and Vitest/jsdom.

Changes separate raw detection from scoring, extract reusable geometry and temporal tracking, retain existing styling, and add the explicit monitoring lifecycle protocol. No new runtime dependencies were needed.

## Files

Created:
- frontend/src/Monitor.jsx — existing layout with neutral detection status, per-eye/gaze/head metrics and calibration controls.
- frontend/src/useMonitoring.test.jsx — camera lifecycle, resource cleanup, transport and backpressure tests.
- backend/app/monitoring.py — Phase 2 Socket.IO handlers and per-connection state.
- backend/app/vision/geometry.py — EAR, iris geometry, solvePnP and direction helpers.
- backend/app/vision/tracking.py — temporal smoothing, blink state machine, calibration.
- backend/tests/test_phase2.py — geometry, tracking and protocol regression tests.
- backend/tests/smoke_portrait.py — optional public-image real-model smoke test; downloads into memory only.
- PHASE2.md — this document.

Modified:
- frontend/src/App.jsx — imports the extracted monitoring page.
- frontend/src/useMonitoring.js — camera permission/start/stop/switch, result handling, overlays, adaptive capture and cleanup.
- frontend/src/styles.css — additive styles for calibration and detection controls.
- frontend/src/App.test.jsx — neutral Phase 2 expectations and a jsdom canvas stub.
- backend/app/__init__.py — registers Phase 2 events and disconnect cleanup.
- backend/app/vision/face_detector.py — Face Landmarker observation adapter with safe multi-face handling; legacy detect adapter retained.
- README.md, docs/API.md, docs/TESTING.md — current usage and verification links.

## Versions and model

Verified installed versions: MediaPipe 0.10.35, OpenCV 4.14.0, NumPy 2.5.5; Python 3.13 in the existing virtual environment. requirements.txt continues to specify compatible ranges. This implementation uses Tasks FaceLandmarker in VIDEO mode, not legacy mp.solutions.

Model: official `face_landmarker/face_landmarker/float16/1/face_landmarker.task`, downloaded using backend/download_model.py. Maximum reported face count is 2 (meaning two or more may be present); single-user metrics are disabled when multiple faces are found. Detection/presence/tracking thresholds are 0.65. The API returns confidence=null because a calibrated per-frame probability is not exposed. Raw model landmarks are not a probability score.

References: [MediaPipe Face Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/face_landmarker/python), [OpenCV solvePnP](https://docs.opencv.org/4.x/d5/d1f/calib3d_solvePnP.html), [MediaPipe public portrait test](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/tasks/python/test/vision/face_landmarker_test.py).

## Processing flow and privacy

Explicit Enable Camera → getUserMedia video only → local video preview → resize longest edge to at most 640px → asynchronous JPEG encoding → one monitoring:frame request → Python in-memory decode → MediaPipe → pixel-correct geometry → per-connection temporal tracker → monitoring:result → React cards and canvas.

Frames are sent to the configured Python backend, not to a third-party inference service. Default backend is loopback 127.0.0.1:5000 via Vite's proxy. Remote VITE_API_URL means frames leave this device; the monitoring notice names that endpoint. No Phase 2 images, landmarks, calibration templates or metrics are written to the database or disk. The optional smoke check downloads Google's public portrait into RAM; it never accesses a webcam.

The client captures only after the previous frame acknowledgement. Capture scheduling adapts to observed turnaround and configured FPS, with no fixed-FPS guarantee. Frames use increasing IDs and capture timestamps; the server rejects old/out-of-order frames and limits submissions to 15 per second. A timeout stops the flow and requires retry instead of queuing more frames. Late callbacks from previous socket connections are ignored.

Stopping/switching the camera and unmounting release tracks, listeners, timers and socket/model resources. Reconnect initializes a new detector and tracker. Calibration and blink counts reset on a new detection connection.

## Geometry and coordinate conventions

EAR uses six landmarks per eye in actual pixel coordinates. Subject-left eye indices: 362,385,387,263,373,380. Subject-right: 33,160,158,133,153,144. Width degeneracy, nonfinite coordinates, missing landmarks and implausible geometry return unknown signals. A time-based exponential smoother and separate open/closed hysteresis are applied per eye. An asymmetric wink yields overall UNKNOWN and does not become a two-eye blink.

Blinks require an observed OPEN → CLOSED → OPEN cycle lasting 60–800ms. Prolonged closure is not repeatedly counted. Gaps over 750ms and unknown observations disarm the cycle. Blink rate is the actual count in the last 60 seconds, not extrapolated early-session BPM. Last blink timestamp is Unix milliseconds; durations use a monotonic clock.

Iris position is projected into each eye's local axes to reduce roll distortion. Gaze stays UNKNOWN before calibration, on closure, inconsistent iris geometry, missing pose or a large head turn. Vertical estimates are conservative but remain approximate.

Head pose uses OpenCV solvePnP with a consistent 6-point generic 3D model and a width-based approximate camera intrinsic matrix. Camera axes: +x to unmirrored image-right, +y down, +z away from camera. Neutral facial forward direction is -z. Rotations are Rz(roll) Ry(yaw) Rx(pitch). Positive yaw turns the forward direction toward image-left; positive pitch toward image-down; positive roll tilts clockwise. Reprojection errors and implausible rotations are rejected; no modulo wrapping hides invalid angles. Direction labels remain UNKNOWN until neutral calibration; raw angles are available beforehand. After calibration angles are relative to baseline. Mirror mode flips preview direction labels only; it never alters raw angle signs or subject-left/right eye names.

The video container uses the source aspect ratio; the overlay canvas uses source dimensions. Both receive the same mirror transform and object-fit behavior. Face bounding box, eye, nose and sparse face landmarks share normalized coordinates.

## Calibration

1. Enable Camera and wait for one clearly visible face.
2. Look straight at the screen, eyes naturally open, in even lighting.
3. Select Calibrate Camera and hold still for at least three seconds.
4. Success needs at least 20 stable samples; normal 10–15 FPS is recommended.
5. Recalibrate after moving the camera, changing posture or restarting detection.

Calibration collects stable per-eye EAR, gaze and pose baselines. It does not depend on the default eye-open classification, which could reject people with naturally lower EAR. Geometry must still be plausible and eyes should be open as instructed. Missing/multiple faces interrupt calibration, unstable samples reset progress, and insufficient valid samples fail after 12 seconds. Previous successful baseline remains available if a later recalibration fails; the failure message remains explicit. At very low FPS, raise the processing rate to obtain enough samples.

## Socket protocol

Uses the existing /socket.io endpoint and exact configured CORS origins.

| Client event | Payload / behavior |
|---|---|
| monitoring:start | optional detection options; initializes a new per-client detector/tracker |
| monitoring:frame | {image: raw base64 JPEG, frame_id: integer, captured_at: Unix ms} |
| monitoring:stop | {} releases detector and clears tracking state |
| monitoring:ping | {} returns server timestamp |
| monitoring:calibrate | {} starts stable baseline collection |

Server events: monitoring:ready, monitoring:result, monitoring:error, monitoring:stopped, monitoring:pong. All requests also return acknowledgements. Error schema: {ok:false, code, message, recoverable}. Dropped frames return {ok:false, dropped:true, code}. Limit: 300KB transport packet, 260000 base64 characters, decoded dimensions 32–1280 pixels per edge, 5-second timestamp tolerance. The desktop and loopback backend use the same clock.

Result fields (real computed data, no sample scores): timestamp, frame_id, face_detected, face_count, detection_status, message, confidence (null), confidence_note, eye_state_left, eye_state_right, eye_state, ear_left, ear_right, ear_average, blink_count, blink_rate, last_blink_timestamp, eye_closure_seconds, gaze_direction, head_direction, yaw, pitch, roll, fps, processing_ms, face_bbox, landmarks, calibrated and calibration {status,progress,message}.

Unknown numeric measurements are null. Eye states: OPEN/CLOSED/UNKNOWN. Gaze: CENTER/LEFT/RIGHT/UP/DOWN/UNKNOWN. Head: FORWARD/LEFT/RIGHT/UP/DOWN/TILTED/UNKNOWN. No Focused/Distracted/Drowsy classification or attention score is emitted by this protocol.

Per-connection options: ear_threshold (.1–.4), gaze_horizontal (.08–.4), gaze_vertical (.12–.5), head_turn (10–40 degrees), head_tilt (10–40 degrees). Adjust in monitoring's detection settings, then Apply & restart detection. This resets calibration. The existing global frame rate and capture resolution settings remain supported.

## Local setup

Existing installation needs no additional runtime packages. Restart the backend after updating code; Flask debug reload is off.

Terminal 1, from D:\GenerativeAI\AttentionAI:

```powershell
.\.venv\Scripts\python.exe backend\run.py
```

Terminal 2:

```powershell
npm.cmd --prefix frontend run dev
```

Open http://127.0.0.1:5173/monitor. If the model is missing run `.\.venv\Scripts\python.exe backend\download_model.py`. If dependencies are missing install backend/requirements.txt and run npm install inside frontend. Camera requires localhost or HTTPS and explicit browser permission.

## Verification and limitations

Final automated results: 37 backend tests and 15 frontend tests passed; Vite production build passed. The actual MediaPipe public-image smoke passed for one face, calibration and two large faces. Details are recorded in docs/TESTING.md. The public portrait smoke test is distinct from physical webcam testing. No real webcam accuracy or guaranteed FPS claim is made.

Browser automation timed out twice during this phase, so 375/768/1024/1440/1920px visual checks and interactive real-camera acceptance remain pending. Prior Phase 1 layout checks do not certify the new controls. Hardware testing should cover forward/left/right/up/down, normal blink, prolonged closure, face leaving frame, switching/stopping cameras and reconnecting the backend.

A full-height two-portrait composite missed one smaller face; a larger-face cropped composite detected both. Face count reports detected faces and can miss small or distant people. Lighting, glasses, occlusion, eyelid shape, expression and approximate intrinsics can affect outputs. Low-light detection is a simple face-region luminance check, not a universal lighting assessment. The generic face model needs neutral calibration. Blink accuracy is limited at low FPS. Stable open eyes must be supplied during calibration; the app cannot guarantee the user follows that instruction.

## Phase 3 readiness

The detection contract and per-connection pipeline are ready for Phase 3 integration work. Physical-camera and responsive acceptance checks should be completed before treating Phase 2 as fully validated. Do not reconnect scoring or persistence until the next phase explicitly requests it.

Phase 3.1 live verification is recorded in the [Phase 3 acceptance report](docs/PHASE3_FINAL_ACCEPTANCE.md). The first FOCUSED observation is pending. Phase 2 hardware acceptance remains pending.
