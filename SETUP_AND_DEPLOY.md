# School ERP by GrowthNest — Setup & Zero-SaaS-Fee Deployment Guide

This app is **100% self-contained**: React frontend + Node.js/Express API + built-in SQLite database + local logo uploads. **Zero Supabase or external database subscriptions required** — you only pay for your own hosting server (VPS, Render, Railway, Hostinger, DigitalOcean, etc.), easily handling 5–10+ schools from day one.

*(Optional Postgres/Supabase migrations remain archived in `supabase/` if you ever choose to migrate later.)*

---

## 1. Run Locally (Works Immediately)
Requires **Node.js 22.5+** (Node 24/26 recommended; uses built-in `node:sqlite`).

```bash
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:3001`
- On first boot, the server automatically creates `data/school-erp.db` and seeds 3 plans, the Platform Owner, and **two isolated demo schools**.

---

## 2. Demo Login Credentials (Ready Immediately)

| Role | School | Email | Password |
| --- | --- | --- | --- |
| **Platform Owner** | GrowthNest | `owner@growthnest.io` | `GrowthNest123!` |
| **School Admin** | Greenfield International Academy *(Active)* | `admin@greenfield.edu` | `School123!` |
| **Teacher** | Greenfield International Academy *(Grade 5A)* | `teacher@greenfield.edu` | `School123!` |
| **Parent** | Greenfield International Academy *(Maya Patel)* | `parent@greenfield.edu` | `School123!` |
| **School Admin** | Oakridge Preparatory School *(14-day Trial)* | `admin@oakridge.edu` | `School123!` |
| **Parent** | Oakridge Preparatory School *(Liam Chen)* | `parent@oakridge.edu` | `School123!` |

---

## 3. Run Automated Multi-Tenant Isolation Tests
Proves School A cannot read/modify School B data, teacher class scoping, parent read-only mode, `student_limit`, `enabled_modules`, `read_only` (post-grace), and `suspended` enforcement:

```bash
npm run test:isolation
```

---

## 4. Deploy to Production (Single Server — Any VPS / Node Host)

### Build & Start (One Unified Server)
In production, Express serves **both** the API (`/api/*`), uploaded school logos (`/uploads/*`), and the built React frontend (`dist/`) on a single port:

```bash
npm install
npm run build
JWT_SECRET="replace-with-a-long-random-string" PORT=3000 npm start
```

### Recommended Hosting Options (Only Pay for Hosting)
1. **VPS (Hostinger KVM / DigitalOcean / Hetzner — ~\$4–\$6/mo):**
   - Install Node.js 22+ LTS and PM2 (`npm install -g pm2`).
   - Clone repo, copy `.env.example` to `.env` (set a strong `JWT_SECRET` and `PORT=3000`).
   - Run `npm install && npm run build`.
   - Start with PM2: `pm2 start server/index.mjs --name school-erp && pm2 save`.
   - Put Nginx or Caddy in front with free HTTPS (Let's Encrypt) pointing to `http://127.0.0.1:3000`.
   - Back up the `data/school-erp.db` file and `uploads/` folder daily (simple cron copy).
2. **Render / Railway (Managed Node.js hosting with a persistent disk):**
   - **Build command:** `npm install && npm run build`
   - **Start command:** `npm start`
   - Mount a persistent disk at `/app/data` and `/app/uploads` (set `DB_PATH=/app/data/school-erp.db`).
   - Set environment variable `JWT_SECRET` to a secure random string.

---

## 5. Before Selling to Real Schools
- Log in as `owner@growthnest.io`, onboard your real schools, and change or delete the demo accounts/schools (or remove `data/school-erp.db` after customizing `server/seed.mjs` with your own Platform Owner email & strong password).
- Always set a strong unique `JWT_SECRET` in your production `.env`.
