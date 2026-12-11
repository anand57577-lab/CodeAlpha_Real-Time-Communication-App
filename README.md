# Meetly

Meetly is a real-time communication app with account verification, messaging, file sharing, meetings, and a collaborative whiteboard.

## Stack

- Frontend: React, TypeScript, Vite, Socket.IO client, WebRTC
- Backend: Node.js, Express, TypeScript, Socket.IO
- Database: PostgreSQL through Prisma

## Repository layout

```text
backend/    Express API, Socket.IO server, Prisma schema and migrations
frontend/   React application
```

## Requirements

- Node.js 20.19+ or 22.12+
- npm
- PostgreSQL

## Configure environment

The backend and frontend have separate environment files. If a local `.env` does not exist, copy its example:

```powershell
if (!(Test-Path .\backend\.env)) { Copy-Item .\backend\.env.example .\backend\.env }
if (!(Test-Path .\frontend\.env)) { Copy-Item .\frontend\.env.example .\frontend\.env }
```

If a `.env` already exists, merge in any missing keys from the example instead of overwriting it.

- Set `DATABASE_URL` and unique `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` values in `backend/.env`.
- Configure SMTP in `backend/.env` to deliver verification and password-reset codes. Cloudinary is optional; if it is not configured, uploaded files use `UPLOAD_DIR`, which should be persistent in production.
- Configure `STUN_URL` and, for broader network compatibility, TURN settings in `backend/.env`.
- Set `VITE_API_BASE_URL`, `VITE_SOCKET_URL`, and `VITE_ENABLE_DEMO_MODE=false` in `frontend/.env`.
- `VITE_` values are bundled into the frontend and are public. Never put secrets in `frontend/.env`.

The example files document the backend settings:

- [Backend environment example](./backend/.env.example)
- [Frontend environment example](./frontend/.env.example)

The application validates required settings at startup/build time. Production configuration requires HTTPS meeting/CORS URLs, configured SMTP, and unique non-placeholder JWT secrets of at least 32 characters.

## Run locally

Start PostgreSQL, then use two terminals.

**Backend**

```powershell
cd backend
npm ci
npm run prisma:generate
npm run prisma:migrate
npm run dev
```

**Frontend**

```powershell
cd frontend
npm ci
npm run dev
```

Open the local URL printed by Vite. The sample environment uses backend port `8001` and frontend port `5173`; change these through the environment files if needed.

## Build, migrations, and tests

Run these commands from the corresponding app directory:

| App | Command | Purpose |
| --- | --- | --- |
| Backend | `npm run build` | Compile TypeScript into `backend/dist` |
| Backend | `npm start` | Start the compiled server |
| Backend | `npm test` | Run backend tests |
| Backend | `npm run prisma:deploy` | Apply existing migrations in a deployment |
| Frontend | `npm run build` | Type-check and create the static production bundle in `frontend/dist` |
| Frontend | `npm run typecheck` | Run the TypeScript project check |

Use `npm run prisma:migrate` for local development and `npm run prisma:deploy` for applying committed migrations in a deployment.

## Deployment notes

The frontend and backend are deployed separately: the backend as a Render Web Service and the frontend as a Vercel project.

### Backend on Render

Create a **Web Service** for this repository and set its **Root Directory** to `backend`.

| Render setting | Value |
| --- | --- |
| Build Command | `npm ci --include=dev && npm run prisma:generate && npm run build` |
| Start Command | `npm run prisma:deploy && npm start` |
| Health Check Path | `/api/health` |

Add the backend settings from [backend/.env.example](./backend/.env.example) in Render's environment settings. Set `NODE_ENV=production`, use Render's provided `PORT`, and provide production values for `DATABASE_URL`, the JWT secrets, SMTP, `CORS_ORIGINS`, and `MEETING_BASE_URL`. Set `CORS_ORIGINS` to the exact Vercel production origin (no path or trailing slash), and `MEETING_BASE_URL` to that origin followed by `/meeting`.

### Frontend on Vercel

Import the same repository as a Vercel project and set **Root Directory** to `frontend`.

| Vercel setting | Value |
| --- | --- |
| Install Command | `npm ci` |
| Build Command | `npm run build` |
| Output Directory | `dist` |

Add these environment variables in the Vercel project settings for the Production environment:

```text
VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api
VITE_SOCKET_URL=https://<your-render-service>.onrender.com
VITE_ENABLE_DEMO_MODE=false
```

Replace the example Render host with your deployed backend URL. These `VITE_` values are public and embedded at build time; redeploy after changing them. For CLI deployment, run `npx vercel` from `frontend` for a preview deployment and `npx vercel --prod` for production.

The [frontend/vercel.json](./frontend/vercel.json) rewrite supports direct navigation to client-side routes. Configure a reachable PostgreSQL database and SMTP service. Use Cloudinary or persistent storage for uploads. WebRTC uses peer-to-peer connections; configure TURN for restrictive networks. The current mesh implementation is not an SFU and may not scale well to large meetings.

AUTHOR:
- S ANAND
- CSE Student
- KARE
- sanandportfolio.netlify.app
