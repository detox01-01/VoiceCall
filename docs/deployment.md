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

## 3. Deploy Signaling Server to Cloudflare Workers (Free, Zero Sleep!)

This repo includes a hibernation-safe **Cloudflare Worker + Durable Object** at `packages/cloudflare-worker` (configured with `new_sqlite_classes` so it works on Cloudflare's **$0 Free plan**).

```powershell
cd C:\Users\unnia\Downloads\VoiceCall\packages\cloudflare-worker
npx wrangler login
npx wrangler deploy
```

Wrangler will print your live URL, e.g.:
```text
https://voicecall-signaling.<your-subdomain>.workers.dev
```

Verify it works by opening:
```text
https://voicecall-signaling.<your-subdomain>.workers.dev/api/health
```

### Connect Your Deployed Vercel Website to Cloudflare
1. Go to your **Vercel Project → Settings → Environment Variables**.
2. Add or update:
   - **Key:** `VITE_SIGNALING_URL`
   - **Value:** `https://voicecall-signaling.<your-subdomain>.workers.dev`
3. Go to **Deployments → ... → Redeploy**.

---

## 4. Add Cloudflare TURN (When Testing on Mobile Data)

When your phone is on **4G/5G** and your PC is on **Wi-Fi**, add TURN secrets to the Cloudflare Worker (zero code changes needed):

```powershell
cd C:\Users\unnia\Downloads\VoiceCall\packages\cloudflare-worker
npx wrangler secret put TURN_URL
npx wrangler secret put TURN_USERNAME
npx wrangler secret put TURN_CREDENTIAL
```

Our Worker automatically reads these secrets and sends them to every connected client (website and future web games).
