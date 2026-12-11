# ChatSphere — Real-Time Messaging Application

ChatSphere is a full-stack, real-time messaging platform built with **React + TypeScript + Vite + Tailwind CSS + React Three Fiber**, **Node.js + Express + Socket.IO + Redis**, and **Supabase (PostgreSQL, Auth, Storage, Row Level Security)**.

> Note: Legacy root Python files (`server.py`, `client.py`) are preserved untouched.

---

## Architecture

- **Frontend (`frontend/`)**: React 18, TypeScript, Tailwind CSS (Emerald `#059669` / Deep Emerald `#064E3B` light & dark modes), `@react-three/fiber` 3D Emerald orb, liquid-glass auth surfaces, Emoji Picker, Socket.IO Client, Axios.
- **Python Main Backend (`backend_py/`)**: FastAPI, `python-socketio` (ASGI + Redis manager), Pydantic v2, Supabase Python SDK, Uvicorn on port `4000`.
- **Node.js Backend (`backend/`, preserved)**: Express, TypeScript, Zod, Helmet, Socket.IO with `@socket.io/redis-adapter`.
- **Database & Auth (`supabase/`)**: PostgreSQL schema with foreign keys, full-text & pagination indexes, strict RLS policies, `handle_new_auth_user` trigger, and `avatars` / `chat-attachments` Storage buckets.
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
