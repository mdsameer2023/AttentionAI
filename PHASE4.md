# AttentionAI Phase 4

Phase 4 adds transient live attention metrics and opt-in local audio alerts to **Live Monitoring**. It reuses the existing Flask tracker, phase3-v1 classifier, Socket.IO connection, camera preview, calibration, landmark overlay, and React cards. The historical Dashboard continues to display its saved-session metrics. The live monitoring route remains in memory and writes no sessions.

## Start and use

From the project root, start Flask on port 5000 with `.\.venv\Scripts\python.exe backend\run.py`. In another terminal, run `cd frontend` and `npm run dev` for Vite on port 5173. If Flask was running before the source changes, restart that process to load the new WebSocket fields.

Open Live Monitoring. Enable the camera and complete personal calibration. Wait while the status and coverage accumulate. Click **Enable Audio Alerts** to allow sound for this visit. Use **Test sound** to check playback and **Mute** to silence live and test audio. **Alert settings** contains volume, per-condition toggles, cooldown, an optional distraction delay, and a defaults control. The Settings page links to these controls. [Live Monitoring](http://127.0.0.1:5173/monitor)

## Estimated attention score

The estimate describes observable visual behavior. The existing observation formula assigns 40 points for open eyes, 35 for calibrated CENTER gaze, and up to 25 for head alignment. Head alignment is `25 × clamp((1 − max(|yaw| / 30, |pitch| / 25, |roll| / 30)) / 0.7, 0, 1)` with angles in calibrated degrees. A short bilateral closure of up to 350 ms carries the previous valid observation value in the legacy formula. Sustained closure contributes zero once the classifier confirms DROWSY. Some reliable head turns confirm DISTRACTED while gaze is unavailable. Those turns can trigger alerts and end streaks while the live score reports insufficient data.

The backend derives both live and legacy outputs from the same per-observation formula. It maintains separate aggregates so the legacy `attention_score` field keeps its earlier interpretation. The live backend accepts values backed by confirmed classification or the classifier's short FOCUSED grace. It integrates the average of two consecutive usable endpoint scores over their monotonic time difference. Intervals crossing UNKNOWN, invalid data, stale observations, or gaps beyond the configured signal timeout are excluded. Coverage is the integrated evidence time divided by elapsed time since the first calibrated observation in the current scoring window, including missing time after that point. The estimate is clamped to 0–100 and appears only with at least 2 seconds of integrated evidence, at least 60% valid coverage, and a usable current observation. Recalibration begins a new scoring window. The current window can need additional observations to recover after a long gap. No historic score is shown in the live gauge.

## Focus streak and timers

The streak begins at 0 when FOCUSED is confirmed. It grows between consecutive fresh FOCUSED observations, including the classifier's short blink and gaze grace. UNKNOWN, confirmed DISTRACTED or DROWSY, stale results, and gaps end the current streak. Recalibration ends the current streak and preserves longest streak and accumulated focused time during the connection. Stop, camera switch, detection restart, or reconnect creates a fresh session.

**Session Duration** starts when detection is acknowledged and advances from the browser's monotonic clock while the backend connection is active. The server also provides its monotonic elapsed time for accepted results and a start timestamp in the ready acknowledgement. **Camera Run Time** starts at video playback and can continue through backend reconnects. **Total Focused Time** and **Current Focus Streak** advance only when fresh observations support them. When the tab is hidden, frame capture and audio pause, the display invalidates current live observations, and the elapsed monitoring timer catches up on return if the connection stayed active.

## Alerts and preferences

- Only sufficient classifier results with a sustained distraction or sustained closure reason are eligible. UNKNOWN, FOCUSED, pending transitions, and stale results generate no alert.
- Distraction can wait an extra 0–10 seconds after the state is confirmed. Drowsiness can alert immediately after confirmation.
- One sound per confirmed warning episode, with one shared cooldown across warning types. Only one sound can play at a time. The default cooldown is 20 seconds and the range is 5–120 seconds.
- The default volume control is 25%. Mute and volume zero stop playback. Stop, disconnect, calibration, tab hide, and stale results stop ongoing sounds. The alert engine releases its AudioContext on unmount.
- Browser playback permission starts off for each visit. Mute, volume, enabled alert types, cooldown, and delay are validated and saved to localStorage. These preferences carry across visits. Audio is generated locally using Web Audio. There is no service or media request.
- Status confirms when the browser starts playback or reports a failure. Physical audibility still depends on the device output and system volume.

## Socket.IO and privacy

The existing `monitoring:result` event includes `estimated_attention_score`, `score_available`, `score_evidence_duration_ms`, `score_valid_coverage` (0–1), `score_last_updated_ms`, and `score_method_version` (`phase4-v1`). Streak and timing fields are `current_focus_streak_ms`, `longest_focus_streak_ms`, `focused_time_ms`, `active_state`, `streak_active`, `streak_last_updated_ms`, and `session_elapsed_ms`. `alert_eligible` signals a fresh confirmed warning. `monitoring:ready` and the start acknowledgement also include `session_started_at_ms` (Unix milliseconds).

Existing validation rejects out-of-order frame IDs, reversed capture timestamps, and timestamps outside the five-second skew envelope. A frame over 1.5 seconds old cannot update live Phase 4 metrics. React drops late and out-of-order results for the live display and hides stale score and streak data. State is isolated per monitoring client. Diagnostic exports allowlist score and timing metadata alongside existing observations. Images, landmark arrays, raw errors, device IDs, and alert preferences are excluded. Frames follow the existing transient Python inference path.

## Verification

- Backend **98/98** and frontend **47/47** passed. Production build **PASS**.
- Backend tests cover score availability, bounds and timing at 3, 3.6, 5, 7.7, 10, 15, and 30 FPS, missing calibration, UNKNOWN, gap and stale behavior, warning eligibility, streak interruption, recalibration, independent sessions and legacy WebSocket fields.
- Frontend tests cover score loading and offline states, distinct timers, stream ordering, timer cleanup, audio permission and test sound, mute, volume, cooldown, repeated-warning suppression, hidden-tab and stale cleanup, and diagnostics privacy.
- Chrome verified Live Monitoring and Settings at 375, 768, 1024, 1440, and 1920 CSS pixels with no horizontal overflow. Live Monitoring used a synthetic camera stream through an isolated local Flask instance. The score placeholder, gauge and cards, controls, camera preview and overlay container were visible. Touch opened the controls and started the camera. Mouse enabled browser audio and started a test tone. Reduced motion and camera-stop cleanup passed.
- A real WebSocket smoke test against the isolated Flask and MediaPipe instance acknowledged a generated blank frame and returned phase4-v1, NO_FACE, unavailable score, zero streak, and no eligible alert. Monitoring stop succeeded.

## Files

Created `frontend/src/LiveMetrics.jsx`, `frontend/src/AlertControls.jsx`, `frontend/src/alertAudio.js`, `frontend/src/Phase4.test.jsx`, `backend/tests/test_phase4.py`, and this document.

Modified `backend/app/vision/attention.py`, `backend/app/vision/tracking.py`, `backend/app/monitoring.py`, `frontend/src/Monitor.jsx`, `frontend/src/useMonitoring.js`, `frontend/src/Diagnostics.jsx`, `frontend/src/styles.css`, `frontend/src/App.jsx`, `frontend/src/Pages.jsx`, `frontend/src/App.test.jsx`, `frontend/src/useMonitoring.test.jsx`, and `README.md`.

## Phase 4 implementation checklist

**Completed 15/15.** Physical webcam and speaker verification remain pending.

- [x] Existing estimated score implementation audited
- [x] Estimated attention score integrated and verified against observation fixtures
- [x] Score unavailable / UNKNOWN handling implemented
- [x] Focus streak and longest streak implemented
- [x] Focused time and session timer implemented
- [x] Distraction audio alerts working in automated tests
- [x] Drowsiness audio alerts working in automated tests
- [x] Mute, volume and cooldown controls implemented
- [x] WebSocket integration completed
- [x] Dashboard UI responsive at five widths
- [x] Camera and disconnect cleanup tests passed
- [x] Backend regression tests passed (98/98)
- [x] Frontend regression tests passed (47/47)
- [x] Production build passed
- [x] PHASE4.md implementation report created

## Deferred hardware acceptance

Phase 2 still needs the controlled eye and blink sequence, prolonged closure, directional gaze and pose, no/partial/multiple-face recovery, physical camera stop and restart, live landmark alignment with mirror and viewport changes, and a sustained performance sample.

Phase 3 still needs the controlled FOCUSED retest with diagnostics, DISTRACTED and DROWSY transitions, UNKNOWN and recovery, five measured blinks, physical camera restart and recalibration, live overlay, and sustained performance measurements.

Phase 4 still needs a calibrated physical camera session with real focus and warning transitions, live score and streak validation, and audible alert verification on the developer's device. Hardware acceptance remains **PENDING**. Phase 5 is **READY for development** after this implementation and automated verification. Production acceptance requires the deferred hardware checks.

## Phase 4.1 score diagnostics

The score availability reason is now shown as guidance and exported as allowlisted diagnostics. Physical webcam root cause remains unconfirmed. Backend 99/99, frontend 48/48, and production build passed. [Score debug report](docs/PHASE4_SCORE_DEBUG_REPORT.md)
