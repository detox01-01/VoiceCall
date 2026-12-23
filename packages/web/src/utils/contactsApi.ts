export interface SavedContact {
  phone: string;
  name: string;
  accountName?: string;
  online?: boolean;
  exists?: boolean;
  createdAt?: number;
}

const CACHE_PREFIX = 'voicecall_contacts_';

export function loadCachedContacts(ownerPhone: string): SavedContact[] {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${ownerPhone}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedContact[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCachedContacts(ownerPhone: string, contacts: SavedContact[]): void {
  try {
    localStorage.setItem(`${CACHE_PREFIX}${ownerPhone}`, JSON.stringify(contacts));
  } catch {
    // Ignore storage error
  }
}

export async function fetchContacts(
  serverUrl: string,
  authToken: string,
): Promise<{ ok: boolean; contacts?: SavedContact[]; error?: string }> {
  const base = serverUrl.replace(/\/+$/, '');
  const res = await fetch(`${base}/api/contacts/list`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ authToken }),
  });
  return (await res.json()) as { ok: boolean; contacts?: SavedContact[]; error?: string };
}

export async function saveContact(
  serverUrl: string,
  authToken: string,
  phone: string,
  name: string,
): Promise<{ ok: boolean; error?: string }> {
  const base = serverUrl.replace(/\/+$/, '');
  const res = await fetch(`${base}/api/contacts/save`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ authToken, phone, name }),
  });
  return (await res.json()) as { ok: boolean; error?: string };
}

export async function deleteContact(
  serverUrl: string,
  authToken: string,
  phone: string,
): Promise<{ ok: boolean; error?: string }> {
  const base = serverUrl.replace(/\/+$/, '');
  const res = await fetch(`${base}/api/contacts/delete`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ authToken, phone }),
  });
  return (await res.json()) as { ok: boolean; error?: string };
}
