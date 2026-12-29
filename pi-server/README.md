# Raspberry Pi 4 Local Media Vault & Caddy Deployment

This workspace turns a Raspberry Pi 4 (4GB RAM, 64-bit Raspberry Pi OS Lite) into a 100% self-contained LAN photography monograph and vault served behind Caddy at `http://photocol.local` (or `http://photopi.local`).

No SMB mount, cloud server, or external network access is required. Full-resolution JPEGs and Nikon `.NEF` RAW files are uploaded directly from the browser, streamed to `/var/lib/photo-vault/originals/`, and processed immediately into 480px and 1800px WebPs + SQLite EXIF telemetry.

---

## 1. Prepare Directories & Dependencies on the Pi

```bash
sudo apt update && sudo apt install -y python3-venv python3-pip caddy avahi-daemon
sudo mkdir -p /var/lib/photo-vault/originals /var/lib/photo-vault/thumb /var/lib/photo-vault/preview
sudo chown -R pi:pi /var/lib/photo-vault

sudo mkdir -p /opt/gallery
sudo cp -r ./pi-server /opt/gallery/pi-server
sudo cp -r ./web /opt/gallery/web
sudo chown -R pi:pi /opt/gallery
```

Ensure mDNS resolves `http://photocol.local` on your home Wi-Fi:

```bash
sudo systemctl enable --now avahi-daemon
```

---

## 2. Configure `/pi-server`

```bash
cd /opt/gallery/pi-server
python3 -m venv .venv
.venv/bin/pip install --upgrade pip
.venv/bin/pip install -r requirements.txt

cp .env.example .env
# Edit .env and set a strong UPLOAD_PIN (and adjust ALLOWED_ORIGINS if needed)
```

---

## 3. Build `/web` for Production

```bash
cd /opt/gallery/web
npm install
npm run build
```

When `NEXT_PUBLIC_MEDIA_API_URL` is unset, `/web` uses same-origin relative URLs (`/api/...`, `/media/...`) on the browser and `INTERNAL_MEDIA_API_URL=http://127.0.0.1:8000` during SSR, so everything routes cleanly through Caddy on port `80`.

---

## 4. Install Systemd Services & Caddyfile

```bash
sudo cp /opt/gallery/pi-server/deploy/photo-api.service /etc/systemd/system/
sudo cp /opt/gallery/pi-server/deploy/photo-web.service /etc/systemd/system/
sudo cp /opt/gallery/pi-server/deploy/Caddyfile /etc/caddy/Caddyfile

sudo systemctl daemon-reload
sudo systemctl enable --now photo-api.service
sudo systemctl enable --now photo-web.service
sudo systemctl reload caddy
```

Check health on the LAN:

```bash
curl -s http://photocol.local/api/health
```

---

## 5. Share Albums Over the Internet (Tailscale Funnel)

To turn **Share Link** buttons into public HTTPS links reachable outside your home Wi-Fi (with zero router port-forwarding):

```bash
# 1. Install Tailscale on the Pi and log in
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up

# 2. Expose Caddy (port 80) via Tailscale Funnel HTTPS
sudo tailscale funnel --bg 80
tailscale status
```

Take your assigned Funnel origin (for example `https://photocol.<your-tailnet>.ts.net`), add it to `/opt/gallery/pi-server/.env`, and restart the API:

```ini
PUBLIC_SHARE_BASE_URL=https://photocol.<your-tailnet>.ts.net
ALLOWED_ORIGINS=http://photocol.local,http://photopi.local,http://localhost:3000,https://photocol.<your-tailnet>.ts.net
```

```bash
sudo systemctl restart photo-api.service
```
