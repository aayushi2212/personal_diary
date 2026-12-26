# Hearthbound Diary

> *Just a diary which listens.*

**Live URL:** `https://your-app-name.onrender.com` *(replace with your deployed URL)*

---

## Why I Built This

I love journaling, but I always either forget to carry my physical diary or accidentally leave it somewhere. Still, the urge to write hits anywhere—late at night, between commutes, or in the middle of a busy day—and privacy always lingers in the back of my mind.

So I built **Hearthbound Diary**: a warm, private, mobile-and-laptop space that opens whenever you need to write—whether it's a quiet personal keepsake or a shared journal kept with people you trust.

---

## Features

- **Personal & Group Diaries**: Own multiple personal (single-owner) and collaborative group (multi-owner) diaries under one account.
- **Collaborate via Invite Key**: Creating a group diary generates a shareable key (`HB-XXXX-XXXX`). Share it so others can join as co-owners, or regenerate the key anytime.
- **Daily Headings & Page Numbers**: Every entry carries a date, editable daily heading, sequential page number (`Page 01`, `Page 02`, ...), and quick **New Page** / **Next Page** controls.
- **Interactive Index**: Searchable table of contents listing every page number, heading, date, and author—click any row to jump straight to that page.
- **Continuous Auto-Save**: Headings, dates, notes, fonts, and ink choices auto-save as you write (with instant flush on navigation).
- **Light Brown & Dark Brown Aesthetics**: Switch anytime between warm parchment/tan light mode and roasted espresso dark mode, responsive on both mobile and laptop.
- **5 Fonts & 7 Adaptive Inks**: Write in *Classic Serif* (`Lora`), *Editorial Book* (`Playfair Display`), *Handwritten* (`Caveat`), *Journal Serif* (`Merriweather`), or *Typewriter* (`JetBrains Mono`) with 7 theme-adaptive ink colors.
- **Database Deletion Logs & 24-Hour Recovery**: Every deletion is permanently logged in the `deletion_logs` table on the database side (with no separate admin UI). Only the user who deleted a page or diary can view and restore it within a 24-hour window.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite, Lucide Icons, Custom CSS (Light/Dark Brown stationery themes + Google Fonts)
- **Backend**: Node.js (`>=22`), Express 5
- **Database**: PostgreSQL (`pg`) via `DATABASE_URL` in production, or built-in SQLite (`node:sqlite`) locally with zero setup
- **Authentication**: `bcryptjs` password hashing + `jsonwebtoken` HTTP-only cookies
- **Testing**: Node built-in test runner (`node --test`)
- **Deployment**: Render (`render.yaml` Blueprint or Web Service) & Docker (`Dockerfile`)

---

## Run Locally

```bash
npm install
npm run dev
```

- **Frontend (Vite):** `http://localhost:5173`
- **Backend API:** `http://localhost:3000`

### Production Build & Tests

```bash
npm run build
npm start
npm test
```

---

## Deployment

### Render (Web Service or Blueprint)
- **Blueprint:** Connect your GitHub repo using [render.yaml](render.yaml) (auto-provisions the Node service, PostgreSQL, and `JWT_SECRET`).
- **Manual Web Service:**
  - **Build Command:** `npm install --include=dev && npm run build`
  - **Start Command:** `npm start`
  - **Env Vars:** `NODE_ENV=production`, `JWT_SECRET`, and `DATABASE_URL` (from a Render PostgreSQL instance).

### Docker / Railway / Fly.io
Build and run the included [Dockerfile](Dockerfile) with `JWT_SECRET` and `DATABASE_URL` set (or mount `/app/data` to persist SQLite).
