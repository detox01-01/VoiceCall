import { Check, Copy, Download, LogOut, Phone, Settings } from 'lucide-react';
import { useState } from 'react';
import { formatPhone, type PeerInfo } from '@voicecall/sdk';

export const ANDROID_APK_URL =
  'https://github.com/detox01-01/VoiceCall/releases/latest/download/VoiceCall.apk';

export type ClientPlatform = 'native' | 'ios' | 'android' | 'desktop';

interface HeaderProps {
  user: PeerInfo;
  connected: boolean;
  onlineCount: number;
  platform: ClientPlatform;
  canInstallDesktop: boolean;
  onInstallDesktop: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}

export function Header({
  user,
  connected,
  onlineCount,
  platform,
  canInstallDesktop,
  onInstallDesktop,
  onOpenSettings,
  onLogout,
}: HeaderProps) {
  const [copied, setCopied] = useState(false);

  const copyNumber = async () => {
    await navigator.clipboard.writeText(user.userId);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <header className="flex items-center justify-between gap-2.5 rounded-2xl border border-slate-800/80 bg-slate-900/70 px-3.5 py-3 backdrop-blur-md">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-600 shadow-md shadow-emerald-500/15">
          <Phone className="h-4 w-4 text-white" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-white">{user.displayName}</span>
            <span
              className={`inline-flex h-2 w-2 shrink-0 rounded-full ${
                connected ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-amber-400 animate-pulse'
              }`}
              title={connected ? 'Online' : 'Reconnecting'}
            />
          </div>
          <button
            type="button"
            onClick={copyNumber}
            className="mt-0.5 inline-flex items-center gap-1.5 font-mono text-xs text-slate-400 transition hover:text-emerald-300"
            title="Tap to copy your 10-digit number"
          >
            <span>{formatPhone(user.userId)}</span>
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            {copied && <span className="font-sans text-[10px] text-emerald-400">Copied</span>}
          </button>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {platform === 'android' && (
          <a
            href={ANDROID_APK_URL}
            download="VoiceCall.apk"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 active:scale-95"
            title="Download VoiceCall Android App (.apk)"
          >
            <Download className="h-3.5 w-3.5" />
            <span>App</span>
          </a>
        )}
        {platform === 'desktop' && canInstallDesktop && (
          <button
            type="button"
            onClick={onInstallDesktop}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 active:scale-95"
            title="Install VoiceCall as a desktop app"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Install</span>
          </button>
        )}
        <span className="hidden rounded-lg bg-slate-950/70 px-2 py-1 text-[11px] font-medium text-slate-400 sm:inline-flex">
          {onlineCount} live
        </span>
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-950/60 text-slate-300 transition hover:bg-slate-800 hover:text-white active:scale-95"
          aria-label="Audio Settings"
          title="Audio Settings"
        >
          <Settings className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-950/60 text-slate-400 transition hover:border-rose-500/30 hover:bg-rose-500/10 hover:text-rose-300 active:scale-95"
          aria-label="Sign Out"
          title="Sign Out"
        >
          <LogOut className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
