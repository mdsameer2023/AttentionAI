# AttentionAI Phase 6

Phase 6 consolidates the existing settings and monitoring controls, adds an option to pause history collection for future sessions, and improves local access checks, recovery messages, focus handling, and mobile forms.

## Audit and implementation

The settings page had legacy sensitivity, weights, and spoken-alert controls alongside modern monitoring controls. Phase 6 groups those preferences under a labeled legacy section and mounts the existing Web Audio controls in Settings. The live monitor and Settings share the established audio preference record. The normal gesture requirement remains in effect each time a page opens.

## Preference scope

| Scope | Preferences |
| --- | --- |
| Browser, across visits | Dark, light or system appearance, reduced motion, overlay visibility, whether to save new sessions, and live alert options including mute, volume, warning toggles, cooldown, and delay |
| Local SQLite | Existing preferred mirror, width, processing rate, default EAR threshold, legacy preferences, and opt-in history retention |
| Current page or camera connection | Selected camera, immediate mirror override, calibration baseline, connection thresholds, and audio playback permission |

Browser preference reads fall back to safe defaults when values are malformed. If storage access fails, changes remain usable in the current application process. The camera identifier stays in memory while Monitoring is open. The old stored camera selection is cleared. If the selected device disappears, the next requested start tries the default device. Switching cameras follows the existing stop/start path and clears previous detection. Settings offers appearance, camera, and audio reset controls. The camera defaults for backend preferences take effect after saving.

## Privacy and history

Settings can download the current history CSV, open individual sessions, change retention, and disable recording for future monitoring starts on that browser. Enabling the camera discloses whether the session will be saved. Delete-all asks for explicit confirmation and checks for active and paused sessions before calling the existing API. The backend also performs its transaction-backed active-session guard. Failures appear in the confirmation dialog. History and analytics fetch the stored data when their routes open.

Phase 6 uses the existing database schema. Camera frames travel to Flask during inference and are discarded. SQLite stores session summaries and coarse state events. Browser audio is created locally. Diagnostics remain a manually initiated export.

## Appearance and accessibility

Dark, light, and system modes use the existing theme tokens. An early browser script applies the saved mode and reduced-motion preference before rendering. The system preference follows OS changes when selected. Skip links, navigation labels, visible summary focus, loading announcements, larger mobile settings buttons, and confirmation focus restoration improve keyboard and screen-reader access. The confirmation blocks duplicate destructive clicks while the request is pending.

## Local security

The Flask entry point remains bound to loopback. The API checks the Host header and rejects unapproved Origin values. Cross-site browser mutations are blocked. API responses use no-store and nosniff headers. Date errors return a validation response. CSV formula protection recognizes leading whitespace and invisible control characters. The monitoring UI requires a loopback inference URL. Public deployment still requires authentication, per-user access controls, and a dedicated transport and privacy review.

## Files

Created `frontend/src/browserPreferences.js`, `frontend/src/Phase6.test.jsx`, `backend/tests/test_phase6.py`, and `PHASE6.md`. Updated `backend/app/__init__.py`, `frontend/index.html`, `frontend/src/App.jsx`, `frontend/src/Pages.jsx`, `frontend/src/Monitor.jsx`, `frontend/src/useMonitoring.js`, `frontend/src/Landing.jsx`, `frontend/src/AlertControls.jsx`, `frontend/src/alertAudio.js`, `frontend/src/styles.css`, and `README.md`.

## Verification

- Backend **106/106** passed, including existing migration, session history, analytics, CSV, classifier and Socket.IO tests. The isolated migration test preserved a legacy record.
- Frontend **53/53** passed, including settings controls, blocked browser storage, modal focus restoration, camera lifecycle, audio cooldown, and history.
- Production frontend build passed.
- Chrome rendered Home, Dashboard, Monitoring, About, History, Details, Analytics, Reports and Settings at 375, 768, 1024, 1440 and 1920 CSS pixels with no page-level horizontal overflow. The browser used isolated test records.
- Chrome confirmed light-theme persistence, skip-link focus, initial confirmation focus, Escape cancellation, and focus return to the trigger.
- The npm runtime dependency audit reported zero advisories. A Python dependency advisory audit is pending.

Phase 7 is ready for development and acceptance testing. Production readiness depends on the deferred hardware, accessibility, and public deployment checks.

Phase 2 physical camera and overlay checks, Phase 3 live classifier checks, and Phase 4 camera score and speaker audibility remain pending for Phase 7. Manual screen-reader and full contrast review also remain pending.
