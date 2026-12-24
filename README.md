# Orbit

Orbit is a hyper-local, community-driven mapping and live social navigation platform built on **OpenStreetMap** and **MapLibre GL JS**. Designed first for dense local communities like the **University of Lagos (UNILAG)**, Orbit bridges the last-mile gap where mainstream maps miss local names, footpaths, shortcuts, and real-time friend location sharing at venues and events.

**Live site:** https://orbitlocalmap.vercel.app

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, MapLibre GL JS (OpenStreetMap vector tiles)
- **Backend:** Django 6, Django REST Framework, unified Bearer `AuthToken` + optional Google OAuth
- **Geospatial & Real-Time Infra:** Docker Compose with **PostGIS 16** + **Redis 7** (SQLite supported out of the box for quick local development)

## Setup Instructions

### 1. (Optional) Start PostGIS & Redis via Docker
```bash
docker compose up -d
```
To connect Django to PostGIS/PostgreSQL instead of SQLite, copy `backend/.env.example` to `backend/.env` and set `DB_ENGINE=postgis` (or `postgresql`), then `pip install -r requirements-postgres.txt`.

Set `GOOGLE_OAUTH_CLIENT_ID` in `backend/.env` to the same client ID as `VITE_GOOGLE_CLIENT_ID`. The backend uses it to reject Google tokens issued to other apps (required when `DJANGO_DEBUG=False`).

### 2. Backend (Django + ASGI WebSockets)
```bash
cd backend
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_unilag          # Adds 45 UNILAG places at their OpenStreetMap positions (unverified)
# After checking the coordinates on campus: python manage.py seed_unilag --mark-verified
# Optional: python manage.py seed_unilag --fetch-osm
python manage.py runserver            # Daphne ASGI server automatically powers REST + ws://.../ws/live/
```
The API will be available at `http://localhost:8000/api/` and WebSockets at `ws://localhost:8000/ws/live/`.

### 3. Frontend (React + Vite + MapLibre)

A production build without `VITE_API_URL` runs in guest mode: map, search, live tracking, directions and on-device saved places, with no accounts or server.

```bash
cd frontend
npm install
npm run dev
```
No Google Maps API key is required — Orbit renders OpenStreetMap tiles out of the box via MapLibre GL JS.
To enable **Google-only Sign-In** (no custom domain or email verification needed), copy `frontend/.env.example` to `frontend/.env` and set `VITE_GOOGLE_CLIENT_ID` from Google Cloud Console (with Authorized JavaScript origin `http://localhost:5173`).

The web app runs at `http://localhost:5173`.
