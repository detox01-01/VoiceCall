# VoiceCall API Reference & Hosting Limits

Complete reference for the **headless VoiceCall SDK (`voicecall-sdk.js` / `@voicecall/sdk`)**, the **signaling server protocol**, and the **real-world limits** when hosting on a **Vercel account that already runs another website**.

---

## 1. Loading the API

### Option A — Single-File Script (No npm / bundler needed)
Serve `voicecall-sdk.js` from your Vercel site (e.g. `https://your-voice.vercel.app/voicecall-sdk.js`):

```html
<script src="https://your-voice.vercel.app/voicecall-sdk.js"></script>
<script>
  const { VoiceClient, generateShortId, generateRoomCode, normalizeId } = window.VoiceCall;
</script>
```

### Option B — TypeScript / npm Workspace
```ts
import { VoiceClient, generateShortId, generateRoomCode, normalizeId } from '@voicecall/sdk';
```

---

## 2. `new VoiceClient(options)`

Creates a headless voice client with **zero UI**.

| Option | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `serverUrl` | `string` | `window.location.origin` | URL of your signaling server (Node/Socket.IO host or tunnel). |
| `userId` | `string` | auto-generated short ID | Unique player ID. Pass your game's own player ID (or save in `localStorage`) so it stays permanent. |
| `displayName` | `string` | same as `userId` | Name shown to other players (max 32 chars). |
| `gameId` | `string` | `'standalone'` | Namespace/tag identifying which game the player is in (max 48 chars). |
| `iceServers` | `IceServerConfig[]` | supplied by server | Optional override for STUN/TURN servers. |
| `audio.echoCancellation` | `boolean` | `true` | Prevents speaker audio feeding back into mic. |
| `audio.noiseSuppression` | `boolean` | `true` | Reduces background fan/keyboard noise. |
| `audio.autoGainControl` | `boolean` | `true` | Automatically balances mic loudness. |

```js
const voice = new VoiceClient({
  serverUrl: 'https://your-signaling-server.example.com',
  userId: 'PLAYER-101',
  displayName: 'Arjun',
  gameId: 'my-web-game',
});
```

---

## 3. Methods Reference

### Connection & Presence

| Method | Returns | Description |
| :--- | :--- | :--- |
| `connect()` | `Promise<PeerInfo>` | Connects to signaling server, registers `userId`, and fetches STUN/TURN `iceServers`. |
| `disconnect()` | `void` | Leaves any active call/room and disconnects from the signaling server. |
| `getCurrentUser()` | `PeerInfo \| null` | Returns your registered `{ userId, displayName, gameId, muted, deafened }`. |
| `getSession()` | `{ mode, roomId, callId, remotePeer }` | Current state (`'idle' \| 'calling' \| 'ringing' \| 'call' \| 'room'`). |
| `getParticipants()` | `ParticipantState[]` | List of remote peers currently in the call or squad room. |
| `lookupUser(userId)` | `Promise<{ ok, online, user? }>` | Checks if a specific `userId` is currently online. |

### 1-on-1 Direct Calling

| Method | Returns | Description |
| :--- | :--- | :--- |
| `callUser(targetUserId)` | `Promise<{ callId, roomId }>` | Rings a specific online User ID. |
| `acceptIncomingCall(call)` | `Promise<void>` | Accepts an incoming call (also available as `handle.accept()` inside `incomingCall` event). |
| `declineIncomingCall(callId)` | `void` | Declines an incoming call (also available as `handle.decline()`). |

### Squad / Conference Rooms

| Method | Returns | Description |
| :--- | :--- | :--- |
| `joinRoom(roomId)` | `Promise<string>` | Joins (or creates) a room by code. Same `roomId` always puts players in the same group. |
| `leave()` | `void` | Ends the current 1-on-1 call or leaves the current squad room. |

### Audio & Proximity Controls

| Method | Returns | Description |
| :--- | :--- | :--- |
| `unlockAudio()` | `Promise<void>` | Call inside a user click/tap handler on iOS Safari / Android Chrome so audio playback is allowed. |
| `setMuted(muted)` | `void` | Mutes or unmutes your microphone and notifies peers. |
| `isMuted()` | `boolean` | Returns current mute state. |
| `setDeafened(deafened)` | `void` | Mutes or unmutes all incoming audio and notifies peers. |
| `isDeafened()` | `boolean` | Returns current deafen state. |
| `setPeerVolume(userId, volume)` | `void` | Sets a specific peer's volume (`0.0` to `1.0`). Ideal for **proximity voice** in games. |
| `setAudioOptions(options)` | `Promise<void>` | Updates `echoCancellation`, `noiseSuppression`, or `autoGainControl`. |
| `setInputDevice(deviceId)` | `Promise<void>` | Switches microphone input device (`undefined` for default). |
| `listAudioInputs()` | `Promise<MediaDeviceInfo[]>` | Lists available microphone devices. |

---

## 4. Events Reference

Subscribe with `const unsubscribe = voice.on(eventName, callback);`.

