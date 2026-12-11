# Meetly Frontend

A responsive React + TypeScript + Vite + Tailwind CSS frontend starter for a real-time communication platform.

## Included

- Marketing landing page
- Email/password login, registration, email verification and forgot-password screens
- Authenticated application shell with responsive sidebar/mobile navigation
- Dashboard, meetings, contacts, chat, files, whiteboard, profile and settings pages
- Meeting room UI with local camera preview, microphone/camera controls, screen-share capture and participant layout
- Reusable spinner, skeleton, progress, pulse, button, fullscreen, pull-to-refresh and infinite-scroll loaders
- Framer Motion transitions, toast feedback and consistent lemon/charcoal/lavender theme
- Socket.IO client service and WebRTC hook foundation

## Requirements

- Node.js 20.19+ or 22.12+
- npm

## Run locally

```bash
npm install
cp .env.example .env
npm run dev
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
npm install
npm run dev
```

Open the local URL printed by Vite.

## Demo mode

`VITE_ENABLE_DEMO_MODE=true` enables a local UI demo. Registration, login and navigation are simulated in the browser. This is for frontend preview only and is **not production authentication**.

For a real deployment, set `VITE_ENABLE_DEMO_MODE=false`, `VITE_API_BASE_URL`, and `VITE_SOCKET_URL` in `frontend/.env` before building. The Vite build validates these settings, and frontend `VITE_` values are public in the generated bundle. Keep secrets in the backend environment only.

## Backend integration contract

The frontend expects these suggested endpoints (adjust to your backend):

- `POST /auth/register` — `{ name, email, password }`
- `POST /auth/verify-email` — `{ email, code }`
- `POST /auth/login` — `{ email, password }`
- `POST /auth/forgot-password` — `{ email }`
- `GET /users/me`
- `GET /conversations`
- `GET /conversations/:id/messages`
- `POST /conversations/:id/messages`
- `GET /meetings`
- `POST /meetings`
- `POST /meetings/:id/join`
- `GET /files`

API base URL is read from `VITE_API_BASE_URL`. Socket URL is read from `VITE_SOCKET_URL`.

## Socket.IO event contract (suggested)

Client emits:
- `conversation:join` `{ conversationId }`
- `message:send` `{ conversationId, content, clientId }`
- `meeting:join` `{ meetingId }`
- `webrtc:offer`, `webrtc:answer`, `webrtc:ice-candidate`

Server emits:
- `message:new`
- `typing:update`
- `presence:update`
- `meeting:participant-joined`
- `meeting:participant-left`
- WebRTC signaling events

Authenticate the socket connection using a secure session/access token. Enforce conversation and meeting membership on the server.

## WebRTC note

The included `useWebRTC` hook captures local media and exposes peer connection helpers. It is a foundation, not a complete production SFU implementation. For multi-person production calls, use an SFU such as LiveKit or mediasoup, and configure STUN/TURN. Never expose TURN credentials or long-lived secrets in frontend code.

## Production checklist

- Implement server-side email verification, password reset, session refresh and authorization.
- Replace demo storage with your backend/database.
- Use HTTPS/WSS.
- Configure TURN and an SFU for larger calls.
- Validate file uploads and authorize downloads on the backend.
- Add rate limits, CSP, secure cookies/session handling and audit logs.
- Add real pagination and unread/read receipt persistence.
