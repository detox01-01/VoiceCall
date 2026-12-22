# Deployment Guide — Vercel + Cloudflare (Recommended)

Because **Vercel Serverless Functions do not support persistent WebSocket connections**, the cleanest setup using your accounts is:

| Component | Host | Notes |
| :--- | :--- | :--- |
| **Standalone Website** (`packages/web`) | **Vercel** | Fast static SPA hosting with HTTPS (`vercel.json` already included) |
| **Signaling & Room Server** | **Cloudflare Workers + Durable Objects** *or* any Node host (Render/Railway/Fly.io) | Persistent WebSockets for ID calls, ringing, rooms, and WebRTC signaling |
| **TURN Relay (for 4G/5G ↔ Wi-Fi)** | **Cloudflare Calls TURN** | Free/low-cost global TURN so phone ↔ PC works reliably on mobile data |

---

## 1. Local Testing First (with `ngrok`)

1. Install and start everything locally:
   ```bash
   npm install
   npm run dev
   ```
2. In a second terminal, expose Vite over HTTPS:
   ```bash
   ngrok http 5173
   ```
3. Open the `https://xxxx.ngrok-free.app` URL on both your **PC** and **phone**.
   - Vite automatically proxies `/api` and `/socket.io` (with WebSockets) to port `3001`, so **one ngrok tunnel handles both frontend and signaling**.

---

## 2. Deploy Frontend to Vercel

This repo already includes a root `vercel.json` configured for the monorepo (so `@voicecall/protocol` and `@voicecall/sdk` resolve properly during `npm install`).

In your Vercel dashboard:
1. Import `https://github.com/detox01-01/VoiceCall`.
2. Leave **Root Directory** at the default (`.` / empty).
3. Leave Build/Install/Output settings at default (`vercel.json` sets them automatically):
   - **Install Command:** `npm install`
   - **Build Command:** `npm run build`
   - **Output Directory:** `packages/web/dist`
4. Add Environment Variable (once your signaling server is hosted):
   - `VITE_SIGNALING_URL` = `https://your-signaling-server-url`
5. Click **Deploy**.

---

## 3. Add Cloudflare TURN (When Testing on Mobile Data)

When your phone is on **4G/5G** and your PC is on **Wi-Fi**, add a TURN server in `packages/server/.env`:

```env
TURN_URL=turn:turn.cloudflare.com:3478?transport=udp,turn:turn.cloudflare.com:3478?transport=tcp
TURN_USERNAME=<generated-turn-username>
TURN_CREDENTIAL=<generated-turn-credential>
```

Our signaling server automatically reads these variables and sends them to every connected client (website and future web games) with zero code changes.
