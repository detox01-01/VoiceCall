# VoiceCall — Live Web Voice Chat Website & Reusable Game API

A reusable **WebRTC voice chat system** for **1-on-1 calling by User ID** and **squad/conference rooms**, usable on **desktop and mobile phone browsers** over the internet.

**Works 24/7 with zero laptop required** — frontend hosted on **Vercel** + instant zero-sleep signaling hosted on **Cloudflare Workers + Durable Objects** (native WebSockets, no Socket.IO overhead).

---

## Live URLs

| Service | Live URL |
| :--- | :--- |
| **Standalone Voice Call Website (GUI)** | https://voicecall-xi.vercel.app |
| **Headless Voice API (Zero UI, ~19 KB)** | `https://voicecall-xi.vercel.app/voicecall-sdk.js` |
| **Optional Floating Widget (Ready-Made GUI, ~38 KB)** | `https://voicecall-xi.vercel.app/voicecall-embed.js` |
| **Live Mini-Game Widget Demo** | https://voicecall-xi.vercel.app/embed-demo.html |
| **24/7 Signaling Server (Cloudflare Worker)** | `https://voicecall-signaling.detox01-01.workers.dev` |
| **Signaling Health Check** | https://voicecall-signaling.detox01-01.workers.dev/api/health |
| **GitHub Repository** | https://github.com/detox01-01/VoiceCall |

---

## 3 Ways to Use VoiceCall

| Mode | Best For | UI Included? |
| :--- | :--- | :--- |
| **1. Standalone Website** | Direct calling & squad voice on PC/phone right away | Yes (full dark gaming-lobby GUI) |
| **2. Headless API (`voicecall-sdk.js`)** | Games & websites where you want **100% your own UI/buttons** | **No** (pure JavaScript API) |
| **3. Floating Widget (`voicecall-embed.js`)** | Adding instant voice chat to any web game in **1 `<script>` line** | Yes (isolated Shadow DOM bubble) |

---

### Mode 1: Standalone Website (Full GUI)

Just open **https://voicecall-xi.vercel.app** on your PC and phone:
- **Call by ID:** Share your short ID (e.g. `A7K9-M2P4`), enter a friend's ID, check if they're online, and ring them directly.
- **Squad Room:** Create a room code (e.g. `SQUAD-4821`), share the invite link (`?room=SQUAD-4821`), and talk with multiple players at once with live green speaking rings & per-player volume sliders.
- **Controls:** Mute, Deafen, Push-to-Talk (`Space` on PC or Hold button on phone), microphone picker, echo cancellation, and noise suppression.
- **Shareable links:** `?call=USER-ID` pre-fills a direct call, `?room=SQUAD-XXXX` pre-fills a squad room.

---

### Mode 2: Headless API Only (`voicecall-sdk.js` — No UI / Custom Game UI)

Load **one script tag** in any HTML/JS, Phaser, Three.js, Unity WebGL, Godot HTML5, or React game:

```html
<script src="https://voicecall-xi.vercel.app/voicecall-sdk.js"></script>
<script>
  const { VoiceClient } = window.VoiceCall;

  const voice = new VoiceClient({
    serverUrl: 'https://voicecall-signaling.detox01-01.workers.dev',
    userId: 'PLAYER-101',      // pass your game's player ID (or omit to auto-generate)
    displayName: 'Arjun',
    gameId: 'my-web-game',     // tag/namespace for your game
  });

  // Always call unlockAudio() + connect() inside a user button click (required on mobile browsers)
  async function joinSquad(roomCode) {
    await voice.unlockAudio();
    await voice.connect();
    await voice.joinRoom(roomCode);
  }

  // Listen to speaking indicators for your own custom HUD
  voice.on('participantSpeaking', ({ userId, isSpeaking, level }) => {
    console.log(userId, isSpeaking, level);
  });

  // Listen to incoming 1-on-1 calls
  voice.on('incomingCall', ({ from, accept, decline }) => {
    if (confirm(`${from.displayName} (${from.userId}) is calling. Accept?`)) {
      accept();
    } else {
      decline();
    }
  });
</script>
```

#### Common API Controls
```js
await voice.lookupUser('FRIEND-ID');      // Check if someone is online
await voice.callUser('FRIEND-ID');        // Ring a specific User ID
await voice.joinRoom('SQUAD-ALPHA');      // Create or join a squad room
voice.setMuted(true);                     // Mute / unmute microphone
voice.setDeafened(true);                  // Mute / unmute all incoming audio
voice.setPeerVolume('PLAYER-202', 0.5);   // Per-player volume (0.0 to 1.0)
voice.leave();                            // Leave current call or room
voice.disconnect();                       // Disconnect from signaling server
```

#### Proximity Voice Chat (Built-In!)
Update each peer's volume inside your game loop based on distance:
```js
const MAX_DISTANCE = 500;
function updateProximity(me, players) {
  for (const p of players) {
    const dist = Math.hypot(p.x - me.x, p.y - me.y);
    voice.setPeerVolume(p.id, Math.max(0, 1 - dist / MAX_DISTANCE));
  }
}
```

