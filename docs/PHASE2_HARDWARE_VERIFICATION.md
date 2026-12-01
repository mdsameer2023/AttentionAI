# Phase 2.5 hardware verification

Apper integration preparation: see the [integration plan](APPER_INTEGRATION_PLAN.md). The companion is separate from localhost. The controlled eye-state test is pending and the acceptance checklist remains **1/14**. Phase 3 is **NOT READY**.

Phase 2.6 is tracking the remaining live checks in the [final acceptance report](PHASE2_FINAL_ACCEPTANCE.md). Desktop Chrome calibration succeeded at 100%. The controlled eye-state transition is the active test. Final regression counts will be recorded after the manual checks and any fixes.

Updated November 27, 2026.

Implementation is complete. The latest recorded automated run passed 55 backend tests, 25 frontend tests and the production build. A final regression run follows the manual checks and any confirmed fixes. Manual hardware verification is in progress. The developer supplied a desktop Chrome screenshot showing the active camera preview, one detected face, visible landmarks and 3.8 reported inference FPS. This confirms camera access, preview and landmark rendering in Chrome. A still image leaves stop/restart, motion alignment, live calibration and sustained performance unverified.

On November 26, the direct and proxied health endpoints returned HTTP 200 and reported the model ready. A real WebSocket connected through Vite on port 5173 and acknowledged `monitoring:ping`. Existing tests cover camera permission errors and cleanup. The diagnostics panel and local JSON export are already implemented. The screenshot confirms camera access and preview. Stop/restart remains open in Test A. The score card now links directly to Personal calibration when a valid face is visible and displays progress during calibration.

## Local startup

Use two PowerShell terminals from the project root.

```powershell
Set-Location 'D:\GenerativeAI\AttentionAI'
.\.venv\Scripts\python.exe backend\run.py
```

```powershell
Set-Location 'D:\GenerativeAI\AttentionAI'
npm.cmd --prefix frontend run dev
```

