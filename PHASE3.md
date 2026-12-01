# AttentionAI Phase 3 — visual-attention classification

## Scope and integration plan

Phase 3 adds a live visual-behavior classification layer to the existing monitoring path. It uses the existing MediaPipe FaceLandmarker, EAR and blink tracker, gaze and head-pose geometry and personal calibration. The Flask factory still attaches the same Socket.IO namespace. React still uses the existing monitoring hook, camera controls, overlay and dashboard routes. Phase 2 hardware acceptance remains pending and its records are preserved.

The audited integration points are:

- `backend/app/vision/face_detector.py` and `geometry.py` produce one-face validity, EAR, iris and solvePnP estimates. The detector's validated observation is consumed by `tracking.py`, which already smooths metrics, labels eyes and pose, tracks blinks and builds a neutral baseline.
- `backend/app/monitoring.py` owns the lifetime of each connection's tracker, gates frame IDs and camera timestamps, and emits `monitoring:result`. Phase 3 extends that result with classification metadata. Existing legacy events and dashboard storage flows remain separate.
- `frontend/src/useMonitoring.js` consumes the existing stream. `Monitor.jsx` displays the classification inside the current detection card. The dashboard, analytics and session pages retain their existing data sources.
- `frontend/src/Diagnostics.jsx` uses an explicit export allowlist. It adds the state, evidence quality, safe reason code, duration, version and calibration flag. No additional landmark data is exported.

## Classification and transitions

The classifier uses server monotonic seconds for dwell and output state duration. Each dwell needs at least three consecutive observations and the configured elapsed time. It counts time from the first matching observation. A change of evidence category starts a fresh dwell. Frame capture timestamp gaps also break continuity. Payload timestamps remain Unix milliseconds as in Phase 2.

| State | Required evidence and timing by default |
|---|---|
| UNKNOWN | Missing or multiple faces, invalid landmarks, active calibration, invalid baseline, uncertain/asymmetric eyes, stale samples, long gaps or insufficient evidence for another state. |
| DROWSY | Both calibrated eye states CLOSED with finite per-eye EAR over at least 1.5 seconds. Eye evidence is independent of gaze. |
| DISTRACTED | Both eyes OPEN and reliable sustained head deviation or off-center gaze over at least 2 seconds. Reliable head deviation can support classification when the iris estimate is unavailable during a turn. Valid pose is required for the gaze path. |
| FOCUSED | Both eyes OPEN, neutral calibrated gaze and forward head pose over at least 0.8 seconds. A previous FOCUSED state can ride through a short observed closure up to 0.4 seconds or a brief reliable deviation while gathering evidence. |

Missing required evidence has precedence, then bilateral closure, sustained deviation, then calibrated neutral evidence. While a distraction is resolving, the label can remain DISTRACTED for the first 0.6 seconds of reliable neutral observations. DROWSY clears when both eyes reopen and focus must accumulate again. Validity is checked before hysteresis. A mixed-eye observation reports UNKNOWN immediately. Recalibration resets dwell and classification and blocks classification while collecting. Stop, restart and reconnect discard the tracker. React clears the visible classification when no new result arrives for 1.5 seconds and resets it on stop or disconnect. The Phase 2 overlay and score remain under their existing logic.

The evidence quality labels are rules-based. SUFFICIENT means the current observations meet the configured confirmation rule. LIMITED denotes early evidence or a held label during hysteresis. INSUFFICIENT represents an invalid or unreliable result. These labels express evidence quality, not probabilities.

## Configuration

`monitoring:start` accepts the following numeric options for the current connection. Phase 2 EAR and gaze/head thresholds continue to come from the existing detection options. Classifier timing options are available through the same start payload. The live page uses server defaults unless supplied by a compatible client.

| Option | Default | Accepted range | Unit |
|---|---:|---:|---|
| focus_seconds | 0.8 | 0.4–3 | s |
| distraction_seconds | 2 | 0.5–8 | s |
| closure_seconds | 1.5 | 0.9–5 | s |
| blink_grace_seconds | 0.4 | 0–0.8 | s |
| signal_gap_seconds | 0.75 | 0.4–1 | s |
| recovery_seconds | 0.6 | 0.2–3 | s |
| ear_threshold | 0.21 | 0.1–0.4 | EAR, scaled by each eye baseline |
| gaze_horizontal / gaze_vertical | 0.18 / 0.25 | 0.08–0.4 / 0.12–0.5 | normalized iris offset |
| head_turn | 22 | 10–40 | degrees, calibrated yaw and pitch |
| head_tilt | 20 | 10–40 | degrees, calibrated roll |

The tracker supplies baseline-relative labels, so classifier logic does not re-estimate landmarks. A baseline must contain seven finite values and both neutral EARs in the calibrated range. Configuration rejects unsupported names, non-finite values and out-of-range values. Gaps over the configured threshold clear dwell. At low FPS, short closures can fall between observations and may be missed. Consecutive observed closure samples support longer closure estimates. Eyes that reopen between samples cannot be inferred. The blink tracker remains a separate Phase 2 metric.

## Socket and UI contract

`monitoring:result` retains the Phase 2 fields and event names. Added fields are `attention_state`, `attention_evidence_quality`, `attention_reason_code`, `attention_reason`, `attention_evidence`, `state_duration_ms`, `calibration_required` and `classifier_version` (phase3-v1). Evidence lists face, bilateral eyes, gaze and pose validity, duration of the current evidence run, consecutive sample count and bilateral closure duration. The existing `timestamp` and `calibration` fields remain authoritative. No new frame upload fields or facial geometry fields are required. Stale and out-of-order Socket.IO inputs are dropped before classification.

