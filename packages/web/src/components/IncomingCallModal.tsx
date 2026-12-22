import { Phone, PhoneOff, Users } from 'lucide-react';
import { formatPhone, type IncomingCallHandle } from '@voicecall/sdk';

interface IncomingCallModalProps {
  call: IncomingCallHandle;
  onAccept: () => void;
  onDecline: () => void;
}

export function IncomingCallModal({ call, onAccept, onDecline }: IncomingCallModalProps) {
  const others = call.existingParticipants?.filter((p) => p.userId !== call.from.userId) ?? [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md">
      <div className="w-full max-w-xs rounded-3xl border border-emerald-500/30 bg-slate-900 p-7 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-emerald-500/15 ring-4 ring-emerald-500/30 animate-pulse">
          {call.isConference ? (
            <Users className="h-9 w-9 text-emerald-400" />
          ) : (
            <Phone className="h-9 w-9 text-emerald-400" />
          )}
        </div>

        <div className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
          {call.isConference ? 'Conference Call Invite' : 'Incoming Voice Call'}
        </div>
        <h2 className="mt-2 text-2xl font-bold text-white">{call.from.displayName}</h2>
        <p className="mt-0.5 font-mono text-sm text-slate-400">{formatPhone(call.from.userId)}</p>

        {call.isConference && others.length > 0 && (
          <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 text-xs text-slate-300">
            Also in call: {others.map((p) => p.displayName).join(', ')}
          </div>
        )}

        <div className="mt-8 flex items-center justify-center gap-8">
          <button
            type="button"
            onClick={onDecline}
            className="flex flex-col items-center gap-2 active:scale-95"
          >
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg shadow-rose-600/30 transition hover:bg-rose-500">
              <PhoneOff className="h-7 w-7" />
            </span>
            <span className="text-xs font-medium text-slate-300">Decline</span>
          </button>

          <button
            type="button"
            onClick={onAccept}
            className="flex flex-col items-center gap-2 active:scale-95"
          >
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30 transition hover:bg-emerald-400">
              <Phone className="h-7 w-7" />
            </span>
            <span className="text-xs font-medium text-emerald-300">Accept</span>
          </button>
        </div>
      </div>
    </div>
  );
}
