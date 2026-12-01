# Latest final-fix verification

See [PHASE2.md](../PHASE2.md) for the November 21–22, 2026 evidence: 55 backend tests, 19 frontend tests, successful build, six simulated FPS rates, real-model profiling, responsive measurements and remaining hardware checks. This supersedes the older counts below. Hardware validation remains pending.

# Verification record

## Phase 2 — November 20, 2026

- Backend: **37 passed** (`.\.venv\Scripts\python.exe -m pytest backend/tests -q`). Includes 11 legacy tests and 26 Phase 2 tests for geometry, blinks, calibration, isolated Socket.IO state, invalid/stale frames, cleanup and no persistence.
- Frontend: **15 passed** (`npm --prefix frontend test -- --run`). Includes camera permission/errors, switching, track cleanup, disconnect/reconnect, late acknowledgements, frame backpressure and existing navigation.
- Production build: **passed** (`npm --prefix frontend run build`).
- Optional actual MediaPipe smoke: **passed** (`.\.venv\Scripts\python.exe backend/tests/smoke_portrait.py`). Downloads Google's public test portrait into memory; validates face, EAR, pose, repeated-image calibration to CENTER, and two large side-by-side faces producing invalid/unknown measurements. It uses controlled timestamps and a static image, not live human behavior.

The public portrait exposed a calibration gate that rejected personal open-eye EAR below the default threshold. Calibration now accepts plausible stable baseline observations independently of that threshold; a regression test covers it. The user must keep eyes open during calibration.

An initial full-height side-by-side composite detected only one of two smaller faces. A cropped, larger-face composite with a fresh detector detected both. This is a real model limitation: face_count is the number detected, not a guarantee of the number present. Real multi-person scenes, small/distant faces and scene transitions need hands-on validation.

Browser automation timed out twice in Phase 2. New controls have **not** been visually verified at 375, 768, 1024, 1440 or 1920px. No physical webcam was tested and no accuracy or sustained-FPS claim is made. Prior Phase 1 browser observations below do not certify Phase 2.

### Phase 2 hands-on acceptance still required

1. Restart backend, enable camera and grant permission; verify live image, landmarks, matching aspect ratio and mirror/overlay toggles.
2. Calibrate looking forward with eyes open; check per-eye EAR, normal blinks versus prolonged closure, approximate gaze and head turns in all directions.
3. Test face leaving/returning, two people, low light, glasses and occlusion; confirm UNKNOWN when measurements are unavailable.
4. Switch cameras, unplug camera, stop camera, navigate away and restart backend. Check tracks stop and detection can recover.
5. Inspect new controls at all five requested widths; check keyboard access and overflow.

Phase 2 intentionally has no attention classification or session persistence. The following record describes the older Phase 1 implementation only.

## Historical Phase 1 verification

Final automated verification, November 19, 2026:

- Vite production build: passed.
- Backend/API/computer-vision tests: **11 passed**.
- Frontend component/navigation/camera-error tests: **4 passed**.
- Python dependency check: no broken requirements.
- Official MediaPipe model: loaded and executed successfully on a blank 640x480 image.
- Real-model Socket.IO integration: calibration acknowledgement, Unknown result, session metrics emission, stored samples without landmarks, session details retrieval, and pause on disconnect all passed.

The integration test caught a duplicate timestamp key when reading actual inference records. This was fixed in Store.samples and the full backend suite passed afterward.

## Browser observations

The landing page, dashboard, monitoring and settings pages rendered in the local browser during the initial verification. Desktop dashboard at 1440px was visually inspected. The monitoring and settings pages were checked at a confirmed 375px viewport without horizontal overflow; the mobile navigation drawer successfully opened and navigated to Settings.

An attempted automated multi-width sweep returned asynchronous viewport measurements and is not accepted as proof of all requested breakpoints. On resumption, the browser access host was unavailable. Full visual verification at 768, 1024 and 1920px, all populated charts, and every interaction therefore remains to be completed manually. CSS includes mobile/tablet/desktop breakpoints, but implementation alone is not a substitute for those checks.

## Remaining hands-on checks

1. Grant camera access; calibrate with one face in good lighting. Confirm face overlay alignment and reasonable head/gaze estimates.
2. Blink briefly, close eyes for the configured interval, turn away, then leave the frame. Confirm Drowsy/Distracted/Unknown behavior and cooldown. Do not use this app in safety-critical activities.
3. Start, pause, resume, end; check exported CSV and report totals. Unplug the camera and stop/restart the backend; confirm pause and recovery.
4. Test different lighting, glasses, camera angles, devices, and two faces. Measure achievable inference FPS; no fixed FPS guarantee is made.
5. Inspect all routes and populated charts at 320, 375, 768, 1024, 1440 and 1920px. Test keyboard focus, dark/light themes, reduced motion, deletion cancel/confirm and audio support.

Classifier tests use synthetic measurement fixtures. The integration test uses a blank image with the real model. Neither constitutes real human webcam accuracy validation. No fabricated sessions were inserted into the user's application database.
