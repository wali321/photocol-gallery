# LIGHT & GRAIN — Personal DSLR Photography Archive

A 100% self-contained **Raspberry Pi 4 (4GB RAM)** photography monograph and archive served locally behind **Caddy** on `http://photocol.local`:

- **Edge Media & Upload API (`/pi-server`):** FastAPI + SQLite (`gallery.db`) + Pillow EXIF/WebP pipeline storing full-resolution originals (JPEG + Nikon `.NEF` RAW) and cached `480px` / `1800px` WebPs under `/var/lib/photo-vault`.
- **Editorial Frontend (`/web`):** Next.js App Router, React 19, TypeScript (strict), Tailwind CSS v4, `motion/react`, self-hosted fonts, and a PIN-protected slide-over **Upload Drawer**.

---

## Quickstart: Local Development

### 1. Start the Backend (`/pi-server`)

```bash
cd /home/antigravity/pi-server
cp .env.example .env
# Optional for local dev: set VAULT_DIR=/tmp/photo-vault
uvicorn main:app --reload --host 127.0.0.1 --port 8000
```

### 2. Start the Frontend (`/web`)

```bash
cd /home/antigravity/web
npm install
npm run dev
```

When `pi-server` is running on `127.0.0.1:8000`, create `/home/antigravity/web/.env.local` with `NEXT_PUBLIC_MEDIA_API_URL=http://127.0.0.1:8000` (or run behind Caddy for same-origin `/api/*` and `/media/*`). If no backend is running, `/web` gracefully falls back to the built-in 14-plate Nikon D3000 preview catalog.

---

## Production Deployment on Raspberry Pi 4 (`http://photocol.local`)

See [`pi-server/README.md`](./pi-server/README.md) for `/var/lib/photo-vault` setup, `deploy/Caddyfile`, `deploy/photo-api.service`, and `deploy/photo-web.service`.
