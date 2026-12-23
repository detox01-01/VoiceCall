import {
  BookmarkPlus,
  Clock,
  Delete,
  Loader2,
  Pencil,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  RefreshCw,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatPhone, isValidPhone, normalizePhone, type LookupUserAck } from '@voicecall/sdk';
import type { SavedContact } from '../utils/contactsApi';

export interface RecentCall {
  phone: string;
  name: string;
  type: 'outgoing' | 'incoming' | 'missed' | 'conference';
  timestamp: number;
}

interface DialerViewProps {
  connected: boolean;
  selfPhone: string;
  contacts: SavedContact[];
  recentCalls: RecentCall[];
  onLookup: (phone: string) => Promise<LookupUserAck>;
  onCall: (phone: string, knownName?: string) => Promise<void>;
  onRefreshContacts: () => Promise<void>;
  onSaveContact: (phone: string, name: string) => Promise<void>;
  onDeleteContact: (phone: string) => Promise<void>;
}

type HomeTab = 'dial' | 'contacts' | 'recents';

function timeAgo(ts: number): string {
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

export function DialerView({
  connected,
  selfPhone,
  contacts,
  recentCalls,
  onLookup,
  onCall,
  onRefreshContacts,
  onSaveContact,
  onDeleteContact,
}: DialerViewProps) {
  const [tab, setTab] = useState<HomeTab>('dial');
  const [phone, setPhone] = useState('');
  const [checking, setChecking] = useState(false);
  const [calling, setCalling] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [status, setStatus] = useState<{
    checkedPhone: string;
    exists: boolean;
    online: boolean;
    name?: string;
  } | null>(null);

  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [editPhone, setEditPhone] = useState('');
  const [editName, setEditName] = useState('');
  const [savingContact, setSavingContact] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);

  const contactMap = new Map(contacts.map((c) => [c.phone, c]));

  // Automatically check online status when 10 digits are entered
  useEffect(() => {
    if (!connected || !isValidPhone(phone)) {
      if (!isValidPhone(phone)) setStatus(null);
      return;
    }
    if (phone === selfPhone) {
      setStatus({ checkedPhone: phone, exists: true, online: true, name: 'You' });
      return;
    }

    let cancelled = false;
    setChecking(true);
    const timer = setTimeout(async () => {
      try {
        const res = await onLookup(phone);
        if (!cancelled && res.ok) {
          const saved = contactMap.get(phone);
          setStatus({
            checkedPhone: phone,
            exists: Boolean(res.exists),
            online: Boolean(res.online),
            name: saved?.name ?? res.name ?? res.user?.displayName,
          });
        }
      } finally {
        if (!cancelled) setChecking(false);
      }
    }, 220);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [phone, connected, selfPhone, onLookup]);

  const handleCall = async (num = phone, knownName?: string) => {
    const cleaned = normalizePhone(num);
    if (!isValidPhone(cleaned) || cleaned === selfPhone) return;
    setCalling(true);
    try {
      const saved = contactMap.get(cleaned);
      await onCall(cleaned, saved?.name || knownName);
    } finally {
      setCalling(false);
    }
  };

  const openSaveModal = (prefillPhone = '', prefillName = '') => {
    setEditPhone(normalizePhone(prefillPhone));
    setEditName(prefillName);
    setContactError(null);
    setContactModalOpen(true);
  };

  const handleSaveContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactError(null);
    const cleaned = normalizePhone(editPhone);
    const trimmed = editName.trim();
    if (!isValidPhone(cleaned)) {
      setContactError('Enter a valid 10-digit number.');
      return;
    }
    if (cleaned === selfPhone) {
      setContactError('You cannot save your own number.');
      return;
    }
    if (!trimmed) {
      setContactError('Please enter a name.');
      return;
    }
    setSavingContact(true);
    try {
      await onSaveContact(cleaned, trimmed);
      setContactModalOpen(false);
    } catch (err) {
      setContactError(err instanceof Error ? err.message : 'Could not save contact.');
    } finally {
      setSavingContact(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshContacts();
    } finally {
      setRefreshing(false);
    }
  };

  const isSelf = phone === selfPhone;
  const isAlreadySaved = contactMap.has(phone);
  const canCall = connected && isValidPhone(phone) && !isSelf && !calling && (status?.online ?? true);

  return (
    <div className="space-y-4">
      {/* Navigation Tabs */}
      <nav className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-800/80 bg-slate-900/60 p-1.5">
        <TabButton active={tab === 'dial'} icon={<Phone className="h-3.5 w-3.5" />} label="Dial" onClick={() => setTab('dial')} />
        <TabButton
          active={tab === 'contacts'}
          icon={<Users className="h-3.5 w-3.5" />}
          label={`Contacts${contacts.length ? ` (${contacts.length})` : ''}`}
          onClick={() => {
            setTab('contacts');
            void handleRefresh();
          }}
        />
        <TabButton active={tab === 'recents'} icon={<Clock className="h-3.5 w-3.5" />} label="Recents" onClick={() => setTab('recents')} />
      </nav>

      {/* DIAL TAB */}
      {tab === 'dial' && (
        <section className="rounded-3xl border border-slate-800/80 bg-slate-900/65 p-5 sm:p-6 backdrop-blur-md">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (canCall) void handleCall(phone, status?.name);
            }}
          >
            <div className="flex items-center justify-between">
              <label htmlFor="dialer-number" className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Enter 10-Digit Number
              </label>
              <span className="font-mono text-xs text-slate-500">{phone.length}/10</span>
            </div>

            <div className="mt-3 flex items-center gap-2 rounded-2xl border border-slate-700/80 bg-slate-950/80 px-4 py-3.5 focus-within:border-emerald-500 focus-within:ring-2 focus-within:ring-emerald-500/20">
              <input
                id="dialer-number"
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(normalizePhone(e.target.value))}
                placeholder="98765 43210"
                maxLength={10}
                className="w-full bg-transparent text-center font-mono text-2xl font-semibold tracking-[0.14em] text-white placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-600 focus:outline-none"
              />
              {phone && (
                <button
                  type="button"
                  onClick={() => setPhone('')}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-800 hover:text-white active:scale-95"
                  aria-label="Clear number"
                >
                  <Delete className="h-5 w-5" />
                </button>
              )}
            </div>

            <div className="mt-3.5 flex min-h-[36px] flex-wrap items-center justify-center gap-2">
              {checking && (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Checking availability...
                </span>
              )}
              {!checking && status && (
                <>
                  <div
                    className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium ${
                      isSelf
                        ? 'border-slate-700 bg-slate-800/70 text-slate-300'
                        : status.online
                          ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                          : status.exists
                            ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                            : 'border-slate-700 bg-slate-950/70 text-slate-400'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        isSelf
                          ? 'bg-slate-400'
                          : status.online
                            ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                            : status.exists
                              ? 'bg-amber-400'
                              : 'bg-slate-600'
                      }`}
                    />
                    {isSelf
                      ? 'That is your own number'
                      : status.online
                        ? `${status.name || 'User'} · Online`
                        : status.exists
                          ? `${status.name || 'User'} · Offline`
                          : 'No account found with this number'}
                  </div>
                  {!isSelf && status.exists && !isAlreadySaved && (
                    <button
                      type="button"
                      onClick={() => openSaveModal(phone, status.name || '')}
                      className="inline-flex items-center gap-1 rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 transition hover:bg-cyan-500/20"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      Save
                    </button>
                  )}
                </>
              )}
              {!checking && !status && phone.length === 0 && (
                <span className="text-xs text-slate-500">Type a number to check if they&apos;re online</span>
              )}
              {!checking && !status && phone.length > 0 && phone.length < 10 && (
                <span className="text-xs text-slate-500">{10 - phone.length} more digit{10 - phone.length === 1 ? '' : 's'}</span>
              )}
            </div>

            {/* Recent Calls between number input and Call button */}
            {recentCalls.length > 0 && (
              <div className="mt-4 rounded-2xl border border-slate-800/80 bg-slate-950/50 p-2">
                <div className="mb-1.5 flex items-center gap-1.5 px-2 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  <Clock className="h-3 w-3" />
                  Recent Calls
                </div>
                <div className="max-h-44 space-y-1 overflow-y-auto pr-0.5">
                  {recentCalls.slice(0, 6).map((item) => {
                    const saved = contactMap.get(item.phone);
                    const displayName = saved?.name || item.name;
                    return (
                      <div
                        key={`dial-${item.phone}-${item.timestamp}`}
                        className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 transition hover:bg-slate-800/60"
                      >
                        <button
                          type="button"
                          onClick={() => setPhone(normalizePhone(item.phone))}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xs font-semibold text-slate-200">
                            {displayName.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-medium text-white">{displayName}</div>
                            <div className="flex items-center gap-1 text-[11px] text-slate-400">
                              {item.type === 'incoming' && <PhoneIncoming className="h-3 w-3 text-emerald-400" />}
                              {item.type === 'outgoing' && <PhoneOutgoing className="h-3 w-3 text-cyan-400" />}
                              {item.type === 'missed' && <PhoneMissed className="h-3 w-3 text-rose-400" />}
                              {item.type === 'conference' && <Users className="h-3 w-3 text-indigo-400" />}
                              <span className="font-mono">{formatPhone(item.phone)}</span>
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCall(item.phone, displayName)}
                          disabled={!connected}
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400 transition hover:bg-emerald-500 hover:text-slate-950 disabled:opacity-40 active:scale-95"
                          aria-label={`Call ${displayName}`}
                          title={`Call ${displayName}`}
                        >
                          <Phone className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={!canCall}
              className="mt-4 inline-flex h-14 w-full items-center justify-center gap-2.5 rounded-2xl bg-emerald-500 text-base font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none active:scale-[0.98]"
            >
              {calling ? <Loader2 className="h-5 w-5 animate-spin" /> : <Phone className="h-5 w-5" />}
              {calling ? 'Calling...' : status?.online && status.name && !isSelf ? `Call ${status.name}` : 'Call'}
            </button>
          </form>
        </section>
      )}

      {/* CONTACTS TAB */}
      {tab === 'contacts' && (
        <section className="rounded-3xl border border-slate-800/80 bg-slate-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Saved Contacts
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleRefresh}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-800 bg-slate-950/60 text-slate-400 hover:text-white"
                title="Refresh online status"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => openSaveModal('', '')}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>
          </div>

          {contacts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 py-10 text-center text-sm text-slate-400">
              No saved contacts yet. Tap <strong>Add</strong> to save a friend&apos;s 10-digit number.
            </div>
          ) : (
            <div className="space-y-1.5">
              {contacts.map((c) => (
                <div
                  key={c.phone}
                  className="flex items-center justify-between gap-2 rounded-2xl px-3 py-2.5 transition hover:bg-slate-800/60"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-800 text-sm font-semibold text-slate-100">
                      {c.name.slice(0, 2).toUpperCase()}
                      <span
                        className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-slate-900 ${
                          c.online ? 'bg-emerald-400' : 'bg-slate-500'
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-white">{c.name}</div>
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-mono text-slate-400">{formatPhone(c.phone)}</span>
                        <span className={c.online ? 'text-emerald-400' : 'text-slate-500'}>
                          · {c.online ? 'Online' : 'Offline'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openSaveModal(c.phone, c.name)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-700 hover:text-white"
                      aria-label={`Edit ${c.name}`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteContact(c.phone)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                      aria-label={`Delete ${c.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCall(c.phone, c.name)}
                      disabled={!connected}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400 transition hover:bg-emerald-500 hover:text-slate-950 disabled:opacity-40 active:scale-95"
                      aria-label={`Call ${c.name}`}
                    >
                      <Phone className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* RECENTS TAB */}
      {tab === 'recents' && (
        <section className="rounded-3xl border border-slate-800/80 bg-slate-900/60 p-4">
          <div className="mb-3 px-1 text-xs font-medium uppercase tracking-wider text-slate-400">
            Recent Calls
          </div>
          {recentCalls.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-800 py-10 text-center text-sm text-slate-400">
              No recent calls yet.
            </div>
          ) : (
            <div className="space-y-1.5">
              {recentCalls.map((item) => {
                const saved = contactMap.get(item.phone);
                const displayName = saved?.name || item.name;
                return (
                  <div
                    key={`${item.phone}-${item.timestamp}`}
                    className="flex items-center justify-between gap-2 rounded-2xl px-3 py-2.5 transition hover:bg-slate-800/60"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-800 text-sm font-semibold text-slate-200">
                        {displayName.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-white">{displayName}</div>
                        <div className="flex items-center gap-1.5 text-xs text-slate-400">
                          {item.type === 'incoming' && <PhoneIncoming className="h-3 w-3 text-emerald-400" />}
                          {item.type === 'outgoing' && <PhoneOutgoing className="h-3 w-3 text-cyan-400" />}
                          {item.type === 'missed' && <PhoneMissed className="h-3 w-3 text-rose-400" />}
                          {item.type === 'conference' && <Users className="h-3 w-3 text-indigo-400" />}
                          <span className="font-mono">{formatPhone(item.phone)}</span>
                          <span className="text-slate-600">•</span>
                          <span>{timeAgo(item.timestamp)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {!saved && (
                        <button
                          type="button"
                          onClick={() => openSaveModal(item.phone, item.name === formatPhone(item.phone) ? '' : item.name)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-cyan-400 hover:bg-cyan-500/15"
                          title="Save to contacts"
                        >
                          <BookmarkPlus className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleCall(item.phone, displayName)}
                        disabled={!connected}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400 transition hover:bg-emerald-500 hover:text-slate-950 disabled:opacity-40 active:scale-95"
                        aria-label={`Call ${displayName}`}
                      >
                        <Phone className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Save / Edit Contact Modal */}
      {contactModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-4 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-sm rounded-3xl border border-slate-700/80 bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white">Save Contact</h3>
              <button
                type="button"
                onClick={() => setContactModalOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveContactSubmit} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Friend's name"
                  maxLength={32}
                  autoFocus
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-400">10-Digit Number</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={editPhone}
                  onChange={(e) => setEditPhone(normalizePhone(e.target.value))}
                  placeholder="9876543210"
                  maxLength={10}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 font-mono text-base tracking-[0.12em] text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              {contactError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {contactError}
                </div>
              )}
              <button
                type="submit"
                disabled={savingContact}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {savingContact && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Contact
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function TabButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-semibold transition ${
        active ? 'bg-slate-800 text-white shadow-sm' : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-200'
      }`}
    >
      {icon}
      <span className="truncate">{label}</span>
    </button>
  );
}
