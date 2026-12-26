# Hearthbound Diary

A responsive personal & collaborative diary web application built for both **mobile** and **laptop**, featuring warm **Light Brown** and **Dark Brown** paper aesthetics.

## Features

- **Personal & Group Diaries**: Each user can create multiple personal (single-owner) and collaborative group (multi-owner) diaries.
- **Collaborate via Invite Key**: Creating a group diary generates a unique shareable key (`HB-XXXX-XXXX`). Any user can join via key to become a co-owner.
- **Daily Headings & Page Numbers**: Sequential page numbering (`Page 01`, `Page 02`, ...) with editable dates and daily headings.
- **Interactive Index**: Searchable table of contents showing every page number, heading, date, and author — clicking any entry navigates straight to that page.
- **Auto-Save**: Changes to headings, dates, content, fonts, and ink colors auto-save continuously.
- **5 Fonts & Custom Inks**: Choose from Classic Serif, Editorial Book, Handwritten, Journal Serif, and Typewriter fonts with 7 adaptive ink colors.
- **Database-Side Deletion Logs & 24-Hour Personal Recovery**: Deleted pages and diaries are permanently logged in the `deletion_logs` database table (with no separate admin UI). Only the user who deleted an item can view and restore it within a 24-hour recovery window.

## Local Development

```bash
npm install
npm run dev
```

- Frontend (Vite): `http://localhost:5173`
- Backend API: `http://localhost:3000`

## Production Build & Run

```bash
npm run build
npm start
```

## Deployment

### Option 1: Render (included `render.yaml`)
1. Push this repository to GitHub.
2. On Render, select **New -> Blueprint** and connect the repository.
3. Render automatically provisions the web service and PostgreSQL (`DATABASE_URL`).

### Option 2: Railway / Fly.io / Docker
- Build and run using the included `Dockerfile`.
- Set `JWT_SECRET` to a long random string, and set `DATABASE_URL` to your PostgreSQL connection string (or mount a persistent volume at `/app/data` to use built-in SQLite).
