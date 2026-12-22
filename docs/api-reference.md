# VoiceCall — Complete API Documentation & Guide

Everything you need to understand, run, integrate, and host **VoiceCall**—a reusable WebRTC voice chat API for **web-based games** and **standalone voice calling** (1-on-1 calls by ID + squad/conference rooms).

> **Repository:** https://github.com/detox01-01/VoiceCall  
> You can send just this file to a friend—it contains the repository details, setup steps, copy-paste code, TURN explanation, full API reference, and real-world limits.

---

## Table of Contents
1. [How It Works (Big Picture)](#1-how-it-works-big-picture)
2. [What Is TURN (and STUN)? — Simple Explanation](#2-what-is-turn-and-stun--simple-explanation)
3. [Repository Details & Folder Structure](#3-repository-details--folder-structure)
4. [Quick Start — Run Locally & Test on Phone](#4-quick-start--run-locally--test-on-phone)
5. [Ways to Use the API (Headless vs Widget)](#5-ways-to-use-the-api-headless-vs-widget)
6. [Complete JavaScript API Reference (`VoiceClient`)](#6-complete-javascript-api-reference-voiceclient)
7. [Events Reference](#7-events-reference)
8. [Helper Utilities](#8-helper-utilities)
9. [Signaling Server Protocol (HTTP & Socket.IO)](#9-signaling-server-protocol-http--socketio)
10. [Real-World Examples (Squad, 1-on-1, Proximity Voice)](#10-real-world-examples-squad-1-on-1-proximity-voice)
11. [User IDs vs. Room IDs (How Rejoining Works)](#11-user-ids-vs-room-ids-how-rejoining-works)
12. [Limits & Shared Vercel Account Impact](#12-limits--shared-vercel-account-impact)
13. [Troubleshooting & Mobile Browser Tips](#13-troubleshooting--mobile-browser-tips)

---

## 1. How It Works (Big Picture)

VoiceCall separates **finding players** from **sending voice audio**:

```text
[Player A Browser / Game]  <-- tiny JSON messages -->  [Signaling Server]  <-- tiny JSON messages -->  [Player B Browser / Game]
            |                                                                                                      |
            +-------------------------- Encrypted WebRTC Audio (direct P2P, or via TURN) -------------------------+
```

- **Signaling Server (`packages/server`)**: Lightweight Node.js + Socket.IO server. Handles User ID lookup, ringing/accept/decline, room member lists, and WebRTC handshake messages. It does **not** carry voice audio.
- **Voice SDK (`voicecall-sdk.js` / `@voicecall/sdk`)**: Runs inside the player's browser/game. Captures the mic, connects directly to other players with WebRTC, detects who is speaking, and controls per-player volume.
- **Standalone Website (`packages/web`)**: Optional ready-to-use mobile + desktop voice call website built with the exact same SDK. It also serves `voicecall-sdk.js` and `voicecall-embed.js` as static files.

---

## 2. What Is TURN (and STUN)? — Simple Explanation

When two players talk over the internet, **WebRTC** tries to connect their devices **directly** (peer-to-peer). Because home routers, college/office Wi-Fi, and **4G/5G mobile carriers** sit behind firewalls (**NAT**), two helper servers are used:

### STUN *(Free, enabled by default)*
- **What it does:** Tells each device *"here is your public IP address"* so both devices can try connecting directly.
- **When it works:** Same Wi-Fi, most home broadband connections.
- **Cost:** Free (uses Google's public STUN servers out of the box).

### TURN *(Traversal Using Relays around NAT — Backup Relay Server)*
- **What it does:** Sometimes a strict firewall, office/college Wi-Fi, or **mobile data carrier (4G/5G)** blocks two devices from connecting directly. The call rings and says "connecting", but **no audio comes through**. A **TURN server** acts as a middleman relay that receives encrypted audio from Player A and forwards it to Player B.
- **When you need it:** Calling between **different networks** (especially **4G/5G mobile data ↔ Wi-Fi** or strict routers).
- **Reliability:**
  - Without TURN: Same Wi-Fi ≈ **~100%**, Wi-Fi ↔ 4G/5G ≈ **~70–85%**
  - With TURN: Across any network worldwide ≈ **~99%**
- **Recommended provider:** **Cloudflare Calls TURN** (very generous free tier / low cost, global servers).
- **How to enable TURN:** Add these environment variables to `packages/server/.env` (or your signaling server host's dashboard). Zero frontend or game code changes are required:

```env
TURN_URL=turn:turn.cloudflare.com:3478?transport=udp,turn:turn.cloudflare.com:3478?transport=tcp
TURN_USERNAME=your-turn-username
TURN_CREDENTIAL=your-turn-credential
```

The signaling server automatically sends those credentials to every connected client during `register`.

---

## 3. Repository Details & Folder Structure

- **GitHub Repository:** https://github.com/detox01-01/VoiceCall
- **License / Cost:** Open for personal/game reuse; uses native browser WebRTC (no paid media plugins required).
- **Tech Stack:** TypeScript, Node.js, Express, Socket.IO, Vite, React, Tailwind CSS, esbuild.

```text
VoiceCall/
├── packages/
│   ├── protocol/               # Shared TS types, Socket event names, ID generators
│   ├── sdk/                    # Reusable Voice API (zero UI dependencies)
│   │   ├── src/
│   │   │   ├── VoiceClient.ts      # Main API class
│   │   │   ├── PeerManager.ts      # WebRTC RTCPeerConnection mesh
│   │   │   ├── AudioController.ts  # Mic, echo cancellation, speaking meter, volume
│   │   │   ├── embed.ts            # Optional 1-line Shadow DOM floating widget
│   │   │   └── index.ts            # Public exports
│   │   ├── scripts/bundle.mjs      # Bundles voicecall-sdk.js & voicecall-embed.js
│   │   └── dist/                   # Built JS + .d.ts + standalone browser bundles
│   ├── server/                 # Signaling & room server (Node.js + Socket.IO)
│   │   └── src/
│   │       ├── index.ts            # Express /api/health + Socket.IO handlers
│   │       ├── userRegistry.ts     # userId <-> socket lookup & audio state
│   │       └── roomManager.ts      # Squad room membership
│   └── web/                    # Standalone website (Vercel-ready)
│       ├── vercel.json             # SPA rewrite config for Vercel
│       ├── public/
│       │   ├── voicecall-sdk.js    # Served at /voicecall-sdk.js (headless API)
│       │   ├── voicecall-embed.js  # Served at /voicecall-embed.js (optional widget)
│       │   └── embed-demo.html     # Live playable mini-game demo
│       └── src/                    # React UI (Call by ID, Squad Room, Settings)
├── examples/
│   └── mini-game-demo/demo.ts  # Minimal TS game integration example
└── docs/
    ├── api-reference.md        # This complete guide
    ├── game-integration.md     # Short game integration cheatsheet
    └── deployment.md           # Vercel + Cloudflare hosting guide
```

---

## 4. Quick Start — Run Locally & Test on Phone

### Requirements
- **Node.js 18+** (tested on v26)
- **npm 9+**
- Optional: **ngrok** (if testing microphone access on a phone over HTTPS)

### Run on Your PC
```powershell
git clone https://github.com/detox01-01/VoiceCall.git
cd VoiceCall
npm install
npm run dev
```

This starts:
- **Standalone Website:** `http://localhost:5173`
- **Mini-Game Widget Demo:** `http://localhost:5173/embed-demo.html`
- **Signaling Server:** `http://localhost:3001` (health check: `http://localhost:3001/api/health`)

### Test PC ↔ Phone Over HTTPS (using `ngrok`)
Browsers **block microphone access** on phones unless the page uses **HTTPS**. In a second terminal:
```powershell
ngrok http 5173
```
Open the `https://xxxx.ngrok-free.app` URL on **both** your PC and your phone. Vite automatically proxies `/api` and `/socket.io` (with WebSockets) to port `3001`, so **one ngrok tunnel handles everything**.

### Useful Commands
| Command | What It Does |
| :--- | :--- |
| `npm run dev` | Starts signaling server (`3001`) + website (`5173`) |
| `npm run build` | Builds `protocol`, `sdk`, `server`, and `web` |
| `npm run build:sdk` | Rebuilds `voicecall-sdk.js` and `voicecall-embed.js` and copies them to `packages/web/public/` |
| `npm run typecheck` | Typechecks all packages |

---

## 5. Ways to Use the API (Headless vs Widget)

### Option A — Headless API (`voicecall-sdk.js`) *(Recommended — Zero UI)*
Load one `<script>` tag and connect it to **your own game buttons, HUD, and design**. Works in HTML/JS, Phaser, Three.js, Unity WebGL, Godot HTML5, React, or any web game:

```html
<script src="https://YOUR-VERCEL-SITE.vercel.app/voicecall-sdk.js"></script>
<script>
  const { VoiceClient } = window.VoiceCall;

  const voice = new VoiceClient({
    serverUrl: 'https://YOUR-SIGNALING-SERVER',
    userId: 'PLAYER-101',      // optional; auto-generated if omitted
    displayName: 'Arjun',
    gameId: 'my-web-game',     // keeps your game separate
  });

  // Inside a button click (required on mobile browsers):
  async function joinSquad() {
    await voice.unlockAudio();
    await voice.connect();
    await voice.joinRoom('SQUAD-1');
  }
</script>
```

### Option B — TypeScript / npm Package (`@voicecall/sdk`)
For Vite, React, Next.js, or TypeScript projects (copy `packages/sdk` + `packages/protocol` or install from this repo):

```ts
import { VoiceClient } from '@voicecall/sdk';
```

### Option C — Optional Floating Widget (`voicecall-embed.js`)
If you ever want an instant ready-made Shadow DOM voice bubble without designing UI:

```html
<script
  src="https://YOUR-VERCEL-SITE.vercel.app/voicecall-embed.js"
  data-server="https://YOUR-SIGNALING-SERVER"
  data-game-id="my-web-game"
  data-position="bottom-right"
></script>
```

Attributes: `data-server`, `data-game-id`, `data-user-id`, `data-name`, `data-room`, `data-position` (`bottom-right` | `bottom-left` | `top-right` | `top-left`), `data-open` (`true` | `false`).

---

## 6. Complete JavaScript API Reference (`VoiceClient`)

### Constructor Options: `new VoiceClient(options)`

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `serverUrl` | `string` | `window.location.origin` | URL of your signaling server (`packages/server` or tunnel). |
| `userId` | `string` | auto-generated short ID | Unique player ID. Pass your game's own ID (or store in `localStorage`) so it stays permanent. |
| `displayName` | `string` | same as `userId` | Name shown to other players (max 32 chars). |
| `gameId` | `string` | `'standalone'` | Tag/namespace identifying your game (max 48 chars). |
| `iceServers` | `IceServerConfig[]` | supplied by server | Optional override for STUN/TURN servers. |
| `audio.echoCancellation` | `boolean` | `true` | Prevents speaker audio from echoing back into the mic. |
| `audio.noiseSuppression` | `boolean` | `true` | Reduces background fan/keyboard noise. |
| `audio.autoGainControl` | `boolean` | `true` | Automatically balances microphone loudness. |

### Methods

#### Connection & Presence
| Method | Returns | Description |
| :--- | :--- | :--- |
| `connect()` | `Promise<PeerInfo>` | Connects to the signaling server, registers `userId`, and receives `iceServers`. |
| `disconnect()` | `void` | Leaves any active call/room and closes the signaling socket. |
| `getCurrentUser()` | `PeerInfo \| null` | Returns `{ userId, displayName, gameId, muted, deafened }`. |
| `getSession()` | `{ mode, roomId, callId, remotePeer }` | Current session mode (`'idle' \| 'calling' \| 'ringing' \| 'call' \| 'room'`). |
| `getParticipants()` | `ParticipantState[]` | Current remote participants in the call or squad room. |
| `lookupUser(userId)` | `Promise<{ ok, online, user? }>` | Checks whether a `userId` is currently online. |

#### Direct 1-on-1 Calling
| Method | Returns | Description |
| :--- | :--- | :--- |
| `callUser(targetUserId)` | `Promise<{ callId, roomId }>` | Starts a call to an online User ID (auto-requests mic permission). |
| `acceptIncomingCall(call)` | `Promise<void>` | Accepts an incoming call (also available as `call.accept()`). |
| `declineIncomingCall(callId)` | `void` | Declines an incoming call (also available as `call.decline()`). |

#### Squad / Conference Rooms
| Method | Returns | Description |
| :--- | :--- | :--- |
| `joinRoom(roomId)` | `Promise<string>` | Joins (or creates) a room by code. Same `roomId` always groups players together. |
| `leave()` | `void` | Ends the active 1-on-1 call or leaves the current squad room. |

#### Audio, Device & Proximity Controls
| Method | Returns | Description |
| :--- | :--- | :--- |
| `unlockAudio()` | `Promise<void>` | Call inside a user click/tap handler on phones so audio playback works. |
| `setMuted(muted)` | `void` | Mutes/unmutes your microphone and notifies peers. |
| `isMuted()` | `boolean` | Returns current mute state. |
| `setDeafened(deafened)` | `void` | Mutes/unmutes all incoming audio and notifies peers. |
| `isDeafened()` | `boolean` | Returns current deafen state. |
| `setPeerVolume(userId, volume)` | `void` | Sets one peer's volume (`0.0` to `1.0`). Used for **proximity voice**. |
| `setAudioOptions(options)` | `Promise<void>` | Updates `echoCancellation`, `noiseSuppression`, or `autoGainControl`. |
| `setInputDevice(deviceId)` | `Promise<void>` | Switches microphone input (`undefined` = default mic). |
| `listAudioInputs()` | `Promise<MediaDeviceInfo[]>` | Lists available microphones on the device. |

### Data Shapes

```ts
interface PeerInfo {
  userId: string;
  displayName: string;
  gameId: string;
  muted: boolean;
  deafened: boolean;
}

interface ParticipantState extends PeerInfo {
  isSpeaking: boolean;
  speakingLevel: number; // 0..1
  volume: number;        // 0..1
  connectionState: RTCPeerConnectionState;
}
```

---

## 7. Events Reference

Subscribe with `const unsubscribe = voice.on(eventName, callback);`.

| Event | Payload | When It Fires |
| :--- | :--- | :--- |
| `connected` | `{ user, iceServers }` | Connected and registered with the signaling server. |
| `disconnected` | `{ reason }` | Disconnected from the signaling server. |
| `onlineCount` | `{ count }` | Total online users count changed. |
| `incomingCall` | `{ callId, roomId, from, accept(), decline() }` | Another player called your `userId`. |
| `callEnded` | `{ callId, reason, byUserId? }` | Call ended (`'declined' \| 'hangup' \| 'busy' \| 'offline' \| 'cancelled' \| 'error'`). |
| `sessionChanged` | `{ mode, roomId, callId, remotePeer? }` | Transitioned between `'idle'`, `'calling'`, `'call'`, `'room'`. |
| `participantsChanged` | `ParticipantState[]` | Peer joined, left, changed mute/deafen, connection state, or speaking state. |
| `participantSpeaking` | `{ userId, isSpeaking, level }` | Remote player voice activity (`level`: `0..1`). |
| `localSpeaking` | `{ isSpeaking, level }` | Local microphone voice activity (`level`: `0..1`). |
| `error` | `{ message }` | Validation, mic permission, or signaling error. |

---

## 8. Helper Utilities

Exported from both `window.VoiceCall` and `@voicecall/sdk`:

| Helper | Example Output | Description |
| :--- | :--- | :--- |
| `generateShortId()` | `'A7K9-M2P4'` | Generates a readable 8-character User ID. |
| `generateRoomCode()` | `'SQUAD-4821'` | Generates a readable squad room code. |
| `normalizeId(raw)` | `'SQUAD-4821'` | Trims whitespace and uppercases IDs/room codes. |

---

## 9. Signaling Server Protocol (HTTP & Socket.IO)

### HTTP Health Check
`GET /api/health`
```json
{
  "ok": true,
  "onlineUsers": 4,
  "activeRooms": 1,
  "turnConfigured": false,
  "timestamp": 1797970634006
}
```

### Socket.IO Events
- **Presence:** `register`, `user:lookup`, `presence:count`
- **1-on-1 Calling:** `call:invite`, `call:incoming`, `call:accept`, `call:accepted`, `call:decline`, `call:hangup`, `call:ended`
- **Rooms:** `room:join`, `room:leave`, `room:peer-joined`, `room:peer-left`
- **Audio State:** `peer:state`, `peer:state-changed`
- **WebRTC Relay:** `rtc:offer`, `rtc:answer`, `rtc:ice-candidate`

---

## 10. Real-World Examples

### Example 1 — Squad Voice With Speaking Indicator
```js
const { VoiceClient } = window.VoiceCall;

const voice = new VoiceClient({
  serverUrl: 'https://YOUR-SIGNALING-SERVER',
  userId: localStorage.getItem('my_id') || undefined,
  displayName: 'PlayerOne',
  gameId: 'arena-shooter',
});

voice.on('connected', ({ user }) => {
  localStorage.setItem('my_id', user.userId);
  console.log('My permanent ID:', user.userId);
});

voice.on('participantSpeaking', ({ userId, isSpeaking }) => {
  const badge = document.getElementById(`player-${userId}`);
  if (badge) badge.classList.toggle('talking', isSpeaking);
});

// Call on user button click:
await voice.unlockAudio();
await voice.connect();
await voice.joinRoom('MATCH-42');
```

### Example 2 — Direct 1-on-1 Call by ID
```js
// Outgoing call
const isOnline = await voice.lookupUser('FRIEND-ID');
if (isOnline.online) {
  await voice.callUser('FRIEND-ID');
}

// Incoming call
voice.on('incomingCall', ({ from, accept, decline }) => {
  const yes = confirm(`${from.displayName} (${from.userId}) is calling. Accept?`);
  if (yes) accept();
  else decline();
});
```

### Example 3 — Proximity Voice Chat in a 2D / 3D Game
```js
const MAX_HEAR_DISTANCE = 500;

function updateProximityVoice(myPos, otherPlayers) {
  for (const p of otherPlayers) {
    const dist = Math.hypot(p.x - myPos.x, p.y - myPos.y);
    const volume = Math.max(0, 1 - dist / MAX_HEAR_DISTANCE);
    voice.setPeerVolume(p.id, volume);
  }
}
```

---

## 11. User IDs vs. Room IDs (How Rejoining Works)

- **Room ID (`roomId`)** identifies **the group/squad**. Any player can always rejoin the exact same room later (e.g. `voice.joinRoom('SQUAD-ALPHA')`), **even if their Player ID changes**.
- **Player ID (`userId`)** identifies **an individual person**.
  - The standalone website saves `userId` in `localStorage`, so it stays the same on that device.
  - When using the headless API (`voicecall-sdk.js`), passing `userId: player.id` (or saving it in `localStorage`) guarantees that player keeps the same ID every time.

---

## 12. Limits & Shared Vercel Account Impact

### A. Sharing One Vercel Account With an Existing Website
Vercel hosts **only static files** from `packages/web` (`index.html`, CSS/JS, `voicecall-sdk.js`, `voicecall-embed.js`):
- **0 Serverless Function invocations** → zero effect on your existing website's backend/function limits.
- **0 WebSocket or audio traffic on Vercel** → voice audio is peer-to-peer (WebRTC), and signaling goes to `packages/server` (hosted separately).
- **Very small static file sizes (native WebSocket — zero Socket.IO overhead):**
  - `voicecall-sdk.js`: ~19 KB (~6 KB gzipped)
  - `voicecall-embed.js`: ~38 KB (~12 KB gzipped)
  - Standalone web app JS: ~200 KB (~60 KB gzipped)
- **Shared Vercel Hobby (Free) Quota:**
  - **Bandwidth (Fast Data Transfer):** 100 GB/month shared across all projects on the account. At ~6 KB per SDK load, **1,000,000 loads** uses only ~6 GB.
  - **Builds:** Shared build minutes apply when pushing new commits.
  - **Commercial use:** Vercel Hobby is for personal/non-commercial projects.

### B. Technical & Voice Limits

| Area | Practical Limit | Notes / Upgrade Path |
| :--- | :--- | :--- |
| **Squad size (WebRTC Mesh)** | **2–6 players** ideal (7–8 max) | Each player uploads audio to every other player. For **10+ players**, migrate transport to an SFU (e.g. LiveKit). |
| **Latency** | ~30–100 ms | Direct peer-to-peer audio. |
| **4G/5G ↔ Wi-Fi reliability** | ~70–85% without TURN, **~99% with TURN** | Add Cloudflare Calls TURN credentials on the server. |
| **Signaling server state** | In-memory (single instance) | Online presence & rooms reset if the signaling server restarts. |
| **Duplicate `userId`** | 1 active connection per ID | A second tab using the exact same `userId` is rejected until the first disconnects. |
| **HTTPS requirement** | **Mandatory on phones** | Browsers block microphone access on plain HTTP (except `localhost`). |
| **CORS on signaling server** | Default `*` | Restrict via `CORS_ORIGIN=https://your-game.com,https://your-voice.vercel.app` in production. |

---

## 13. Troubleshooting & Mobile Browser Tips

- **No mic prompt / error on phone:** You are opening `http://` instead of `https://`. Use `ngrok http 5173` locally or deploy over HTTPS.
- **Call connects, but no sound on phone:** Make sure `await voice.unlockAudio()` is called directly inside a user tap/click handler (iOS Safari / mobile Chrome autoplay policy).
- **Works on Wi-Fi, silent on 4G/5G mobile data:** Configure a **TURN server** (see [Section 2](#2-what-is-turn-and-stun--simple-explanation)).
- **Echo/feedback when testing two devices in the same room:** Keep devices apart or use headphones/earphones; `echoCancellation` is enabled by default.
- **`User ID "..." is already connected`:** Don't open two tabs with the same hard-coded `userId`. Let each tab/player use a unique ID.
- **Testing `participantsChanged` UI updates:** The event fires while speaking; avoid rebuilding DOM sliders on every event while a user is dragging a volume slider.
