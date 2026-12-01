# Architecture

React owns camera permission and preview. A canvas resizes frames to 640 pixels wide and JPEG encodes them. One in-flight frame is allowed per connection; Socket.IO acknowledgements prevent an unbounded queue. Configurable capture rate is 1–15 FPS, subject to device inference speed. A 5-second acknowledgement timeout releases the capture gate.

Flask-SocketIO decodes images in memory and runs MediaPipe Tasks FaceLandmarker in VIDEO mode with two-face detection. Zero or multiple faces are Unknown. Thresholds for detection/presence/tracking are 0.65; no invented confidence percentage is shown. Landmarks are returned for transient overlays but are stripped before SQLite writes.

The vision module computes EAR using six points for each eye, normalized iris position for gaze, and solvePnP with six 2D/3D points for estimated yaw/pitch/roll. A three-sample EAR moving average and open/closed hysteresis reduce jitter. A completed 60–800ms closure counts as one blink; prolonged closures are not repeatedly counted. Gaze/head deviations must persist for the configurable distraction interval. Sustained closure triggers Drowsy. Drowsy takes precedence over distraction. Unknown clears temporal state and has no score.

Personal calibration averages 30 valid observations while the user looks straight ahead with eyes open. It adjusts open-eye and gaze/head baselines for that connection. Calibration is a heuristic, not an accuracy guarantee.

Score components: gaze alignment 30%, head alignment 25%, eye openness 25%, sustained behavior 20% by default. Weights are configurable and normalized. A three-second rolling mean smooths the score. Session averages use observation-duration weights; Unknown intervals are excluded and separately reported as coverage. Network gaps over one second are recorded as Unknown, not continued focus. Pauses are excluded. The database keeps UTC Unix timestamps and seconds; UI dates use browser locale/timezone.

SQLite stores sessions, samples and preferences, with foreign-key cascade deletion. The loopback service is single-user and uses a single process. A restart pauses unfinished sessions. No external inference service, image storage or facial templates are used. Long sessions generate many samples; large multi-user workloads require aggregation/pagination and a different deployment architecture.
