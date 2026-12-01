# Current monitoring protocol

Phase 2 Live Monitoring uses the detection-only `monitoring:*` events documented in [PHASE2.md](../PHASE2.md). The endpoints and underscore event names below are retained legacy compatibility interfaces, not the active Phase 2 capture path.

# API

JSON responses; errors `{ "error": "message" }`. Missing session = 404, invalid values/transitions = 400. CORS/mutating origin checks use an explicit configured list. This local-only API has no user authentication.

| Method | Path | Purpose |
|---|---|---|
| GET | /api/health | status, inference mode, model_ready |
| POST | /api/sessions | create a running session; only one unfinished session |
| GET | /api/sessions | newest-first summaries; optional ISO start/end |
| GET | /api/sessions/:id | summary plus samples; ?metrics=1 omits samples |
| POST | /api/sessions/:id/pause | running → paused |
| POST | /api/sessions/:id/resume | paused → running |
| POST | /api/sessions/:id/end | running/paused → ended |
| DELETE | /api/sessions/:id | delete an ended session |
| DELETE | /api/sessions | delete all when no unfinished session exists |
| GET | /api/analytics/summary | duration-weighted totals for ISO start/end |
| GET | /api/analytics/timeline | timestamped observations for date range |
| GET | /api/analytics/history | session summaries for date range |
| GET | /api/reports/:id/csv | actual measurements, UTC timestamps, seconds, degrees |
| GET/PUT | /api/settings | validated settings object or partial update |

Settings keys and ranges: ear_threshold .1–.4; drowsy_seconds .5–5; distraction_seconds .5–15; sensitivity .5–2; cooldown 5–120 seconds; volume 0–1; audio boolean; fps 1–15; mirror boolean; resolution 320–1280 pixels; retention_days 1–365; weights four numbers 0–1 with positive sum.

## Socket.IO

Connect to /socket.io using WebSocket. Up to four local connections; 300,000-byte transport message limit, maximum 260,000 base64 characters, decoded dimensions at most 1280×1280, at most 15 submissions/second. The browser limits itself to one outstanding frame. Invalid images emit monitoring_error and an error acknowledgement. Over-rate or stale-state frames return `{dropped:true}`.

Client → server:

- `monitoring_frame`: `{image: string, session_id: string|null}`. image is raw base64 JPEG without a data-URL prefix. Null session is preview-only, not persisted. Ack `{ok:true}`, `{dropped:true}` or `{error:string}`.
- `calibrate`: `{}`. Starts 30-frame calibration. Ack `{ok:true}`.

Server → client:

- `detection_result`: `{state:'Focused'|'Distracted'|'Drowsy'|'Unknown', score:number|null, reason:string, t:number, landmarks:number[][], processing_ms:number, confidence:string, blink_count:number, blink_rate:number, closure:number, streak:number, alert:boolean, calibrated:boolean, calibration_progress:number}`; valid detections additionally include ear, gaze, yaw, pitch, roll. Landmarks are normalized x/y pairs and only used transiently.
- `attention_state`: `{state:string}`.
- `session_metrics`: persisted summary, at most once per second.
- `monitoring_error`: `{error:string}`.

Disconnect closes the model and pauses that connection's active session. CSV headers document units. Empty scores represent unknown observations; they are not zero scores. Alert totals count threshold/cooldown events, whether or not audio is enabled.