#### TypeScript / npm Import (Monorepo / Bundled Projects)
```ts
import { VoiceClient } from '@voicecall/sdk';
```

> Full list of every option, method, event, payload shape, and WebSocket message: **[docs/api-reference.md](docs/api-reference.md)**.

---

### Mode 3: 1-Line Floating Widget (`voicecall-embed.js` — Ready-Made GUI)

Add a floating, Shadow-DOM-isolated voice bubble to any web game with **one tag**:

```html
<script
  src="https://voicecall-xi.vercel.app/voicecall-embed.js"
  data-server="https://voicecall-signaling.detox01-01.workers.dev"
  data-game-id="my-web-game"
  data-position="bottom-right"
></script>
```

Optional attributes: `data-user-id`, `data-name`, `data-room`, `data-position` (`bottom-right`, `bottom-left`, `top-right`, `top-left`), `data-open="true"`.  
Even with the widget active, you can access the underlying API at `window.__voiceCallEmbed.client` (e.g. for `setPeerVolume`).

---

## Important Concepts

### Player ID vs. Room ID (Can Players Rejoin the Same Group?)
- **Room ID (`roomId`)** identifies the **squad/group**. Players can **always** rejoin the exact same squad room (e.g., `voice.joinRoom('SQUAD-ALPHA')`), even if their Player ID changes.
- **Player ID (`userId`)** identifies a **person**.
  - On the **standalone website**, `userId` is automatically saved in `localStorage` so you keep the same ID on that device.
  - With the **headless API**, pass your game's own `userId` (or save it in `localStorage`) to keep it permanent.

### What Is TURN (and STUN)?
WebRTC sends voice **directly peer-to-peer** between players:
- **STUN** *(free, built-in)* helps devices find each other's public IP (works great on same Wi-Fi and most home broadband).
- **TURN** *(backup relay server)* forwards encrypted audio when strict routers or **4G/5G mobile carriers** block direct peer-to-peer connections.
  - Without TURN: Wi-Fi ↔ 4G/5G works **~70–85%** of the time.
  - With **Cloudflare Calls TURN**: works **~99%** of the time everywhere.

To enable TURN on the live Cloudflare Worker (zero frontend/game changes required):
```powershell
cd packages/cloudflare-worker
npx wrangler secret put TURN_URL
npx wrangler secret put TURN_USERNAME
npx wrangler secret put TURN_CREDENTIAL
```

---

## Limits (Including Shared Vercel Account)

- **Vercel impact is tiny:** Vercel serves **only static files** (0 Serverless Functions, 0 WebSockets, 0 voice audio).
  - `voicecall-sdk.js` is only **~19 KB (~6 KB gzipped)**.
  - Shared Hobby 100 GB/month bandwidth holds **1,000,000+ SDK loads** using ~6 GB.
- **Squad size (WebRTC Mesh):** Best for **2–6 players** (max ~7–8) per room. For 10+ players, upgrade to an SFU (like LiveKit).
- **Cloudflare Worker Free Tier:** Hibernation-safe SQLite Durable Object, **never sleeps** (milliseconds wake time), generous free request/WebSocket limits.
- **HTTPS required on phones:** Browsers block microphone access on plain `http://` (except `localhost`).
- **Duplicate IDs:** Two tabs cannot connect with the exact same `userId` at the same time.

---

## Local Development & `ngrok` Testing

```powershell
git clone https://github.com/detox01-01/VoiceCall.git
cd VoiceCall
npm install
npm run dev
```

- Local website: `http://localhost:5173`
- Local signaling server: `http://localhost:3001` (WebSocket at `/ws`, health at `/api/health`)
- Test on a phone over HTTPS: run `ngrok http 5173` in a second PowerShell window and open the `https://` URL on both devices.

### Useful Scripts
| Command | Description |
| :--- | :--- |
| `npm run dev` | Start local WebSocket signaling server + web app |
| `npm run build` | Build all packages (`protocol`, `sdk`, `server`, `cloudflare-worker`, `web`) |
| `npm run build:sdk` | Rebuild `voicecall-sdk.js` & `voicecall-embed.js` |
| `npm run deploy:cloudflare` | Deploy signaling Worker to Cloudflare via Wrangler |

---

## Project Structure

```text
VoiceCall/
├── packages/
│   ├── protocol/            # Shared types, events, ID/room generators
│   ├── sdk/                 # Headless VoiceClient + WsTransport + embed widget + bundler
│   ├── server/              # Local Node.js + ws signaling server
│   ├── cloudflare-worker/   # 24/7 Cloudflare Worker + Durable Object (Hibernation API)
│   └── web/                 # Standalone React/Vite website + served SDK/widget bundles
├── examples/                # Minimal game integration sample
└── docs/
    ├── api-reference.md     # Complete standalone API manual & limits
    ├── game-integration.md  # Quick game integration snippets
    └── deployment.md        # Vercel + Cloudflare deployment guide
```
