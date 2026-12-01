# Deployment preparation

No deployment was performed. The default is deliberately loopback-only and single-user.

Frontend: run npm ci then npm run build inside frontend. dist is a static SPA. Configure the host to rewrite non-file routes to index.html. Set VITE_API_URL to the backend origin at build time for a split deployment. Never put secrets in VITE_* variables.

Backend: use Python 3.11+, install requirements and the official model, provide an absolute DATABASE_PATH on persistent storage, and set ALLOWED_ORIGINS to exact HTTPS frontend origins. Use a production server supporting Flask-SocketIO's threading mode and WebSockets (e.g. Gunicorn with threads and simple-websocket on Linux), one worker for this implementation. Proxy WebSocket upgrade headers, cap request size, and configure transport timeouts. run.py is a local development entry point, not a public production server.

Before public or multi-user hosting: add authentication, per-user session/settings ownership, CSRF protections as appropriate, a trusted reverse proxy, rate limits by authenticated identity, and encrypted persistent storage/backups. SQLite on ephemeral disks loses history. Multiple processes need coordinated socket/session state and a suitable database/message broker. Review model licensing before redistribution.

HTTPS is required for remote camera permission and wss transport. Clearly disclose that remote inference sends frames to the server; change the local-only UI statements and obtain explicit consent. Alternatively, move inference into a browser worker using MediaPipe Web Tasks before deploying a privacy-local static app. Do not deploy the present local service unchanged on a public interface.
