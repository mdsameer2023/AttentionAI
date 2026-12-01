# AttentionAI and Apper integration plan

Status: proposed for review. AttentionAI runs its camera and Python inference on the local machine. Apper is a separate companion project. The Apper connector found project `a3bf1e2c505e4f76a137e73ff62e9ff6`, labeled AttentionAI, with `isBackendAppConnected: false`. That flag describes Apper's backend connection and does not establish whether the companion source has any external API integration. The companion's camera preview and manual checklist are user-reported capabilities. No public HTTPS AttentionAI endpoint was established by this audit.

## Existing system and compatibility

- `backend/run.py` binds Flask-SocketIO to `127.0.0.1:5000`. Vite listens on strict port 5173 and proxies both `/api` and `/socket.io` over loopback, including WebSocket upgrades. `VITE_API_URL` can point the frontend at a different backend. Changing it to a hosted inference server would send submitted JPEG frames there, so keep the local configuration for this integration.
- `backend/app/__init__.py` exposes health, settings, sessions, analytics and CSV routes. Existing data is local and single-user. CORS and the HTTP origin guard restrict browser origins. They do not authenticate callers or enforce per-user ownership. The socket connect handler accepts an auth argument but does not authenticate it.
- The Phase 2 monitoring protocol in `backend/app/monitoring.py` uses Socket.IO, including `monitoring:start`, `monitoring:frame`, `monitoring:result` and calibration events. It receives JPEGs and returns landmarks for the local overlay. Leave this protocol on loopback. A raw WebSocket consumer is not a Socket.IO client.
- The current developer JSON export excludes frames, landmark coordinates and raw error text. Its gaze, pose, EAR and blink readings are still sensitive derived observations. Use a separate, narrower sharing schema for any hosted integration.

## Recommended sequence

1. **Manual report transfer.** Use Apper for checklist entries and manually enter approved outcomes and aggregate timing. Keep Chrome acceptance evidence tied to the local application. The companion preview alone cannot verify local MediaPipe output. Describe the companion preview as local to its browser session. Confirm its actual data handling in a separate review before connecting anything.
2. **Optional authenticated HTTPS sync, after approval.** Deploy a small production relay for acceptance summaries, separate from the inference backend. The local application sends an outbound HTTPS request only when the user selects Share and confirms a payload preview. Apper reads summaries belonging to the signed-in owner through the relay. This is feasible without a public listener on the laptop and without changing the computer vision engine.
3. **Optional secure realtime status, after approval.** Retain HTTPS for ingestion. If polling is insufficient, let the companion subscribe to sanitized status events from the relay using WSS. Choose a protocol deliberately. Use a matching Socket.IO client only if the relay implements Socket.IO. Validate ownership at subscribe time, enforce short-lived session credentials, limit connections and event rates, and expire subscriptions on disconnect or revocation. Authorize any reconnect anew. The relay must not accept monitoring frames or forward the local inference protocol.

### Proposed relay contract

| Interface | Purpose and authorization |
|---|---|
| `POST /v1/verification-summaries` | Publish with explicit consent and a short-lived token scoped to summary writes. Derive owner from the authenticated subject. Require schema version, validate limits and support an idempotency key. |
| `GET /v1/verification-summaries/{id}` | Fetch one summary with a read scope and an ownership check. Use a consistent not-found response for unknown or inaccessible records. |
| `DELETE /v1/verification-summaries/{id}` | Let the owner revoke a shared record and expire any associated live stream. Apply the stated retention and deletion policy to backups as appropriate. |
| Optional `/v1/status-stream` over WSS | Deliver only an authorized summary's status and coarse progress. No per-frame events. |

Allowlisted payload: schema version, checklist item IDs and verdicts, an optional sampling window length and aggregate FPS/processing/round-trip ranges, and optional calibration completion duration. Generate opaque report IDs server-side. Reject unknown fields, invalid ranges and oversized requests. Leave out raw frames, video, landmarks, face boxes, per-frame EAR/gaze/pose, device identifiers, tokens and free-form diagnostics. Default performance values to omitted when the user has not measured or approved them. Confirm minimum retention and deletion ownership before implementation.

### Access, consent and deployment gates

- Use a shared identity provider with authorization code and PKCE for browser clients, or a reviewed one-time pairing flow that issues short-lived scoped tokens. Validate issuer, audience, expiry and scopes, and check record ownership on every operation. Keep service credentials server-side. Never place them in `VITE_*`, export files or URL query strings.
- Enforce HTTPS, exact approved browser origins, request size/rate limits, and audit logs that omit bodies and secrets. Verify Apper's exact hosted origin before configuring CORS. For a direct local-browser publisher, permit only its exact approved local development origin. If an approved server-side Apper function proxies requests, authenticate that hop and still enforce end-user ownership.
- Display which fields will be shared, the destination, who can read them and retention. Sharing defaults to off and can be revoked. Camera permission authorizes capture in that browser origin. Obtain separate consent for transmitting summaries. Under this design, camera frames stay in the existing loopback inference path. No raw frames, video or landmarks are sent to Apper or the hosted relay.
- Verify cross-account denial, expired or revoked tokens, source-origin rejection, duplicate requests, schema rejection of biometric fields, offline recovery and deletion before enabling production sync. No tunnel, reverse proxy to the laptop, public Flask listener or change to existing CORS is needed.

The manual companion workflow is feasible now. Hosted sync is feasible as a separate approved implementation after identity, origin, retention and deployment decisions are settled. Phase 2 hardware acceptance still uses desktop Chrome and the local Python application.
