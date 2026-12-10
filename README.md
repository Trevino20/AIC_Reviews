# ReviewPulse AI — Multi-Tenant Google Review Management Platform

A production-ready, multi-tenant web application for generating authentic Google reviews via QR codes and NFC tags, featuring a centralized **Super Admin Portal**, isolated **Business Management Portals**, and a mobile-first **Customer AI Review Application**.

## Architecture

- **Frontend (`client/`)**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router, Recharts, QRCode.react
- **Backend (`server/`)**: Node.js, Express 5, TypeScript, Zod validation, Helmet, Express Rate Limit, Multer, QRCode, JWT + HTTP-only cookies, AES-256-GCM API key encryption
- **Database (`server/src/db/`)**:
  - **Production**: PostgreSQL (`server/src/db/migrations/001_init.sql`) — set `DATABASE_URL=postgresql://...`
  - **Local Development**: Built-in SQLite (`sqlite:./data/reviewpulse.db`) with identical normalized tables, foreign keys, and constraints for zero-config startup

## Quick Start (Local Development)

1. Install dependencies (if not already installed):
   ```bash
   npm install
   npm --prefix server install
   npm --prefix client install
   ```
2. Start both the API (`http://localhost:4000`) and Vite frontend (`http://localhost:5173`):
   ```bash
   npm run dev
   ```
3. Run automated integration & security tests:
   ```bash
   npm test
   ```
4. Build for production:
   ```bash
   npm run build
   npm start
   ```

## Demo Accounts (Seeded Automatically)

| Role | Email | Password | Portal |
| --- | --- | --- | --- |
| Super Admin | `admin@reviewpulse.ai` | `Admin@123456` | `/admin` |
| Business Admin (Taj Restaurant) | `rajesh@tajrestaurant.com` | `Business@123` | `/business` |
| Business Staff (Taj Restaurant) | `priya@tajrestaurant.com` | `Staff@123` | `/business` |
| Business Admin (Horizon Dental) | `meera@horizondental.com` | `Business@123` | `/business` |
| Customer | `ananya@example.com` | `Customer@123` | `/taj-restaurant` |

## Public Customer URLs

- `http://localhost:5173/taj-restaurant` (`https://share.google/uJwiTd91XutJcNlrJ`)
- `http://localhost:5173/horizon-dental`
- `http://localhost:5173/aura-wellness`

## Production Deployment (PostgreSQL)

Configure `server/.env` with:
- `NODE_ENV=production`
- `DATABASE_URL=postgresql://user:pass@host:5432/reviewpulse`
- `APP_BASE_URL=https://your-domain.com`
- `CORS_ORIGIN=https://your-domain.com`
- `JWT_SECRET=<strong-random-secret>`
- `API_ENCRYPTION_KEY=<strong-32-byte-secret>`
