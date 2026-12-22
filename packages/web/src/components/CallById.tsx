import { Phone, Search, UserCheck, UserX } from 'lucide-react';
import { useState } from 'react';
import { normalizeId, type PeerInfo, type SessionMode } from '@voicecall/sdk';

interface CallByIdProps {
  initialTargetId: string;
  sessionMode: SessionMode;
  remotePeer: PeerInfo | null;
  connected: boolean;
  onCall: (targetId: string) => Promise<void>;
  onLookup: (targetId: string) => Promise<{ online: boolean; user?: PeerInfo }>;
  onCancel: () => void;
}

export function CallById({
  initialTargetId,
  sessionMode,
  remotePeer,
  connected,
  onCall,
  onLookup,
  onCancel,
}: CallByIdProps) {
  const [targetId, setTargetId] = useState(initialTargetId);
  const [lookupResult, setLookupResult] = useState<{ online: boolean; user?: PeerInfo; checkedId: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const handleLookup = async () => {
    const id = normalizeId(targetId);
    if (!id) return;
    setBusy(true);
    try {
      const res = await onLookup(id);
      setLookupResult({ ...res, checkedId: id });
    } finally {
      setBusy(false);
    }
  };

  const handleCall = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = normalizeId(targetId);
    if (!id) return;
    setBusy(true);
    try {
      await onCall(id);
    } finally {
      setBusy(false);
    }
  };

  if (sessionMode === 'calling') {
    return (
      <section className="rounded-2xl border border-cyan-500/30 bg-slate-900/80 p-8 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-cyan-500/15 ring-4 ring-cyan-500/20">
          <Phone className="h-7 w-7 animate-pulse text-cyan-300" />
        </div>
        <h2 className="text-xl font-semibold text-white">Calling {normalizeId(targetId)}...</h2>
        <p className="mt-1 text-sm text-slate-400">Waiting for them to answer</p>
        <button
          onClick={onCancel}
          className="mt-6 rounded-xl bg-rose-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-500 active:scale-95"
        >
          Cancel Call
        </button>
      </section>
    );
  }

  if (sessionMode === 'call' && remotePeer) {
    return (
      <section className="rounded-2xl border border-emerald-500/30 bg-slate-900/80 p-8 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 ring-4 ring-emerald-500/25">
          <Phone className="h-7 w-7 text-emerald-300" />
        </div>
        <h2 className="text-xl font-semibold text-white">Connected with {remotePeer.displayName}</h2>
        <p className="mt-1 font-mono text-sm text-emerald-300">{remotePeer.userId}</p>
        <p className="mt-3 text-xs text-slate-400">Use the bar below to mute, deafen, or hang up.</p>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-800/80 bg-slate-900/60 p-5 sm:p-6">
      <h2 className="text-base font-semibold text-white">Direct 1-on-1 Call</h2>
      <p className="mt-1 text-sm text-slate-400">
        Enter a friend&apos;s User ID to ring them directly over the internet.
      </p>

      <form onSubmit={handleCall} className="mt-5 space-y-3">
        <div>
          <label htmlFor="target-id" className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-400">
            Friend&apos;s User ID
          </label>
          <input
            id="target-id"
            type="text"
            value={targetId}
            onChange={(e) => {
              setTargetId(e.target.value.toUpperCase());
              setLookupResult(null);
            }}
            placeholder="e.g. A7K9-M2P4"
            className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-4 py-3 font-mono text-base tracking-wider text-white placeholder:text-slate-600 focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
            autoComplete="off"
            autoCapitalize="characters"
          />
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <button
            type="submit"
            disabled={!connected || !targetId.trim() || busy}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-cyan-500/20 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50 active:scale-[0.99]"
          >
            <Phone className="h-4 w-4" />
            Call Now
          </button>
          <button
            type="button"
            onClick={handleLookup}
            disabled={!connected || !targetId.trim() || busy}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm font-medium text-slate-200 transition hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Search className="h-4 w-4" />
            Check Status
          </button>
        </div>
      </form>

      {lookupResult && (
        <div
          className={`mt-4 flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm ${
            lookupResult.online
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-slate-700 bg-slate-950/60 text-slate-400'
          }`}
        >
          {lookupResult.online ? (
            <>
              <UserCheck className="h-4 w-4 shrink-0" />
              <span>
                <strong className="font-mono">{lookupResult.checkedId}</strong> is online
                {lookupResult.user?.displayName ? ` (${lookupResult.user.displayName})` : ''}.
              </span>
            </>
          ) : (
            <>
              <UserX className="h-4 w-4 shrink-0" />
              <span>
                <strong className="font-mono">{lookupResult.checkedId}</strong> is currently offline.
              </span>
            </>
          )}
        </div>
      )}
    </section>
  );
}