Flask listens on port 5000. Vite uses strict port 5173. Reuse an existing project server if its port is already occupied. Open [backend health](http://127.0.0.1:5000/api/health) and [proxied health](http://127.0.0.1:5173/api/health). Both should return HTTP 200 and `status: ok`.

In desktop Chrome, open [Live Monitoring with diagnostics](http://127.0.0.1:5173/monitor?diagnostics=1). Click **Enable Camera** and grant camera access if prompted. If blocked, use the site controls beside the address bar to allow Camera for this origin, reload, and click **Enable Camera** again. Select the laptop webcam in the Camera dropdown if needed. Confirm a moving preview and one detected face, then click **Calibrate Camera**. Expand **Developer diagnostics** near the bottom of the monitoring page. The panel requires the development server and the explicit query parameter. **Export diagnostics JSON** downloads the current allowlisted snapshot locally. Missing values are null. The export excludes images, landmarks, device identifiers, raw errors and secrets.

## Observed results

| Check | Actual | Status |
|---|---|---|
| Flask and Vite | Direct health, frontend HTML and proxied health returned HTTP 200; model reported ready | PASS |
| Real WebSocket upgrade | Socket.IO connected through port 5173 with websocket transport; ping, model start and stop acknowledged | PASS |
| Developer diagnostics | Panel was collapsed on load, expanded successfully and showed CAMERA_PERMISSION_DENIED with null camera measurements | PASS |
| Physical webcam in desktop Chrome | Developer screenshot shows Chrome with an active camera and rendered preview | PASS for camera access and preview |
| In-app webcam | Camera permission denied, preview offline | FAIL in this browser session |
| Backend suite | 55/55 including calibration and Socket.IO tests | PASS |
| Frontend suite | 25/25 including camera cleanup, diagnostics export privacy and stale timing cleanup | PASS |
| Production build | Vite completed successfully | PASS |

On the November 24 restart, direct and proxied health checks passed. One cold model start exceeded the probe's 10-second timeout, and the next connection attempt exceeded 5 seconds. A subsequent WebSocket probe passed on port 5173 with ping at 6 ms, model start at 58 ms and stop at 345 ms. These are control-event timings. Live frame timing is pending.

## Manual checks

Return to neutral between gaze and head movements. Record actual observations even if intermittent. Left/right labels follow the preview mirror setting; raw pose angles use camera coordinates. Use Chrome DevTools responsive mode for the listed CSS viewport widths. The previous [camera-off screenshot gallery](verification/README.md) covers five widths. Live screenshots are pending.

| Check | Action | Expected | Actual | Status |
|---|---|---|---|---|
| Chrome permission and preview | Allow camera on 127.0.0.1:5173 and select Enable Camera | Permission is granted and preview plays | Active Chrome preview visible in developer screenshot | PASS |
| Calibration | Hold still, eyes open, facing forward | Success within the 12-second sampling window with sufficient valid frames | Latest Chrome screenshot shows success at 100% and Recalibrate. Calibration duration not supplied | PASS |
| Eyes open | Look forward naturally | Both eye states OPEN; record left and right EAR | Both OPEN; left 0.180, right 0.240, average 0.210 | PASS for the open-eye reading |
| Eyes closed | Close both eyes briefly | Both eye states CLOSED when closure is sampled | Not observed | PENDING |
| Normal blink | Blink normally | OPEN to CLOSED to OPEN when sampled | Not observed | PENDING |
| Prolonged closure | Close both eyes for two seconds | CLOSED and rising closure duration; no repeated blinks | Not observed | PENDING |
| Single blink | Blink once and wait | Count increases by one if all transitions are sampled | Not observed | PENDING |
| Multiple blinks | Perform five separated normal blinks | Compare the change from the initial to the final count against five | Not observed | PENDING |
| Rapid blinks | Perform five quick blinks | Record misses or duplicates; low inference FPS can miss brief closures | Not observed | PENDING |
| False positives | Hold eyes open for ten seconds | No count increase | Not observed | PENDING |
| Gaze CENTER | Keep head still and hold center gaze for two seconds | Expected CENTER in preview coordinates; record UNKNOWN or wrong direction as observed | CENTER displayed | Output observed; controlled movement PENDING |
| Gaze LEFT | Keep head still and hold left gaze for two seconds | Expected LEFT in preview coordinates; record UNKNOWN or wrong direction as observed | Not observed | PENDING |
| Gaze RIGHT | Keep head still and hold right gaze for two seconds | Expected RIGHT in preview coordinates; record UNKNOWN or wrong direction as observed | Not observed | PENDING |
| Gaze UP | Keep head still and hold up gaze for two seconds | Expected UP in preview coordinates; record UNKNOWN or wrong direction as observed | Not observed | PENDING |
| Gaze DOWN | Keep head still and hold down gaze for two seconds | Expected DOWN in preview coordinates; record UNKNOWN or wrong direction as observed | Not observed | PENDING |
| Head FORWARD | Return to neutral, then hold forward | Expected FORWARD in preview coordinates; record yaw, pitch and roll | FORWARD, yaw -8.3 degrees, pitch 1.0 degree, roll 1.8 degrees | Output observed; controlled movement PENDING |
| Head LEFT | Return to neutral, then hold left | Expected LEFT in preview coordinates; record yaw, pitch and roll | Not observed | PENDING |
| Head RIGHT | Return to neutral, then hold right | Expected RIGHT in preview coordinates; record yaw, pitch and roll | Not observed | PENDING |
| Head UP | Return to neutral, then hold up | Expected UP in preview coordinates; record yaw, pitch and roll | Not observed | PENDING |
| Head DOWN | Return to neutral, then hold down | Expected DOWN in preview coordinates; record yaw, pitch and roll | Not observed | PENDING |
| Head TILTED | Return to neutral, then hold tilted | Expected TILTED in preview coordinates; record yaw, pitch and roll | Not observed | PENDING |
| One face | Face camera in even light | One detected face and usable landmarks | Face Detected and landmarks visible in developer screenshot | PASS |
| No face | Leave frame | No detected face and unknown metrics | Not observed | PENDING |
| Multiple faces | Bring a consenting second person into frame | Multiple faces when both are detected; suppress single-face metrics | Not observed | PENDING |
| Partial face | Move part of face out of frame | Unusable eye geometry yields UNKNOWN; record when sufficient landmarks remain | Not observed | PENDING |
| Overlay Desktop 1440px | With a live preview, move slowly past center; for aspect ratio use a second actual camera mode/device | Dots follow eyes and nose without systematic shift; document movement lag and source dimensions | Not observed | PENDING |
| Overlay Tablet 768px | With a live preview, move slowly past center; for aspect ratio use a second actual camera mode/device | Dots follow eyes and nose without systematic shift; document movement lag and source dimensions | Not observed | PENDING |
| Overlay Mobile 375px | With a live preview, move slowly past center; for aspect ratio use a second actual camera mode/device | Dots follow eyes and nose without systematic shift; document movement lag and source dimensions | Not observed | PENDING |
| Overlay 1024px emulated | Resize the desktop Chrome viewport while monitoring and move slowly | Preview and canvas align without clipping or offset | Not observed | PENDING |
| Overlay 1920px emulated | Resize the desktop Chrome viewport while monitoring and move slowly | Preview and canvas align without clipping or offset | Not observed | PENDING |
| Overlay Mirror on | With a live preview, move slowly past center; for aspect ratio use a second actual camera mode/device | Dots follow eyes and nose without systematic shift; document movement lag and source dimensions | Not observed | PENDING |
| Overlay Mirror off | With a live preview, move slowly past center; for aspect ratio use a second actual camera mode/device | Dots follow eyes and nose without systematic shift; document movement lag and source dimensions | Not observed | PENDING |
| Overlay Resize while active | With a live preview, move slowly past center; for aspect ratio use a second actual camera mode/device | Dots follow eyes and nose without systematic shift; document movement lag and source dimensions | Not observed | PENDING |
| Overlay Different source aspect ratio | With a live preview, move slowly past center; for aspect ratio use a second actual camera mode/device | Dots follow eyes and nose without systematic shift; document movement lag and source dimensions | Not observed | PENDING |
| Stop camera | Click Stop Camera | Preview and overlay clear and camera activity stops | Not observed | PENDING |
| Restart camera | Click Enable Camera again | Moving preview, face detection and landmarks resume | Not observed | PENDING |

## November 27 desktop Chrome evidence

User-supplied screenshots show the active preview, face box and landmarks aligned in one frame, a calibration attempt collecting samples, and live metrics. The blink UI displayed 6 total and 3 in the last 60 seconds. Those counters have different windows. Count accuracy and prolonged closure behavior require a controlled run. The visible Stop Camera control does not verify that the track was released or restarted. Overlay alignment across motion, mirror modes and viewports remains pending. No application defect was demonstrated by these screenshots. Calibration progress at 5% is consistent with early collection. The terminal state and any error message are needed to diagnose calibration failure.

## Live measurements

With the camera active for 30 seconds after calibration, collect at least five spaced diagnostics snapshots. Report median and range where possible. Observe the preview while turning slowly and record visible freezes or judder. Open Windows Task Manager during the same interval to sample Python and Chrome CPU usage. Report desktop browser version, camera source dimensions or aspect ratio, lighting, mirror setting and viewport.

| Metric | Source | Actual | Status |
|---|---|---|---|
| Inference FPS | `inference_fps` | Live UI snapshots of 3.8, 9.1 and 9.4 inference FPS across runs; calibration card showed 6.6 FPS in its sampling window | PENDING for sustained measurement |
| Frame processing | `processing_ms` in milliseconds | Live readings of 85.5 and 73.6 ms, displayed as Inference Time | PENDING for sustained measurement |
| WebSocket frame round trip | `frame_timings_ms.roundtrip` in milliseconds, includes backend work | Unmeasured | PENDING |
| Preview smoothness | Visible motion and freezes over 30 seconds | Unmeasured | PENDING |
| Dropped frames | Optional external measurement. Diagnostics does not count dropped frames | Unmeasured | PENDING |
| CPU usage | Task Manager Python and Chrome samples | Unmeasured | PENDING |
| Calibration duration | `calibration.duration_ms` from start acknowledgement to terminal result | Unmeasured | PENDING |

Phase 3 is **NOT READY** under the hardware acceptance criteria. Remaining evidence is camera stop/restart, calibration duration, controlled eye transitions, performed versus detected blink counts, gaze and head direction observations, live overlay alignment, timing samples, preview smoothness and camera shutdown. Share the observations and sanitized timing snapshots. A face image or video is unnecessary.

Phase 3.1 live verification is recorded in the [Phase 3 acceptance report](PHASE3_FINAL_ACCEPTANCE.md). The first FOCUSED observation is pending. Phase 2 hardware acceptance remains pending.
