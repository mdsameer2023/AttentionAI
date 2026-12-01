# AttentionAI Phase 3.3 focused detection debug report

## Physical webcam evidence

November 30, 2026 attempt **FAIL**. The developer reported classifier state `UNKNOWN`, evidence quality `SUFFICIENT`, and no rapid flicker. The reason code and text, state duration, FPS, per-eye readings, gaze, head pose, calibration status, and frame timestamp were unavailable for that attempt. Whether all test preconditions were met is unresolved. Earlier hardware FPS snapshots of approximately 3.8 to 9.4 do not describe this run. The controlled retest is **PENDING**.

## Diagnosis

**Hardware root cause UNCONFIRMED.** The current classifier emits `UNKNOWN` with `LIMITED` or `INSUFFICIENT`. The tracking result adds all classification fields together. Flask sends one Socket.IO result with those fields, a frame ID, and a processing timestamp. React stores the whole result in one update and uses the same attention mapping for the visible indicator and exported diagnostics. Calibration and the no-result watchdog reset classification together. The backend checks frame ordering and timestamps. This investigation did not reproduce mixed-frame updates, unexpected recalibration, an outdated Chrome bundle, or a misread of the separate eye-state label during a physical webcam run.

**Frontend display defect CONFIRMED.** A React regression test reproduced `UNKNOWN` rendered with quality `SUFFICIENT` from a single inconsistent payload. The display now falls back to `INSUFFICIENT` when that combination arrives. The export uses the same fallback and records the allowlisted reported value in `attention.reported_evidence_quality` when applicable. The stale watchdog clears prior classification evidence after 1.5 seconds without a fresh result. The export retains the source frame ID and timestamp so a locally expired result can be identified by `SIGNAL_GAP`. The reason text remains visible in monitoring. The export carries the allowlisted reason code and excludes free-form message text.

## Calibration and timing

FOCUSED requires one usable face, a valid calibration baseline, both eyes reliably open, CENTER gaze, and FORWARD head pose relative to the calibrated position. The default confirmation requires at least three consecutive valid neutral observations and 800 ms of elapsed neutral evidence. Invalid observations can clear the dwell. A gap greater than 750 ms at the default setting clears accumulated evidence. The backend checks capture ordering and gaps separately from the server monotonic time used for classification. Frame processing and transport delays can create irregular intervals even when average FPS is adequate.

Calibrating and then holding reliable neutral inputs produced `UNKNOWN / INSUFFICIENT` during calibration, `UNKNOWN / LIMITED` on the first calibrated frame, and `FOCUSED / SUFFICIENT / STABLE_NEUTRAL` at 3, 3.6, 5, 7.7, 10, 15, and 30 FPS in timestamp-controlled fixtures. Low FPS alone did not prevent FOCUSED in those tests. Irregular delivery in the reported webcam run remains unverified.

## Changes and verification

- `frontend/src/AttentionIndicator.jsx` normalizes the state and quality pair for display and export.
- `frontend/src/Diagnostics.jsx` adds the frame ID, backend frame timestamp in Unix milliseconds, per-eye states, and allowlisted evidence flags and dwell counters. No images, landmarks, device identifiers or raw errors are exported.
- `frontend/src/useMonitoring.js` removes prior classification evidence when the freshness timer expires.
- `backend/tests/test_phase3.py` tests real tracker calibration with synthetic observations and the subsequent dwell at seven sample rates. Existing tests cover invalid gaze and pose, timestamp ordering, and connection reset.
- `frontend/src/AttentionIndicator.test.jsx` tests the conflicting pair, diagnostic consistency and privacy, and recalibration. `frontend/src/useMonitoring.test.jsx` verifies that stale classification evidence is cleared together while frame metadata remains available.

Flask health on 5000 and proxied health on 5173 returned HTTP 200 with `model_ready: true`. A real WebSocket through Vite started and stopped monitoring. A generated blank JPEG received an acknowledgement and produced `UNKNOWN / INSUFFICIENT / NO_FACE` from `phase3-v1`. Vite served the updated diagnostics module. The exact bundle loaded in the developer's Chrome tab will be verified by the new fields in the retest export.

Automated regression **80/80 backend**, **33/33 frontend**, and **production build PASS**.

## Retest

Hard-refresh the desktop Chrome monitoring page. Enable the camera and complete calibration. Keep exactly one face visible, both eyes open, gaze centered, and head neutral for 5–8 seconds. Expand **Developer diagnostics**. Export one JSON snapshot while `UNKNOWN` is visible, or after `FOCUSED` stabilizes if the issue does not recur. If FOCUSED appears, note whether its duration increased and whether it flickered. [Desktop monitoring](http://127.0.0.1:5173/monitor?diagnostics=1)

Review `frame_id`, `timestamp`, `inference_fps`, `calibration.status`, `face_state`, `eyes`, `gaze`, `head`, and `attention`. Use the reason code and evidence counters to identify the blocker in that frame. If it shows `SIGNAL_GAP`, a single export can show that a gap was detected. Measuring a pattern of recurring gaps requires multiple observations.

Phase 3 physical webcam acceptance **PENDING**, with **0/10** final manual checks completed. Phase 4 **NOT READY**. Resolve FOCUSED acceptance before proceeding to DISTRACTED.

## Phase 3.4 focused retest preflight

Phase 3.4 preflight returned HTTP 200 on direct and proxied health with model_ready true. The monitor page and Vite modules served the state/quality guard, the extended export fields, and the stale-evidence cleanup. A WebSocket-only connection through Vite started monitoring, acknowledged a generated blank frame, returned UNKNOWN / INSUFFICIENT / NO_FACE from phase3-v1, and acknowledged stop. The desktop tab's loaded code and the actual diagnostic values remain to be verified with the export.

Physical webcam retest PENDING. There are no new camera, calibration, eye, gaze, head, dwell, FPS, or signal-gap observations. Hardware root cause is unconfirmed. The export timestamp identifies the backend source frame. A single export can identify a reported SIGNAL_GAP or STALE_SAMPLE, but it cannot establish capture intervals or verify ordering across frames. For a successful result, the developer must observe that state duration grew while the label stayed stable.

Phase 3.4 preflight added no application changes or tests. The latest automated run remains Phase 3.3 with backend 80/80, frontend 33/33, and production build PASS. Phase 3 physical webcam acceptance remains pending, and Phase 4 is not ready.
