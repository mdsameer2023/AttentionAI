# AttentionAI — Real-Time Attention & Drowsiness Monitoring

AttentionAI is a local full-stack application for monitoring visible attention signals during study sessions. It analyzes webcam frames, estimates gaze and head pose, classifies attention states, plays optional browser audio alerts, and saves session summaries for review and CSV export.

The current implementation covers **Phases 1–6**, including centralized settings and privacy controls. Physical webcam and speaker acceptance for Phases 2–4 remains pending.

## Application URLs

| Service | Local URL |
| --- | --- |
| Frontend | [127.0.0.1:5173](http://127.0.0.1:5173/) |
| Live Monitoring | [127.0.0.1:5173/monitor](http://127.0.0.1:5173/monitor) |
| Developer diagnostics | [127.0.0.1:5173/monitor?diagnostics=1](http://127.0.0.1:5173/monitor?diagnostics=1) |
| Flask API health | [127.0.0.1:5000/api/health](http://127.0.0.1:5000/api/health) |

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 19, React Router 7, JavaScript and JSX, Vite 7 |
| UI | Tailwind CSS 4, project CSS, Lucide React, Framer Motion |
| Charts | Recharts 3 |
| Browser APIs | MediaDevices, canvas, Web Audio, Speech Synthesis for legacy alert settings, localStorage |
| Backend | Python, Flask, Flask-CORS, Flask-SocketIO, simple-websocket |
| Computer vision | MediaPipe Face Landmarker, OpenCV contrib, NumPy |
| Persistence and reports | SQLite through Python `sqlite3`, Python `csv` and JSON |
| Testing | pytest, Vitest, jsdom, React Testing Library |
| Dependency management | pip and virtual environments for Python, npm and `package-lock.json` for the frontend |

Pandas is declared in the backend requirements. The current live monitoring and report export paths use NumPy, SQLite, and the Python standard library. The manifests contain the package constraints. [Frontend dependencies](frontend/package.json) · [Backend dependencies](backend/requirements.txt)

## Architecture

```
Browser
  React routes and components
  ├─ Fetch /api/* → Flask → SQLite → History, Analytics, Settings and CSV
  └─ Socket.IO /socket.io → Flask-SocketIO monitoring handlers
       ├─ JPEG frame → OpenCV decode → MediaPipe landmarks
       ├─ Detection tracker → calibration, EAR, blink, gaze and head pose
       ├─ Classifier → FOCUSED / DISTRACTED / DROWSY / UNKNOWN
       ├─ Attention metrics → live score, coverage, streak and session timer
       ├─ monitoring:result → React overlay, metrics and optional audio
       └─ Saved session → summary and coarse intervals in SQLite
```

Vite proxies REST and Socket.IO traffic to Flask on port 5000 by default. The frontend sends a bounded JPEG frame at a time and waits for its acknowledgement before sending another. The backend checks ordering and freshness. React updates the preview and metrics from the resulting event stream. History and CSV use Flask REST endpoints.

## Main Workflows

1. **Start monitoring.** Open Live Monitoring, select **Enable Camera**, and grant permission. An explicit start creates a local saved session when detection initializes. Choose a camera, mirror the preview, or toggle the landmark overlay.
2. **Calibrate.** Keep one face visible, sit naturally with both eyes open, and select **Calibrate Camera**. Wait for calibration to finish while looking toward the screen. The monitor displays eye aspect ratio (EAR), blinks, gaze, and yaw, pitch and roll.
3. **Review the live estimate.** The classifier reports focused, distracted, drowsy, or unknown. A live score appears after at least **2 seconds of usable scoring evidence**, **60% valid coverage**, and a usable current observation. The time-weighted estimate uses eyes, gaze, and head alignment. Camera runtime, connection duration, focused time, current streak, and longest streak appear as separate metrics.
4. **Enable audio.** Select **Enable Audio Alerts** and use **Test sound**. Confirmed distraction and drowsiness can trigger local audio. Controls include global mute, volume, per-state toggles, cooldown, and optional distraction delay.
5. **Finish a session.** Select **Stop Camera** to release the camera and finalize the record. A dropped connection marks the session interrupted. Automatic reconnect resumes live preview. **Restart detection** starts a new saved session.
6. **Review and export.** Browse and paginate sessions by date, status, order, or session ID. Open a session to inspect its scores, durations, blink totals, and recorded state intervals. Analytics shows score trends, focused minutes, state distribution, and session duration. Reports exports filtered history or an individual summary as UTF-8 CSV.

## Pages and State

| Route | Purpose |
| --- | --- |
| `/` | Landing page and project overview |
| `/dashboard` | Historical summaries, recent activity, and monitoring entry point |
| `/monitor` | Webcam, calibration, live score, focus streaks, timers, and alerts |
| `/analytics` | Date-filtered totals, state distribution, and trends |
| `/sessions` | Search, filter, sort, export, and delete saved sessions |
| `/sessions/:id` | Session detail, metrics, and coarse events |
| `/reports` | Filtered history and CSV export |
| `/settings` | Detection, appearance, and history preferences |
| `/about` | Project and privacy information |

| State | Where it lives |
| --- | --- |
| Selected camera, connection, calibration, recent results and timers | React state and refs, plus the active server-side tracker |
| Live results and alert eligibility | Socket.IO events from the Python backend |
| Theme, reduced motion, overlay visibility, history saving and live audio preferences | Browser localStorage |
| Application settings, saved sessions, and event intervals | Local SQLite |
| History filters, dates, pagination and dialogs | React component state |

## Database and Privacy

SQLite initializes at `backend/data/attention.sqlite`. It uses transactions, WAL, foreign keys, and indexes for session and event lookup. Phase 5 adds session metadata through a repeatable migration. The default access model is one local user, with Flask bound to loopback and browser origins restricted to configured values.

| Table | Contents |
| --- | --- |
| `sessions` | Session ID, start/end times, status, source, and summary snapshot |
| `samples` | Coalesced state intervals for current sessions and saved samples from the legacy workflow |
| `preferences` | Application settings |

Webcam frames and facial landmarks are processed in memory. Saved Phase 5 history includes durations, score and coverage when available, streaks, blink totals, and coarse state events. Unobserved intervals remain distinct from recorded `UNKNOWN`. Date filters use the browser's local calendar with UTC inclusive start and exclusive end boundaries on the API.

**Settings** provides history export, deletion with confirmation, optional automatic retention, and a preference to disable saving new sessions. Individual completed or interrupted records can be deleted from History or Details. CSV exports leave missing scores blank and escape text that could execute as a spreadsheet formula. Developer diagnostics export selected status and timing fields. [Privacy](docs/PRIVACY.md) · [Backup, migration, and retention](PHASE5.md)

## REST API

Endpoints below are prefixed with `/api`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/health` | Backend health and model availability |
| GET, PUT | `/settings` | Read or update saved preferences |
| GET | `/sessions` | History with optional dates, status, sort, search, limit and offset |
| POST | `/sessions` | Create a session through the legacy API |
| DELETE | `/sessions` | Delete history after active sessions have ended |
| GET, DELETE | `/sessions/:id` | Read details or delete a completed or interrupted record |
| GET | `/sessions/:id/events` | Read ordered state intervals |
| POST | `/sessions/:id/:action` | Legacy pause, resume or end |
| GET | `/analytics/summary` | Historical totals, coverage, and score average |
| GET | `/analytics/history`, `/analytics/trends` | Sessions for historical charts |
| GET | `/analytics/timeline`, `/analytics/distribution` | Timeline points and durations by state |
| GET | `/export/sessions.csv` | Filtered session summary export |
| GET | `/export/sessions/:id.csv` | Individual session summary export |
| GET | `/reports/:id/csv` | Session event report or legacy sample export |

## Socket.IO Events

| Client sends | Purpose |
| --- | --- |
| `monitoring:start` | Start detection, with optional session saving |
| `monitoring:frame` | Send JPEG with frame ID and capture timestamp |
| `monitoring:calibrate`, `monitoring:calibration-cancel` | Manage personal calibration |
| `monitoring:stop` | Release detector and finalize a saved session |
| `monitoring:ping` | Check the connection |

The server returns acknowledgements and emits `monitoring:ready`, `monitoring:result`, `monitoring:error`, `monitoring:stopped`, and `monitoring:pong`. The legacy `monitoring_frame` and `calibrate` events remain available for existing clients. [API details](docs/API.md) · [Current history contract](PHASE5.md)

## Local Setup

Install Python 3.11 or later, npm, and Node.js 20.19+ or 22.12+ as required by Vite 7. Use a webcam and desktop Chrome or Edge for live monitoring. The model download requires internet access during setup. Flask creates the local SQLite database automatically.

From the project root on Windows PowerShell, with separate terminals for the two services:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\.venv\Scripts\python.exe backend\download_model.py
npm.cmd --prefix frontend ci
```

```powershell
# Terminal 1
.\.venv\Scripts\python.exe backend\run.py
```

```powershell
# Terminal 2
npm.cmd --prefix frontend run dev
```

On macOS or Linux, use `python3 -m venv .venv`, substitute `.venv/bin/python` for the Windows Python path, and run `npm` in place of `npm.cmd`. Flask starts on `127.0.0.1:5000` and Vite on `127.0.0.1:5173`. The model downloader writes `backend/models/face_landmarker.task`. [Setup details](docs/SETUP.md)

### Optional Configuration

| Variable | Where to set it | Default or behavior |
| --- | --- | --- |
| `DATABASE_PATH` | Environment of the Flask process | `backend/data/attention.sqlite` |
| `ALLOWED_ORIGINS` | Environment of the Flask process | Comma-separated origins. Defaults to `http://127.0.0.1:5173`, `http://localhost:5173`, and `http://127.0.0.1:4173`. |
| `VITE_API_URL` | Environment of Vite or `frontend/.env.local` | By default, Vite proxies requests. For direct access, set a loopback Flask origin, such as `http://127.0.0.1:5000`, without the `/api` suffix. |

## Checks and Build

```powershell
.\.venv\Scripts\python.exe -m pytest backend\tests -q
npm.cmd --prefix frontend test -- --maxWorkers=2
npm.cmd --prefix frontend run build
```

Vite writes the build to `frontend/dist`. A static host needs a fallback to `index.html` for application routes. A running Flask backend is required for API and WebSocket features. The Phase 5 browser checks covered 375, 768, 1024, 1440, and 1920 px with isolated records and a synthetic camera. [Phase 5 verification](PHASE5.md) · [Responsive screenshots](docs/verification/README.md)

## Project Structure

```
AttentionAI/
|-- backend/
|   |-- app/
|   |   |-- __init__.py           # Flask REST API and legacy socket handlers
|   |   |-- monitoring.py        # Current monitoring events and session recording
|   |   |-- store.py             # SQLite schema, migration and queries
|   |   `-- vision/
|   |       |-- face_detector.py
|   |       |-- geometry.py
|   |       |-- tracking.py
|   |       |-- attention_classifier.py
|   |       |-- attention.py
|   |       `-- attention_engine.py
|   |-- tests/
|   |-- download_model.py
|   |-- requirements.txt
|   `-- run.py
|-- frontend/
|   |-- src/
|   |   |-- App.jsx, Landing.jsx, Pages.jsx
|   |   |-- Monitor.jsx, useMonitoring.js, Diagnostics.jsx
|   |   |-- AttentionIndicator.jsx, LiveMetrics.jsx
|   |   |-- AlertControls.jsx, alertAudio.js
|   |   |-- DateFilter.jsx, Charts.jsx, Trends.jsx
|   |   `-- api.js, main.jsx, styles.css
|   |-- package.json
|   |-- package-lock.json
|   `-- vite.config.js
|-- docs/
|-- PHASE2.md through PHASE5.md
|-- LICENSE
`-- README.md
```

## Design Decisions and Limitations

- The backend measures elapsed observation time. This limits the effect of varying frame rates and keeps gaps, unavailable scores, and confirmed states visible in the data.
- The live score estimates visible behavior. Lighting, glasses, occlusion, camera placement, and frame rate can affect it. Gaze and focus estimates have no clinical or psychological validation.
- The application currently supports local single-user access. Public hosting and multi-user authentication are outside the current release.
- Phase 2–4 physical webcam checks, sustained performance measurements, and speaker audibility remain pending. Phase 5 is ready for further development based on the recorded software verification.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Connection refused on port 5000 | Start Flask and check `/api/health`. Keep the terminal running while using Vite. |
| Port 5173 is occupied | Stop the existing process on that port before restarting Vite. |
| Camera permission denied | Open the app on loopback and allow camera access in the browser's site settings. |
| `model_ready` is false | Run `backend/download_model.py` with the project Python interpreter and restart Flask. |
| Score is unavailable | Complete calibration and keep a single face visible. Open Developer diagnostics to inspect the score reason, evidence duration, and coverage. |
| History fails after an update | Restart Flask to apply the SQLite migration and verify that `DATABASE_PATH` points to a writable file. |
| Audio is silent | Enable alerts explicitly, check mute and volume, and select **Test sound**. |

## Documentation and License

- [Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Testing](docs/TESTING.md) · [Deployment notes](docs/DEPLOYMENT.md)
- [Phase 2 camera and tracking](PHASE2.md) · [Phase 3 classifier](PHASE3.md) · [Phase 4 live metrics and alerts](PHASE4.md) · [Phase 5 persistence and analytics](PHASE5.md)
- [Phase 6 settings, privacy and accessibility](PHASE6.md)
- [Phase 4.1 score diagnostics](docs/PHASE4_SCORE_DEBUG_REPORT.md)
- [MIT license](LICENSE)

