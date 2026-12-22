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

In your Vercel dashboard (or with `vercel` CLI):
1. Import this repository.
2. Set **Root Directory** to `packages/web` (or configure monorepo build).
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Add Environment Variable:
   - `VITE_SIGNALING_URL` = `https://your-signaling-server-url`
4. Deploy! `packages/web/vercel.json` handles SPA rewrites automatically.

> Note: Since `packages/web/vite.config.ts` aliases `@voicecall/sdk` and `@voicecall/protocol` to their TypeScript sources, Vercel can build `packages/web` directly once workspace dependencies (`socket.io-client`, etc.) are installed.

---

## 3. Add Cloudflare TURN (When Testing on Mobile Data)

When your phone is on **4G/5G** and your PC is on **Wi-Fi**, add a TURN server in `packages/server/.env`:

```env
TURN_URL=turn:turn.cloudflare.com:3478?transport=udp,turn:turn.cloudflare.com:3478?transport=tcp
TURN_USERNAME=<generated-turn-username>
TURN_CREDENTIAL=<generated-turn-credential>
```

Our signaling server automatically reads these variables and sends them to every connected client (website and future web games) with zero code changes.
