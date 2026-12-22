# Integrating VoiceCall Into Future Web Games

You now have **3 ready-to-use formats** from the exact same codebase:

| Format | File | Best For |
| :--- | :--- | :--- |
| **1-Line Floating Widget** | `voicecall-embed.js` | Any HTML/JS, Phaser, Three.js, React, or game where you want instant Call-by-ID + Squad UI with zero UI coding |
| **Single-File Headless SDK** | `voicecall-sdk.js` | Custom in-game voice HUD, Phaser, Three.js, Unity WebGL, Godot HTML5, or plain JS |
| **TypeScript / npm Package** | `@voicecall/sdk` | React / Vite / Next.js / TypeScript game projects |

Both standalone bundles are built into:
- `packages/sdk/dist/voicecall-sdk.js` & `packages/sdk/dist/voicecall-embed.js`
- `packages/web/public/voicecall-sdk.js` & `packages/web/public/voicecall-embed.js` (served automatically at `/voicecall-sdk.js` and `/voicecall-embed.js`)

---

## Option 1: 1-Line Floating Widget (`voicecall-embed.js`)

Paste **one script tag** into any future web game:

```html
<script
  src="https://YOUR-VOICE-SITE/voicecall-embed.js"
  data-server="https://YOUR-SIGNALING-SERVER"
  data-game-id="my-future-game"
  data-position="bottom-right"
></script>
```

### Supported `data-*` Attributes
| Attribute | Default | Description |
| :--- | :--- | :--- |
| `data-server` | current origin | Signaling server URL (omit when hosted on same domain / `ngrok`) |
| `data-game-id` | `embedded-game` | Name tag/namespace for this game |
| `data-user-id` | auto-saved short ID | Optional fixed User ID from your game |
| `data-name` | `Player-XXX` | Optional display name |
| `data-room` | *(none)* | Pre-fill a squad room code |
| `data-position` | `bottom-right` | `bottom-right`, `bottom-left`, `top-right`, `top-left` |
| `data-open` | `false` | Set `true` to start expanded |

### Access Proximity Voice While Using the Widget
The widget uses **Shadow DOM** (so your game's CSS can't break it) and exposes its underlying `VoiceClient` at `window.__voiceCallEmbed.client`:

```js
// Inside your game loop:
const volume = Math.max(0, 1 - distance / 500);
window.__voiceCallEmbed?.client.setPeerVolume(otherPlayerId, volume);
```

Or initialize programmatically without `data-*` attributes:

```html
<script src="https://YOUR-VOICE-SITE/voicecall-embed.js"></script>
<script>
  const widget = VoiceCallEmbed.init({
    serverUrl: 'https://YOUR-SIGNALING-SERVER',
    gameId: 'racing-game',
    displayName: 'Arjun',
    position: 'top-right',
  });
</script>
```

---

## Option 2: Single-File Headless SDK (`voicecall-sdk.js`)

Use this when you want to build **your own custom in-game UI**:

```html
<script src="https://YOUR-VOICE-SITE/voicecall-sdk.js"></script>
<script>
  (async () => {
    const voice = new VoiceCall.VoiceClient({
      serverUrl: 'https://YOUR-SIGNALING-SERVER',
      displayName: 'Arjun',
      gameId: 'space-brawlers',
    });

    const me = await voice.connect();
    console.log('My Voice ID:', me.userId);

    voice.on('incomingCall', ({ from, accept, decline }) => {
      // Show your custom game popup
    });

    voice.on('participantSpeaking', ({ userId, isSpeaking, level }) => {
      // Light up player avatar / nametag in-game
    });

    await voice.joinRoom('MATCH-101');
  })();
</script>
```

---

## Option 3: TypeScript / npm Import (`@voicecall/sdk`)

```ts
import { VoiceClient } from '@voicecall/sdk';

const voice = new VoiceClient({
  serverUrl: 'https://YOUR-SIGNALING-SERVER',
  userId: player.id,
  displayName: player.name,
  gameId: 'space-brawlers',
});

await voice.connect();
await voice.joinRoom(`MATCH-${matchId}`);

// Proximity voice
voice.setPeerVolume(other.id, Math.max(0, 1 - distance / 500));
```

## Rebuild Both Single-File Bundles Anytime

```powershell
cd C:\Users\unnia\Downloads\VoiceCall
npm run build:sdk
```

## Mobile Browser Tip

Call `await voice.unlockAudio()` inside a user tap/click handler (like **Play** or **Join Match**) so iOS Safari and Android Chrome allow audio playback.
