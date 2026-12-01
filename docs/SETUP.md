# Setup

Use the commands in the root README. Model download: backend/download_model.py retrieves Google's versioned float16 Face Landmarker model over HTTPS. Download is one-time; runtime inference works without an internet connection.

Settings persist in SQLite. Theme, reduced motion and preferred camera ID persist in local browser storage. Calibration exists only in the live connection and is never stored as a biometric template. Recalibrate after restarting the camera. End active sessions before starting another or deleting data.

The backend reads process environment variables, not .env files automatically. Set `$env:ALLOWED_ORIGINS` and `$env:DATABASE_PATH` in PowerShell if changing defaults. Vite reads frontend/.env using its usual environment behavior.

Camera troubleshooting: use localhost/127.0.0.1 or HTTPS, allow camera permission, close other webcam apps, and check that the camera is connected. A missing model produces a clear monitoring error. Do not expose the local backend on a public network.