| Event | Payload | When It Fires |
| :--- | :--- | :--- |
| `connected` | `{ user, iceServers }` | Connected and registered with signaling server. |
| `disconnected` | `{ reason }` | Lost connection to signaling server. |
| `onlineCount` | `{ count }` | Total online users count updated. |
| `incomingCall` | `{ callId, roomId, from, accept(), decline() }` | Another user called your `userId`. |
| `callEnded` | `{ callId, reason, byUserId? }` | Call ended (`'declined' \| 'hangup' \| 'busy' \| 'offline' \| 'cancelled' \| 'error'`). |
| `sessionChanged` | `{ mode, roomId, callId, remotePeer? }` | Transitioned between `'idle'`, `'calling'`, `'call'`, `'room'`. |
| `participantsChanged` | `ParticipantState[]` | A peer joined, left, muted, deafened, or changed speaking/connection state. |
| `participantSpeaking` | `{ userId, isSpeaking, level }` | A remote player started/stopped speaking (`level`: `0..1`). |
| `localSpeaking` | `{ isSpeaking, level }` | Local microphone speaking activity (`level`: `0..1`). |
| `error` | `{ message }` | Validation, permission, or signaling error. |

---

## 5. Helper Utilities

| Helper | Output Example | Description |
| :--- | :--- | :--- |
| `generateShortId()` | `'A7K9-M2P4'` | Random readable 8-char User ID. |
| `generateRoomCode()` | `'SQUAD-4821'` | Random readable squad room code. |
| `normalizeId(raw)` | `'SQUAD-4821'` | Trims and uppercases user/room IDs. |

---

## 6. Signaling Server Protocol (HTTP & Socket.IO)

### HTTP Health Endpoint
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
- **Presence**: `register`, `user:lookup`, `presence:count`
- **1-on-1 Calls**: `call:invite`, `call:incoming`, `call:accept`, `call:accepted`, `call:decline`, `call:hangup`, `call:ended`
- **Rooms**: `room:join`, `room:leave`, `room:peer-joined`, `room:peer-left`
- **State**: `peer:state`, `peer:state-changed`
- **WebRTC Relay**: `rtc:offer`, `rtc:answer`, `rtc:ice-candidate`

---

## 7. Limits & Shared Vercel Account Impact

### A. Vercel Hosting Limits (When Sharing With Another Website)
What you host on Vercel (`packages/web`) is **100% static files** (`index.html`, JS/CSS, `voicecall-sdk.js`, `voicecall-embed.js`):
- **No Serverless Functions used** → zero impact on your existing site's function invocations or execution time.
- **No WebSocket traffic on Vercel** → audio goes **peer-to-peer (WebRTC)** and signaling goes to your signaling server (`packages/server`), **not** through Vercel.
- **Very small file sizes**:
  - `voicecall-sdk.js`: ~59 KB (~18 KB gzipped)
  - `voicecall-embed.js`: ~78 KB (~24 KB gzipped)
  - Full website JS bundle: ~240 KB (~73 KB gzipped)
- **Shared Hobby (Free) Account Quota** *(shared across both websites on your account)*:
  - **Fast Data Transfer (Bandwidth)**: 100 GB/month total. At ~18 KB per SDK load, loading `voicecall-sdk.js` takes **~500,000+ loads** to use just ~9 GB.
  - **Deployments & Builds**: Shared account build minutes/rate limits apply when you push updates.
  - **Commercial Use**: Vercel Hobby is intended for non-commercial personal projects; upgrade to Pro if your games become commercial.

### B. Voice & WebRTC Technical Limits

| Area | Practical Limit | Why / Upgrade Path |
| :--- | :--- | :--- |
| **Squad size (WebRTC Mesh)** | **2–6 players** ideal (7–8 max) | Every player uploads audio directly to every other player. For **10+ players**, switch transport to an SFU (e.g. LiveKit). |
| **1-on-1 audio latency** | ~30–100 ms | Direct peer-to-peer WebRTC (audio does not go through your server). |
| **4G/5G ↔ Wi-Fi reliability** | ~70–85% without TURN, **~99% with TURN** | Strict mobile NATs block direct P2P. Add **Cloudflare Calls TURN** via `TURN_URL` / `TURN_USERNAME` / `TURN_CREDENTIAL`. |
| **Signaling server state** | In-memory (single instance) | Online user IDs & active rooms reset if the signaling server restarts. |
| **ID conflicts** | 1 active socket per `userId` | If two tabs connect with the exact same `userId`, the second is rejected until the first disconnects. |
| **HTTPS requirement** | **Mandatory on phones** | Browsers block `getUserMedia` (mic) on non-HTTPS pages (except `localhost`). |

---

## 8. What is TURN? (Simple Explanation)

**TURN** (*Traversal Using Relays around NAT*) is a **backup relay server** for voice calls.

- **Normal call (no TURN needed):** Your phone and your friend's PC talk **directly to each other** (peer-to-peer). This is free, fast, and works great on the same Wi-Fi or open networks.
- **Blocked call (TURN needed):** Sometimes a router, office/college Wi-Fi, or **4G/5G mobile carrier firewall (strict NAT)** blocks two devices from connecting directly. The call rings and says "connecting", but **no audio comes through**.
- **How TURN fixes it:** Both devices send their encrypted audio through the TURN server in the middle, which forwards it to the other person—making calls work **~99% of the time** even across strict mobile data networks.
- **When you need it:** Only add TURN credentials (`TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL` in `packages/server/.env`) if you want reliable calling across **different networks (Wi-Fi ↔ 4G/5G)**. Cloudflare Calls TURN is a great option with generous free usage.
