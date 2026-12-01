# AttentionAI Phase 5

Live Monitoring saves local session summaries and coarse attention intervals. Session History, Reports, Analytics, and the historical Dashboard read from the existing SQLite database. The application is local and single user. The default Flask listener is loopback.

## Storage and migration

The existing `sessions` table gains `source` and `snapshot` columns, plus a start-date index. The existing `samples` table holds legacy samples and coalesced modern intervals and cascades when a session is removed. SQLite uses WAL, foreign keys, and transactional writes. Existing entries default to the legacy source. Back up the database using SQLite's backup command or API before the upgrade. If copying files, stop Flask first and preserve the database and any accompanying WAL file. Restart Flask after updating the code to run the repeatable migration. The configured `DATABASE_PATH` remains supported. Database files are already ignored by Git.

## Lifecycle and metrics

Starting the camera and detection explicitly asks the existing Socket.IO start event to save a session. Legacy socket clients can still request transient monitoring. An explicit stop, camera switch, or detection restart closes the previous session. Unexpected disconnect marks it interrupted. Automatic reconnect resumes live-only detection. Restarting detection explicitly starts a new saved session. A Flask restart marks unfinished modern sessions interrupted at their last saved checkpoint. Finalize is idempotent.

The Phase 3 tracker and Phase 4 score remain authoritative. Persistence joins fresh matching state observations inside the existing signal-gap limit and caps focused intervals using the tracker's focused-time increments. State changes and missing frames leave uncovered time that the history reports as unobserved. Observed UNKNOWN remains separate. The summary keeps the latest available score state, coverage, streaks, blink count and method versions. The final score is blank if the latest result does not qualify or the last frame is stale at stop.

## History, analytics, and export

`GET /api/sessions` keeps the legacy array response. With `limit` or `offset` it returns `items` and `has_more`. Session detail and ordered events use `/api/sessions/<id>` and `/api/sessions/<id>/events`. Delete routes accept completed and interrupted sessions. Delete-all requires active sessions to end and the UI asks for explicit confirmation.

Analytics uses the existing summary, history, and timeline routes and offers trends and distribution routes. Attention durations use seconds. The average excludes missing scores and weights Phase 4 scores by integration evidence. Legacy scored sessions retain observed-time weighting. The UI shows the number of scored sessions. Daily totals group sessions by their local start date. Today, 7-day, 30-day and custom filters use the browser's local calendar and send inclusive-start, exclusive-end UTC instants.

`/api/export/sessions.csv` accepts the same filters as history and exports every match. `/api/export/sessions/<id>.csv` exports one summary. The existing per-session report route exports modern coarse events or the original legacy columns. UTF-8 CSV uses explicit units and UTC ISO timestamps. Missing values are empty. Text that could execute as a spreadsheet formula is escaped, including leading whitespace followed by a formula trigger.

## Privacy and retention

Modern session rows store metrics and state events with reason codes and evidence quality. Camera images, raw video, landmarks, and private diagnostics are excluded. History retention is opt-in. With retention enabled, saving preferences or starting a saved monitoring session removes completed and interrupted records older than the selected cutoff.

## Files

Added `frontend/src/DateFilter.jsx`, `backend/tests/test_phase5.py`, `frontend/src/Phase5.test.jsx`, and this report. Updated `README.md`, `backend/app/store.py`, `backend/app/monitoring.py`, `backend/app/__init__.py`, `frontend/src/useMonitoring.js`, `frontend/src/Monitor.jsx`, `frontend/src/App.jsx`, `frontend/src/Pages.jsx`, `frontend/src/Trends.jsx`, and `frontend/src/api.js`.

## Phase 5 implementation checklist

**Completed 15/15.** This checklist uses the recorded Phase 5 regression results and Chrome checks with an isolated SQLite database and synthetic camera.

- [x] Existing session and database architecture audited
- [x] SQLite database and safe migrations implemented
- [x] Monitoring session creation and finalization verified
- [x] Session summaries and state events persisted
- [x] Session History page connected to saved data
- [x] Session Detail page includes the event timeline
- [x] Analytics charts use saved session data
- [x] Date filtering and pagination verified
- [x] CSV downloads and formula injection protection tested
- [x] Individual deletion and privacy controls verified
- [x] Responsive pages verified at five widths
- [x] Backend suite passed (104/104)
- [x] Frontend suite passed (50/50)
- [x] Production build passed
- [x] PHASE5.md created with final report

## Verification

- Backend 104/104 passed. The suite exercised additive migration, restart recovery, session isolation, idempotent finalization, retention, pagination, UTC boundaries, NULL scores, and CSV formula protection.
- Frontend 50/50 passed with two workers. A concurrent run timed out while loading the lazy monitoring route. The full rerun and Chrome route check passed.
- Production frontend build passed.
- Chrome rendered populated History, Details, Analytics, Reports, and Settings at 375, 768, 1024, 1440 and 1920 px without page-level horizontal overflow. The browser used an isolated SQLite fixture.
- Chrome with a synthetic camera created and finalized a saved session using the normal controls and a real WebSocket. Direct Flask HTTP and WebSocket smoke tests verified stored records, score availability, and CSV.
- Date grouping uses the session's start day. Automatic reconnect shows a live-only preview until the user explicitly restarts detection. The saved pre-disconnect session remains available as interrupted.


Phase 2–4 physical webcam and speaker acceptance remain pending. Synthetic observations and browser fixtures do not establish hardware behavior. Phase 6 is ready for development. Production acceptance remains pending hardware verification.