The new pill uses green, amber, red or gray with explicit state text and an accessible live description. Duration appears in seconds. The old score is now labeled ESTIMATED ATTENTION SCORE. It remains the existing time-weighted heuristic from real calibrated observations in `attention.py`; its weights and persistence behavior are unchanged. Classification and score are visual behavior estimates, not cognitive or clinical measurements.

## Changed files

- Created `backend/app/vision/attention_classifier.py`, `backend/tests/test_phase3.py`, `frontend/src/AttentionIndicator.jsx`, `frontend/src/AttentionIndicator.test.jsx` and this document.
- Modified `backend/app/vision/tracking.py`, `backend/app/monitoring.py`, `frontend/src/Monitor.jsx`, `frontend/src/Diagnostics.jsx`, `frontend/src/useMonitoring.js`, `frontend/src/useMonitoring.test.jsx` and `frontend/src/styles.css`.

## Verification

- Backend: **72/72 passed**, including 17 new cases for calibrated and invalid signals, transitions, connection lifecycle, timing configuration and fixtures at 3, 3.6, 5, 10, 15 and 30 FPS.
- Frontend: **32/32 passed**, including indicator colors and reasons, calibration/disconnect fallback, diagnostics privacy and stale-result handling.
- Production: **PASS** (`npm run build`).
- Real browser, camera off: 375, 768, 1024, 1440 and 1920 CSS-pixel widths confirmed. Document scroll width matched client width, state pill stayed within the viewport, and video and overlay canvas rendered at the same width. Physical webcam and active overlay motion remain unverified.

Backend command from root: `.\\.venv\\Scripts\\python.exe -m pytest backend/tests -q`. Frontend commands from frontend: `npm test -- --run` and `npm run build`.

## Desktop webcam acceptance (pending)

1. Restart the Flask development backend from the root using `.\\.venv\\Scripts\\python.exe backend\\run.py` and keep Vite on port 5173. Open [desktop Chrome monitoring](http://127.0.0.1:5173/monitor?diagnostics=1).
2. Enable the camera and calibrate with one face visible. Confirm UNKNOWN until calibration finishes and a neutral, open-eyed dwell produces FOCUSED. Note FPS, reason and duration.
3. Hold a clear gaze deviation or head turn for over two seconds, then return to neutral. Check DISTRACTED and recovery. A momentary look away should not trigger a sustained warning.
4. Blink normally, then close both eyes for around two seconds while seated and reopen. Check no DROWSY during the blink, DROWSY after observed sustained closure and subsequent recovery. Record actual labels and timing.
5. Leave the frame, then return. Test partial visibility and multiple faces if available. Check UNKNOWN and rebuild of evidence. Recalibrate, stop, and restart to verify resets.
6. Repeat with live preview at the observed low FPS and with mirror on/off. Use the allowlisted diagnostics export or text observations to record the results. Active overlay alignment at all five widths remains pending.

Phase 3 implementation: **COMPLETE**. Phase 2 hardware acceptance: **PENDING**. Phase 3 hardware verification: **PENDING**. Phase 4 readiness: **NOT READY** until hardware acceptance. No new scoring formula, alerting, persistence or reporting was implemented.


## Phase 3 checklist — 13/14 complete

- [x] Focused state classification implemented
- [x] Distracted state classification implemented
- [x] Drowsy state classification implemented
- [x] UNKNOWN state works correctly
- [x] Temporal smoothing and state transitions tested
- [x] Personal calibration thresholds integrated
- [x] Low-FPS fixtures passed
- [x] Real WebSocket classification updates working
- [x] React monitoring status updates working
- [x] Camera stop/recalibration resets handled
- [x] Backend and frontend regression tests passed
- [x] Production build passed
- [ ] Actual webcam classification tested
- [x] PHASE3.md final report created

Transport smoke test: a real Socket.IO WebSocket connected through Vite on 5173, started monitoring, sent a generated blank JPEG and received a frame acknowledgement and a live result with UNKNOWN, NO_FACE, face count 0 and classifier version phase3-v1. Monitoring was stopped afterward. This verifies transport and result fields. The automated fixtures cover the other states. Physical webcam classification is still pending.

Phase 3.1 live verification is recorded in the [Phase 3 acceptance report](docs/PHASE3_FINAL_ACCEPTANCE.md). The first FOCUSED attempt did not reach FOCUSED. Phase 2 hardware acceptance remains pending.


## Phase 3.3 focused detection verification

The first physical webcam attempt reported UNKNOWN and SUFFICIENT. A frontend test reproduced and confirmed a display mapping defect for that pair. The shared mapping and stale-result cleanup were corrected. The reason the physical run stayed UNKNOWN remains unconfirmed. Calibration-to-FOCUSED fixtures passed at 3, 3.6, 5, 7.7, 10, 15, and 30 FPS. Backend 80/80, frontend 33/33, and the production build passed. The controlled FOCUSED webcam retest is pending. Phase 4 is not ready. [Focused debug report](docs/PHASE3_FOCUSED_DEBUG_REPORT.md)

## Phase 3.4 focused retest preflight

Flask on 5000 and Vite on 5173 returned healthy responses with the MediaPipe model ready. The served Vite development modules include the Phase 3.3 display, diagnostics, and stale-result changes. A WebSocket frame acknowledgement and stop succeeded. The desktop FOCUSED retest is pending one sanitized JSON export and, if FOCUSED appears, the developer's duration and flicker observations. Phase 2 and Phase 3 hardware acceptance remain pending. Phase 4 is not ready.
