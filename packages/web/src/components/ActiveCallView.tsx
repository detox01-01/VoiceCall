import {
  Headphones,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  formatPhone,
  isValidPhone,
  normalizePhone,
  type LookupUserAck,
  type ParticipantState,
  type PeerInfo,
  type SessionMode,
} from '@voicecall/sdk';
import type { SavedContact } from '../utils/contactsApi';
import type { RecentCall } from './DialerView';

interface ActiveCallViewProps {
  mode: SessionMode;
  selfUser: PeerInfo;
  remotePeer: PeerInfo | null;
  participants: ParticipantState[];
  contacts: SavedContact[];
  recentCalls: RecentCall[];
  muted: boolean;
  deafened: boolean;
  pushToTalk: boolean;
  pttActive: boolean;
  localSpeaking: boolean;
  toast: string | null;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onPttDown: () => void;
  onPttUp: () => void;
  onLeave: () => void;
  onLookup: (phone: string) => Promise<LookupUserAck>;
  onAddPerson: (phone: string) => Promise<void>;
  onPeerVolumeChange: (userId: string, volume: number) => void;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatConnectionLabel(state: RTCPeerConnectionState): { label: string; color: string } {
  switch (state) {
    case 'connected':
      return { label: 'Connected', color: 'text-emerald-400' };
    case 'connecting':
    case 'new':
      return { label: 'Connecting...', color: 'text-amber-400' };
    case 'disconnected':
      return { label: 'Reconnecting...', color: 'text-amber-400' };
    case 'failed':
      return { label: 'Connection failed', color: 'text-rose-400' };
    default:
      return { label: 'Closed', color: 'text-slate-500' };
  }
}

export function ActiveCallView({
  mode,
  selfUser,
  remotePeer,
  participants,
  contacts,
  recentCalls,
  muted,
  deafened,
  pushToTalk,
  pttActive,
  localSpeaking,
  toast,
  onToggleMute,
  onToggleDeafen,
  onPttDown,
  onPttUp,
  onLeave,
  onLookup,
  onAddPerson,
  onPeerVolumeChange,
}: ActiveCallViewProps) {
  const [elapsed, setElapsed] = useState(0);
  const [addOpen, setAddOpen] = useState(false);
  const [addPhone, setAddPhone] = useState('');
  const [checking, setChecking] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [addStatus, setAddStatus] = useState<{ exists: boolean; online: boolean; name?: string } | null>(null);
  const [addTab, setAddTab] = useState<'contacts' | 'recents'>('contacts');

  const inCallPhones = new Set([selfUser.userId, ...participants.map((p) => p.userId)]);
  const availableContacts = contacts.filter((c) => !inCallPhones.has(c.phone));
  const seenRecent = new Set<string>();
  const availableRecents = recentCalls.filter((r) => {
    if (inCallPhones.has(r.phone) || seenRecent.has(r.phone)) return false;
    seenRecent.add(r.phone);
    return true;
  });

  const handleQuickAdd = async (targetPhone: string) => {
    setAddError(null);
    setInviting(true);
    try {
      await onAddPerson(targetPhone);
      setAddOpen(false);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Could not invite user.');
    } finally {
      setInviting(false);
    }
  };

  const isConference = participants.length > 1;
  const anyConnected = participants.some((p) => p.connectionState === 'connected');

  useEffect(() => {
    if (mode !== 'call' || !anyConnected) {
      setElapsed(0);
      return;
    }
    const start = Date.now();
    const timer = setInterval(() => {
      setElapsed(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => clearInterval(timer);
  }, [mode, anyConnected]);

  useEffect(() => {
    if (!addOpen || !isValidPhone(addPhone)) {
      if (!isValidPhone(addPhone)) setAddStatus(null);
      return;
    }
    let cancelled = false;
    setChecking(true);
    setAddError(null);
    const t = setTimeout(async () => {
      try {
        const res = await onLookup(addPhone);
        if (!cancelled && res.ok) {
          setAddStatus({ exists: Boolean(res.exists), online: Boolean(res.online), name: res.name });
        }
      } finally {
        if (!cancelled) setChecking(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [addOpen, addPhone, onLookup]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    if (!isValidPhone(addPhone)) {
      setAddError('Enter a valid 10-digit number.');
      return;
    }
    setInviting(true);
    try {
      await onAddPerson(addPhone);
      setAddPhone('');
      setAddStatus(null);
      setAddOpen(false);
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Could not invite user.');
    } finally {
      setInviting(false);
    }
  };

  const primaryPeer = participants[0] ?? remotePeer;
  const statusInfo =
    mode === 'calling'
      ? { label: 'Ringing...', color: 'text-cyan-300' }
      : isConference
        ? { label: `${participants.length + 1} people in conference`, color: 'text-emerald-400' }
        : primaryPeer && 'connectionState' in primaryPeer
          ? formatConnectionLabel(primaryPeer.connectionState)
          : { label: 'Connecting...', color: 'text-amber-400' };

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between bg-[#060911] px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      {/* Top Status */}
      <div className="mx-auto w-full max-w-md text-center">
        {toast && (
          <div className="animate-fade-in mb-3 inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-4 py-1.5 text-xs font-medium text-emerald-200">
            <Users className="h-3.5 w-3.5" />
            {toast}
          </div>
        )}
        <div className="text-xs font-medium uppercase tracking-widest text-slate-500">
          {isConference ? 'Conference Call' : 'Voice Call'}
        </div>
        <h2 className="mt-1 text-2xl font-bold tracking-tight text-white">
          {isConference
            ? `${participants.length + 1} Participants`
            : primaryPeer?.displayName || 'Calling...'}
        </h2>
        {!isConference && primaryPeer && (
          <div className="mt-0.5 font-mono text-sm text-slate-400">
            {formatPhone(primaryPeer.userId)}
          </div>
        )}
        <div className={`mt-2 inline-flex items-center gap-2 text-sm font-medium ${statusInfo.color}`}>
          <span
            className={`h-2 w-2 rounded-full ${
              anyConnected ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-current animate-pulse'
            }`}
          />
          <span>{statusInfo.label}</span>
          {anyConnected && <span className="font-mono text-slate-300">· {formatDuration(elapsed)}</span>}
        </div>
      </div>

      {/* Center Participant Stage */}
      <div className="mx-auto my-6 w-full max-w-md flex-1 overflow-y-auto px-1">
        {mode === 'calling' && !isConference ? (
          <div className="flex h-full flex-col items-center justify-center">
            <div className="flex h-28 w-28 items-center justify-center rounded-full bg-gradient-to-br from-cyan-500/20 to-emerald-500/20 text-3xl font-bold text-white ring-4 ring-cyan-500/30 animate-pulse">
              {(primaryPeer?.displayName || '?').slice(0, 2).toUpperCase()}
            </div>
            <p className="mt-5 text-sm text-slate-400">Waiting for answer...</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {/* Remote participants */}
            {participants.map((peer) => {
              const cState = formatConnectionLabel(peer.connectionState);
              return (
                <div
                  key={peer.userId}
                  className={`rounded-2xl border bg-slate-900/75 p-4 transition ${
                    peer.isSpeaking && !peer.muted
                      ? 'border-emerald-400 shadow-[0_0_24px_-8px_rgba(52,211,153,0.65)]'
                      : 'border-slate-800/90'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-bold transition ${
                          peer.isSpeaking && !peer.muted
                            ? 'bg-emerald-500 text-slate-950 ring-4 ring-emerald-500/25'
                            : 'bg-slate-800 text-slate-100'
                        }`}
                      >
                        {peer.displayName.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-white">{peer.displayName}</div>
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="font-mono text-slate-400">{formatPhone(peer.userId)}</span>
                          <span className="text-slate-600">•</span>
                          <span className={cState.color}>{cState.label}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {peer.muted && (
                        <span className="rounded-lg bg-rose-500/15 p-1.5 text-rose-400" title="Muted">
                          <MicOff className="h-4 w-4" />
                        </span>
                      )}
                      {peer.deafened && (
                        <span className="rounded-lg bg-amber-500/15 p-1.5 text-amber-400" title="Deafened">
                          <VolumeX className="h-4 w-4" />
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="mt-3 flex items-center gap-2.5">
                    <Volume2 className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={peer.volume}
                      onChange={(e) => onPeerVolumeChange(peer.userId, Number(e.target.value))}
                      className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-700 accent-emerald-400"
                      aria-label={`Volume for ${peer.displayName}`}
                    />
                    <span className="w-9 text-right text-[11px] text-slate-400">
                      {Math.round(peer.volume * 100)}%
                    </span>
                  </div>
                </div>
              );
            })}

            {/* Self row */}
            <div
              className={`rounded-2xl border bg-slate-900/50 p-3.5 transition ${
                localSpeaking && !muted
                  ? 'border-emerald-400/80 shadow-[0_0_20px_-8px_rgba(52,211,153,0.55)]'
                  : 'border-slate-800/70'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-full text-xs font-bold ${
                      localSpeaking && !muted ? 'bg-emerald-500 text-slate-950' : 'bg-cyan-500/20 text-cyan-200'
                    }`}
                  >
                    {selfUser.displayName.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-sm font-medium text-white">
                      {selfUser.displayName} <span className="text-xs text-slate-400">(You)</span>
                    </div>
                    <div className="font-mono text-xs text-slate-500">{formatPhone(selfUser.userId)}</div>
                  </div>
                </div>
                {muted && <MicOff className="h-4 w-4 text-rose-400" />}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="mx-auto w-full max-w-md">
        <div className="grid grid-cols-4 gap-3 rounded-3xl border border-slate-800/80 bg-slate-900/85 p-3.5 backdrop-blur-xl">
          {pushToTalk ? (
            <button
              type="button"
              onPointerDown={onPttDown}
              onPointerUp={onPttUp}
              onPointerLeave={onPttUp}
              onPointerCancel={onPttUp}
              className="flex flex-col items-center gap-1.5 select-none"
            >
              <span
                className={`flex h-14 w-14 items-center justify-center rounded-full transition ${
                  pttActive ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30' : 'bg-slate-800 text-white'
                }`}
              >
                <Radio className="h-6 w-6" />
              </span>
              <span className="text-[11px] font-medium text-slate-300">{pttActive ? 'Talking' : 'Hold'}</span>
            </button>
          ) : (
            <ControlButton
              active={muted}
              activeClass="bg-white text-slate-950"
              icon={muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
              label={muted ? 'Unmute' : 'Mute'}
              onClick={onToggleMute}
            />
          )}

          <ControlButton
            active={deafened}
            activeClass="bg-amber-400 text-slate-950"
            icon={deafened ? <VolumeX className="h-6 w-6" /> : <Headphones className="h-6 w-6" />}
            label={deafened ? 'Muted All' : 'Speaker'}
            onClick={onToggleDeafen}
          />

          <ControlButton
            active={false}
            activeClass=""
            icon={<UserPlus className="h-6 w-6" />}
            label="Add"
            onClick={() => {
              setAddError(null);
              setAddOpen(true);
            }}
          />

          <button
            type="button"
            onClick={onLeave}
            className="flex flex-col items-center gap-1.5 active:scale-95"
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg shadow-rose-600/30 transition hover:bg-rose-500">
              <PhoneOff className="h-6 w-6" />
            </span>
            <span className="text-[11px] font-medium text-rose-300">End</span>
          </button>
        </div>
      </div>

      {/* Add Person to Conference Sheet */}
      {addOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-4 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-sm rounded-3xl border border-slate-700/80 bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-white">Add Person to Call</h3>
                <p className="text-xs text-slate-400">Everyone in this call will be notified when they join.</p>
              </div>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleInvite} className="mt-4 space-y-3">
              <input
                type="tel"
                inputMode="numeric"
                value={addPhone}
                onChange={(e) => {
                  setAddPhone(normalizePhone(e.target.value));
                  setAddError(null);
                }}
                placeholder="10-digit number"
                maxLength={10}
                autoFocus
                className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-4 py-3 text-center font-mono text-lg tracking-[0.15em] text-white placeholder:tracking-normal placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none"
              />

              {checking && (
                <div className="flex items-center justify-center gap-1.5 text-xs text-slate-400">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Checking...
                </div>
              )}

              {!checking && addStatus && (
                <div
                  className={`rounded-xl border px-3 py-2 text-center text-xs font-medium ${
                    addStatus.online
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-slate-700 bg-slate-950/60 text-slate-400'
                  }`}
                >
                  {addStatus.online
                    ? `${addStatus.name || 'User'} · Online`
                    : addStatus.exists
                      ? `${addStatus.name || 'User'} · Offline`
                      : 'No account found with this number'}
                </div>
              )}

              {addError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {addError}
                </div>
              )}

              <button
                type="submit"
                disabled={inviting || addPhone.length !== 10 || (addStatus ? !addStatus.online : false)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {inviting ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
                Ring & Add to Call
              </button>
            </form>

            {/* Quick Pick from Saved Contacts / Recent Calls */}
            <div className="mt-4 border-t border-slate-800 pt-3">
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-950/70 p-1">
                <button
                  type="button"
                  onClick={() => setAddTab('contacts')}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    addTab === 'contacts' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Contacts ({availableContacts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setAddTab('recents')}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    addTab === 'recents' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Recents ({availableRecents.length})
                </button>
              </div>

              <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
                {addTab === 'contacts' &&
                  (availableContacts.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-500">
                      No other saved contacts available.
                    </div>
                  ) : (
                    availableContacts.map((c) => (
                      <div
                        key={c.phone}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/70 bg-slate-950/50 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-white">{c.name}</div>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                            <span className="font-mono">{formatPhone(c.phone)}</span>
                            <span className={c.online ? 'text-emerald-400' : 'text-slate-500'}>
                              · {c.online ? 'Online' : 'Offline'}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={inviting}
                          onClick={() => void handleQuickAdd(c.phone)}
                          className="shrink-0 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500 hover:text-slate-950 disabled:opacity-40"
                        >
                          Add
                        </button>
                      </div>
                    ))
                  ))}

                {addTab === 'recents' &&
                  (availableRecents.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-500">
                      No other recent callers available.
                    </div>
                  ) : (
                    availableRecents.map((r) => (
                      <div
                        key={r.phone}
                        className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/70 bg-slate-950/50 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-white">{r.name}</div>
                          <div className="font-mono text-[11px] text-slate-400">{formatPhone(r.phone)}</div>
                        </div>
                        <button
                          type="button"
                          disabled={inviting}
                          onClick={() => void handleQuickAdd(r.phone)}
                          className="shrink-0 rounded-lg bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500 hover:text-slate-950 disabled:opacity-40"
                        >
                          Add
                        </button>
                      </div>
                    ))
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ControlButton({
  active,
  activeClass,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  activeClass: string;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="flex flex-col items-center gap-1.5 active:scale-95">
      <span
        className={`flex h-14 w-14 items-center justify-center rounded-full transition ${
          active ? activeClass : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
        }`}
      >
        {icon}
      </span>
      <span className="text-[11px] font-medium text-slate-300">{label}</span>
    </button>
  );
}
