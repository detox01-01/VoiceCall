import { Check, Copy, LogIn, MicOff, Plus, Users, Volume2, VolumeX } from 'lucide-react';
import { useState } from 'react';
import {
  generateRoomCode,
  normalizeId,
  type ParticipantState,
  type PeerInfo,
  type SessionMode,
} from '@voicecall/sdk';

interface SquadRoomProps {
  initialRoomCode: string;
  sessionMode: SessionMode;
  activeRoomId: string | null;
  selfUser: PeerInfo | null;
  selfMuted: boolean;
  selfDeafened: boolean;
  localSpeaking: boolean;
  participants: ParticipantState[];
  connected: boolean;
  onJoinRoom: (roomId: string) => Promise<void>;
  onPeerVolumeChange: (userId: string, volume: number) => void;
}

export function SquadRoom({
  initialRoomCode,
  sessionMode,
  activeRoomId,
  selfUser,
  selfMuted,
  selfDeafened,
  localSpeaking,
  participants,
  connected,
  onJoinRoom,
  onPeerVolumeChange,
}: SquadRoomProps) {
  const [roomInput, setRoomInput] = useState(initialRoomCode);
  const [copiedLink, setCopiedLink] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleJoin = async (code: string) => {
    const normalized = normalizeId(code);
    if (!normalized) return;
    setBusy(true);
    try {
      await onJoinRoom(normalized);
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async () => {
    const code = generateRoomCode();
    setRoomInput(code);
    await handleJoin(code);
  };

  const copyRoomLink = async () => {
    if (!activeRoomId) return;
    const url = `${window.location.origin}/?room=${encodeURIComponent(activeRoomId)}`;
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  if (sessionMode === 'room' && activeRoomId) {
    return (
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-500/30 bg-slate-900/80 p-4">
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wider text-indigo-300">
              Active Squad Room
            </div>
            <div className="font-mono text-xl font-bold tracking-wider text-white">
              {activeRoomId}
            </div>
          </div>
          <button
            onClick={copyRoomLink}
            className="inline-flex items-center gap-2 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3.5 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/25 active:scale-95"
          >
            {copiedLink ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
            {copiedLink ? 'Invite Link Copied' : 'Copy Invite Link'}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* Self card */}
          {selfUser && (
            <div
              className={`rounded-2xl border bg-slate-900/70 p-4 transition ${
                localSpeaking && !selfMuted
                  ? 'border-emerald-400 shadow-[0_0_20px_-6px_rgba(52,211,153,0.6)]'
                  : 'border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-full text-sm font-bold ${
                      localSpeaking && !selfMuted
                        ? 'bg-emerald-500 text-slate-950 ring-4 ring-emerald-500/25'
                        : 'bg-cyan-600/25 text-cyan-200'
                    }`}
                  >
                    {selfUser.displayName.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white">
                      {selfUser.displayName} <span className="text-xs font-normal text-slate-400">(You)</span>
                    </div>
                    <div className="font-mono text-xs text-slate-400">{selfUser.userId}</div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {selfMuted && (
                    <span className="rounded-lg bg-rose-500/15 p-1.5 text-rose-400" title="Muted">
                      <MicOff className="h-4 w-4" />
                    </span>
                  )}
                  {selfDeafened && (
                    <span className="rounded-lg bg-amber-500/15 p-1.5 text-amber-400" title="Deafened">
                      <VolumeX className="h-4 w-4" />
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Remote participants */}
          {participants.map((peer) => (
            <div
              key={peer.userId}
              className={`rounded-2xl border bg-slate-900/70 p-4 transition ${
                peer.isSpeaking && !peer.muted
                  ? 'border-emerald-400 shadow-[0_0_20px_-6px_rgba(52,211,153,0.6)]'
                  : 'border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-full text-sm font-bold ${
                      peer.isSpeaking && !peer.muted
                        ? 'bg-emerald-500 text-slate-950 ring-4 ring-emerald-500/25'
                        : 'bg-indigo-600/25 text-indigo-200'
                    }`}
                  >
                    {peer.displayName.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-white">{peer.displayName}</div>
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono">{peer.userId}</span>
                      <span className="text-slate-600">•</span>
                      <span className={peer.connectionState === 'connected' ? 'text-emerald-400' : 'text-amber-400'}>
                        {peer.connectionState}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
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
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-slate-700 accent-cyan-400"
                  aria-label={`Volume for ${peer.displayName}`}
                />
                <span className="w-9 text-right text-[11px] text-slate-400">
                  {Math.round(peer.volume * 100)}%
                </span>
              </div>
            </div>
          ))}
        </div>

        {participants.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/30 p-6 text-center text-sm text-slate-400">
            <Users className="mx-auto mb-2 h-6 w-6 text-slate-500" />
            Waiting for squadmates to join. Share room code{' '}
            <strong className="font-mono text-white">{activeRoomId}</strong> or send the invite link!
          </div>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 sm:p-6">
      <h2 className="text-base font-semibold text-white">Squad / Conference Room</h2>
      <p className="mt-1 text-sm text-slate-400">
        Create a new room or enter a room code to talk with multiple players at once.
      </p>

      <div className="mt-5 space-y-3">
        <button
          onClick={handleCreate}
          disabled={!connected || busy}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.99]"
        >
          <Plus className="h-4 w-4" />
          Create New Squad Room
        </button>

        <div className="relative py-1 text-center text-xs uppercase tracking-wider text-slate-500">
          or join existing
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleJoin(roomInput);
          }}
          className="flex flex-col gap-2.5 sm:flex-row"
        >
          <input
            type="text"
            value={roomInput}
            onChange={(e) => setRoomInput(e.target.value.toUpperCase())}
            placeholder="e.g. SQUAD-4821"
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950/80 px-4 py-3 font-mono text-base tracking-wider text-white placeholder:text-slate-600 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            autoComplete="off"
            autoCapitalize="characters"
          />
          <button
            type="submit"
            disabled={!connected || !roomInput.trim() || busy}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-5 py-3 text-sm font-semibold text-white transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <LogIn className="h-4 w-4" />
            Join Room
          </button>
        </form>
      </div>
    </section>
  );
}
