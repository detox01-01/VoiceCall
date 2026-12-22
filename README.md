# VoiceCall — Reusable Web Voice Chat Platform

Standalone voice chat website (desktop + phone) powered by a reusable WebRTC SDK (`@voicecall/sdk`) that you can plug into future web-based games.

## Features
- **Direct 1-on-1 calling by User ID** (with online status lookup, ringing modal, accept/decline)
- **Squad / Conference voice rooms** (create or join by room code or shareable link)
- **Speaking indicators & per-player volume sliders** (ready for game proximity voice!)
- **Mute, Deafen, and Push-to-Talk** (Spacebar on PC, Hold-to-Talk button on phone)
- **Single-tunnel `ngrok` support** (Vite proxies `/api` and `/socket.io` to the signaling server)
- **Vercel + Cloudflare deployment ready** (see [docs/deployment.md](docs/deployment.md))

## Quick Start (Local)

```bash
npm install
npm run dev
```

This starts:
- Signaling server: `http://localhost:3001` (health check: `/api/health`)
- Standalone web app: `http://localhost:5173`

## Testing With Your Phone Using `ngrok`

Because browsers require **HTTPS** for microphone access on phones, run `ngrok` in a second terminal while `npm run dev` is running:

```bash
ngrok http 5173
```

Open the `https://....ngrok-free.app` URL on **both your PC and your phone**.  
Because Vite proxies `/socket.io` and `/api` automatically, **one ngrok tunnel is all you need**!

## Deployment (Vercel + Cloudflare)

See [docs/deployment.md](docs/deployment.md) for deploying the frontend to **Vercel**, running signaling on **Cloudflare Workers + Durable Objects** (or a Node host), and configuring **Cloudflare TURN** for reliable 4G/5G ↔ Wi-Fi calling.

## Reuse in Future Games

- **Full API & Limits Manual (send this to friends):** [docs/api-reference.md](docs/api-reference.md)
- **Short Game Integration Guide:** [docs/game-integration.md](docs/game-integration.md)
- **Example:** [examples/mini-game-demo/demo.ts](examples/mini-game-demo/demo.ts)

**GitHub Repository:** https://github.com/detox01-01/VoiceCall
