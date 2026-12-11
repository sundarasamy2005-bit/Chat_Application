# ChatSphere — Real-Time Messaging Application

ChatSphere is a full-stack, real-time messaging platform built with **React + TypeScript + Vite + Tailwind CSS**, **Python FastAPI + `python-socketio` (main backend)**, **Firebase Authentication (Email/Password + Google Sign-In)**, and **Supabase (PostgreSQL, Row Level Security, Storage)**.

> Note: Legacy root Python files (`server.py`, `client.py`) and the Node.js `backend/` are preserved.

---

## Screenshots

### Login & Google Authentication
![ChatSphere Login](docs/screenshots/login.jpg)

### Responsive Dashboard (Dark & Light Mode)
![ChatSphere Dashboard Dark and Light Mode](docs/screenshots/dashboard-themes.png)

### Real-Time Messaging, Voice Notes, Reactions & Custom Themes
![ChatSphere Real-Time Chat](docs/screenshots/chat-realtime.jpg)

---

## Architecture

- **Frontend (`frontend/`)**: React 18, TypeScript, Tailwind CSS (Emerald `#059669` / Deep Emerald `#064E3B` light & dark modes), liquid-glass auth surfaces, Firebase Auth + Google Sign-In, Contact Sync & Search, Voice Notes (`MediaRecorder`), Emoji Picker, Socket.IO Client, Axios.
- **Python Main Backend (`backend_py/`)**: FastAPI, `python-socketio` (ASGI + Redis manager), Pydantic v2, Firebase ID Token verification, Supabase Python SDK, Uvicorn on port `4000`.
- **Node.js Backend (`backend/`, preserved)**: Express, TypeScript, Zod, Helmet, Socket.IO with `@socket.io/redis-adapter`.
- **Database & Storage (`supabase/`)**: PostgreSQL schema (`profiles`, `user_contacts`, `conversations`, `conversation_members`, `messages`, `message_receipts`, `attachments`, `message_reactions`, `blocked_users`, `user_reports`, `audit_logs`), strict RLS policies, and `avatars` / `chat-attachments` Storage buckets.
- **DevOps**: Dockerfiles, `docker-compose.yml`, Postman collection (`postman/ChatSphere.postman_collection.json`), GitHub Actions CI/CD (`.github/workflows/ci-cd.yml`), and k6/Locust load tests (`load-tests/`).

---

## Windows Development Setup

### Prerequisites
- Node.js 22+ (`node -v`)
- npm 10+ (`npm -v`)
- A Supabase Cloud project (or Docker Desktop for local Supabase/Redis)

### 1. Configure Environment Variables
Copy `.env.example` to `backend/.env` and `frontend/.env`:
- In `backend/.env`: set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally `REDIS_URL`.
- In `frontend/.env`: set `VITE_API_URL=http://localhost:4000/api`, `VITE_SOCKET_URL=http://localhost:4000`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY`.

> **Security:** Never place `SUPABASE_SERVICE_ROLE_KEY` in `frontend/.env`.

### 2. Apply Supabase Schema
Run `supabase/migrations/001_initial_schema.sql` in your Supabase SQL Editor (or via `npx supabase db push`).

### 3. Install & Run
```powershell
# Terminal 1 - Python Main Backend (port 4000)
cd backend_py
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\uvicorn.exe main:app --host 0.0.0.0 --port 4000 --reload

# Terminal 2 - Frontend (port 5173)
cd frontend
npm install
npm run dev
```

### 4. Run Tests & Checks
```powershell
cd backend_py; .\.venv\Scripts\ruff.exe check .; .\.venv\Scripts\pytest.exe -v
cd backend; npm run typecheck; npm run lint; npm run test; npm run build
cd frontend; npm run typecheck; npm run lint; npm run test; npm run build
```

---

## Docker Setup
```bash
cp .env.example .env
# Fill in your Supabase credentials in .env
docker compose up --build -d
```

---

## Production Deployment (Vercel + Render/Railway + Supabase Cloud)

1. **Supabase Cloud**:
   - Run `supabase/migrations/001_initial_schema.sql`.
   - Set Auth Site URL & Redirect URLs to your Vercel domain.
2. **Backend (Render / Railway)**:
   - Root directory: `backend`
   - Build command: `npm ci && npm run build`
   - Start command: `npm start`
   - Add `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `REDIS_URL`, `CORS_ORIGINS`.
3. **Frontend (Vercel)**:
   - Root directory: `frontend`
   - Build command: `npm run build`, Output: `dist`
   - Add `VITE_API_URL`, `VITE_SOCKET_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
4. **CI/CD**:
   - Configure `RENDER_DEPLOY_HOOK_URL` and `VERCEL_DEPLOY_HOOK_URL` in GitHub Repository Secrets.
