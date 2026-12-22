/**
 * Mobile call keep-alive helpers:
 * - Screen Wake Lock API: prevents screen from auto-locking while idle on a call
 * - Media Session API: tells mobile OS (Android/iOS) an active call is running so
 *   audio keeps playing when the screen turns off or gets locked, and exposes
 *   lock-screen Hang Up controls.
 */

let wakeLockSentinel: WakeLockSentinel | null = null;
let keepAliveActive = false;

export async function acquireWakeLock(): Promise<void> {
  if (!keepAliveActive) return;
  if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
  if (wakeLockSentinel && !wakeLockSentinel.released) return;

  try {
    wakeLockSentinel = await navigator.wakeLock.request('screen');
    wakeLockSentinel.addEventListener('release', () => {
      wakeLockSentinel = null;
    });
  } catch {
    // Browser/battery saver may decline wake lock
  }
}

export async function releaseWakeLock(): Promise<void> {
  if (!wakeLockSentinel) return;
  try {
    await wakeLockSentinel.release();
  } catch {
    // Ignore
  }
  wakeLockSentinel = null;
}

export function startCallKeepAlive(title: string, onEndCall: () => void): void {
  keepAliveActive = true;
  void acquireWakeLock();

  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist: 'VoiceCall Active Call',
        artwork: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      });
      navigator.mediaSession.playbackState = 'playing';
      navigator.mediaSession.setActionHandler('pause', onEndCall);
      navigator.mediaSession.setActionHandler('stop', onEndCall);
    } catch {
      // Some older browsers ignore mediaSession handlers
    }
  }
}

export function updateCallKeepAliveTitle(title: string): void {
  if (!keepAliveActive || !('mediaSession' in navigator)) return;
  try {
    if (navigator.mediaSession.metadata) {
      navigator.mediaSession.metadata.title = title;
    }
  } catch {
    // Ignore
  }
}

export function stopCallKeepAlive(): void {
  keepAliveActive = false;
  void releaseWakeLock();

  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.playbackState = 'none';
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.setActionHandler('pause', null);
      navigator.mediaSession.setActionHandler('stop', null);
    } catch {
      // Ignore
    }
  }
}
