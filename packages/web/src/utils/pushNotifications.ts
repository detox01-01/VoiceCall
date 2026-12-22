export type PushState = 'unsupported' | 'denied' | 'enabled' | 'disabled';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function getPushState(): Promise<PushState> {
  if (!isPushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    return sub ? 'enabled' : 'disabled';
  } catch {
    return 'disabled';
  }
}

export async function enablePushNotifications(serverUrl: string, authToken: string): Promise<{ ok: boolean; error?: string }> {
  if (!isPushSupported()) {
    return { ok: false, error: 'Push notifications are not supported on this browser.' };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, error: 'Notification permission was denied.' };
  }

  const baseUrl = serverUrl.replace(/\/+$/, '');
  const keyRes = await fetch(`${baseUrl}/api/push/public-key`);
  const keyData = (await keyRes.json()) as { ok?: boolean; publicKey?: string };
  if (!keyData.ok || !keyData.publicKey) {
    return { ok: false, error: 'Push notifications are not configured on the server yet.' };
  }

  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
    });
  }

  const saveRes = await fetch(`${baseUrl}/api/push/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ authToken, endpoint: sub.endpoint }),
  });
  const saveData = (await saveRes.json()) as { ok?: boolean; error?: string };
  if (!saveData.ok) {
    return { ok: false, error: saveData.error || 'Could not register call notifications.' };
  }

  return { ok: true };
}

export async function disablePushNotifications(serverUrl: string, authToken: string): Promise<void> {
  if (!isPushSupported()) return;
  const baseUrl = serverUrl.replace(/\/+$/, '');
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    const endpoint = sub?.endpoint;
    if (sub) await sub.unsubscribe();
    await fetch(`${baseUrl}/api/push/unsubscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ authToken, endpoint }),
    });
  } catch {
    // Ignore cleanup errors
  }
}
