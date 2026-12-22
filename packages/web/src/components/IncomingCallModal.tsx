import { Phone, PhoneOff } from 'lucide-react';
import type { IncomingCallHandle } from '@voicecall/sdk';

interface IncomingCallModalProps {
  call: IncomingCallHandle;
  onAccept: () => void;
  onDecline: () => void;
}

export function IncomingCallModal({ call, onAccept, onDecline }: IncomingCallModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm rounded-3xl border border-cyan-500/30 bg-slate-900 p-6 text-center shadow-2xl shadow-cyan-500/10">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 ring-4 ring-emerald-500/25">
          <Phone className="h-7 w-7 animate-bounce text-emerald-400" />
        </div>
        <div className="text-xs font-medium uppercase tracking-wider text-cyan-300">
          Incoming Voice Call
        </div>
        <h2 className="mt-1 text-2xl font-bold text-white">{call.from.displayName}</h2>
        <p className="mt-1 font-mono text-sm text-slate-400">{call.from.userId}</p>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <button
            onClick={onDecline}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-rose-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-rose-500 active:scale-95"
          >
            <PhoneOff className="h-4 w-4" />
            Decline
          </button>
          <button
            onClick={onAccept}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 active:scale-95"
          >
            <Phone className="h-4 w-4" />
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}
