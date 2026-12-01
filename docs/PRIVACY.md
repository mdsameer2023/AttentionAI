# Privacy

The default app sends resized frames from the browser to 127.0.0.1:5000 on the same computer. Raw frames and landmark arrays are never stored in SQLite, files, analytics services or logs. Camera permission is explicit and camera tracks stop on Stop Camera or page unmount. Audio uses the browser's speech synthesis capability; availability and voice implementation vary by browser/OS.

Stored data: session timestamps/status; state, score, eye/head metrics, blink counts, alert flags and durations; settings. Calibration is in memory only. Ended sessions can be individually or collectively deleted with a confirmation dialog. Saving retention preferences removes ended sessions older than the chosen number of days.

SQLite files and exported reports are not encrypted by this app. Protect them with your operating system account and disk security. Exported files remain until you delete them yourself. This is for personal self-reflection; do not use scores to grade, diagnose, proctor, or make decisions about another person.

A remotely hosted backend would receive frames outside the user's device. The current interface and network binding assume local processing. A remote release must change those statements, obtain informed consent before camera start, add authentication/ownership checks, and apply the deployment requirements.
