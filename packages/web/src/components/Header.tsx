import { Check, Copy, Link2, Radio, Users } from 'lucide-react';
import { useState } from 'react';
import type { PeerInfo } from '@voicecall/sdk';

interface HeaderProps {
  user: PeerInfo | null;
  connected: boolean;
  onlineCount: number;
}

export function Header({ user, connected, onlineCount }: HeaderProps) {
  const [copiedId, setCopiedId] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const copyId = async () => {
    if (!user) return;
    await navigator.clipboard.writeText(user.userId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 1800);
  };

  const copyCallLink = async () => {
    if (!user) return;
    const url = `${window.location.origin}/?call=${encodeURIComponent(user.userId)}`;
    await navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  return (
    <header className="rounded-2xl border border-slate-800/80 bg-slate-900/70 p-4 backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 shadow-lg shadow-cyan-500/20">
            <Radio className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white">VoiceCall</h1>
            <div className="flex items-center gap-2 text-xs">
              <span
                className={`inline-flex h-2 w-2 rounded-full ${
                  connected ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-amber-400 animate-pulse'
                }`}
              />
              <span className="text-slate-400">
                {connected ? 'Online' : 'Connecting...'}
              </span>
              <span className="text-slate-600">•</span>
              <span className="inline-flex items-center gap-1 text-slate-400">
                <Users className="h-3.5 w-3.5" />
                {onlineCount} live
              </span>
            </div>
          </div>
        </div>

        {user && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-xl border border-slate-700/80 bg-slate-950/70 px-3 py-1.5">
              <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                Your ID
              </div>
              <div className="font-mono text-sm font-semibold tracking-wider text-cyan-300">
                {user.userId}
              </div>
            </div>
            <button
              onClick={copyId}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 text-xs font-medium text-slate-200 transition hover:bg-slate-700 active:scale-95"
              title="Copy your ID"
            >
              {copiedId ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              {copiedId ? 'Copied' : 'Copy'}
            </button>
            <button
              onClick={copyCallLink}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 text-xs font-medium text-cyan-300 transition hover:bg-cyan-500/20 active:scale-95"
              title="Copy direct call link"
            >
              {copiedLink ? <Check className="h-4 w-4 text-emerald-400" /> : <Link2 className="h-4 w-4" />}
              {copiedLink ? 'Link Copied' : 'Share Link'}
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
