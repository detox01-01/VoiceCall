import { Headphones, Mic, MicOff, PhoneOff, Radio, VolumeX } from 'lucide-react';
import type { SessionMode } from '@voicecall/sdk';

interface ActiveCallBarProps {
  mode: SessionMode;
  muted: boolean;
  deafened: boolean;
  pushToTalk: boolean;
  pttActive: boolean;
  onToggleMute: () => void;
  onToggleDeafen: () => void;
  onPttDown: () => void;
  onPttUp: () => void;
  onLeave: () => void;
}

export function ActiveCallBar({
  mode,
  muted,
  deafened,
  pushToTalk,
  pttActive,
  onToggleMute,
  onToggleDeafen,
  onPttDown,
  onPttUp,
  onLeave,
}: ActiveCallBarProps) {
  if (mode === 'idle') return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800/80 bg-slate-950/90 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-lg">
      <div className="mx-auto flex max-w-xl items-center justify-center gap-2.5">
        {pushToTalk ? (
          <button
            onPointerDown={onPttDown}
            onPointerUp={onPttUp}
            onPointerLeave={onPttUp}
            onPointerCancel={onPttUp}
            className={`inline-flex flex-1 select-none items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold transition ${
              pttActive
                ? 'bg-emerald-500 text-slate-950 shadow-lg shadow-emerald-500/30'
                : 'border border-slate-700 bg-slate-800 text-slate-200'
            }`}
          >
            <Radio className="h-4 w-4" />
            {pttActive ? 'Talking...' : 'Hold to Talk'}
          </button>
        ) : (
          <button
            onClick={onToggleMute}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold transition active:scale-95 ${
              muted
                ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40'
                : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
            }`}
          >
            {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            {muted ? 'Unmute' : 'Mute'}
          </button>
        )}

        <button
          onClick={onToggleDeafen}
          className={`inline-flex flex-1 items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold transition active:scale-95 ${
            deafened
              ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
              : 'bg-slate-800 text-slate-100 hover:bg-slate-700'
          }`}
        >
          {deafened ? <VolumeX className="h-4 w-4" /> : <Headphones className="h-4 w-4" />}
          {deafened ? 'Undeafen' : 'Deafen'}
        </button>

        <button
          onClick={onLeave}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-rose-500 active:scale-95"
        >
          <PhoneOff className="h-4 w-4" />
          <span className="hidden sm:inline">{mode === 'room' ? 'Leave' : 'End'}</span>
        </button>
      </div>
    </div>
  );
}
