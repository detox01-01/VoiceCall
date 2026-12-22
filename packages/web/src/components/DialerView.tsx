import { Clock, Delete, Grid3X3, Loader2, Phone, PhoneIncoming, PhoneMissed, PhoneOutgoing, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatPhone, isValidPhone, normalizePhone, type LookupUserAck } from '@voicecall/sdk';

export interface RecentCall {
  phone: string;
  name: string;
  type: 'outgoing' | 'incoming' | 'missed' | 'conference';
  timestamp: number;
}

interface DialerViewProps {
  connected: boolean;
  selfPhone: string;
  recentCalls: RecentCall[];
  onLookup: (phone: string) => Promise<LookupUserAck>;
  onCall: (phone: string, knownName?: string) => Promise<void>;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];

function timeAgo(ts: number): string {
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

export function DialerView({ connected, selfPhone, recentCalls, onLookup, onCall }: DialerViewProps) {
  const [phone, setPhone] = useState('');
  const [showPad, setShowPad] = useState(true);
  const [checking, setChecking] = useState(false);
  const [calling, setCalling] = useState(false);
  const [status, setStatus] = useState<{
    checkedPhone: string;
    exists: boolean;
    online: boolean;
    name?: string;
  } | null>(null);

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
          setStatus({
            checkedPhone: phone,
            exists: Boolean(res.exists),
            online: Boolean(res.online),
            name: res.name ?? res.user?.displayName,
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

  // Support physical keyboard digits & Backspace on laptops when custom pad is shown
  useEffect(() => {
    if (!showPad) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const isDialerInput = el?.getAttribute('data-dialer-input') === 'true';
      if (!isDialerInput && (el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.tagName === 'SELECT')) return;
      if (/^\d$/.test(e.key)) {
        setPhone((prev) => (prev.length < 10 ? prev + e.key : prev));
      } else if (e.key === 'Backspace') {
        setPhone((prev) => prev.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showPad]);

  const handleCall = async (num = phone, knownName?: string) => {
    const cleaned = normalizePhone(num);
    if (!isValidPhone(cleaned) || cleaned === selfPhone) return;
    setCalling(true);
    try {
      await onCall(cleaned, knownName);
    } finally {
      setCalling(false);
    }
  };

  const appendDigit = (digit: string) => {
    if (!/^\d$/.test(digit) || phone.length >= 10) return;
    setPhone((prev) => prev + digit);
  };

  const backspace = () => {
    setPhone((prev) => prev.slice(0, -1));
  };

  const isSelf = phone === selfPhone;
  const canCall = connected && isValidPhone(phone) && !isSelf && !calling && (status?.online ?? true);

  return (
    <div className="space-y-4">
      {/* Main Dialer Card */}
      <section className="rounded-3xl border border-slate-800/80 bg-slate-900/65 p-5 backdrop-blur-md">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Dial a Number
          </span>
          <button
            type="button"
            onClick={() => setShowPad((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <Grid3X3 className="h-3.5 w-3.5" />
            {showPad ? 'Hide pad' : 'Keypad'}
          </button>
        </div>

        {/* Display / Input */}
        <div className="mt-3 flex items-center gap-2 rounded-2xl border border-slate-800 bg-slate-950/80 px-4 py-3">
          <input
            type="tel"
            data-dialer-input="true"
            inputMode={showPad ? 'none' : 'numeric'}
            readOnly={showPad}
            value={phone}
            onChange={(e) => setPhone(normalizePhone(e.target.value))}
            onPaste={(e) => {
              const pasted = normalizePhone(e.clipboardData.getData('text'));
              if (pasted) {
                e.preventDefault();
                setPhone(pasted);
              }
            }}
            placeholder="Enter 10-digit number"
            maxLength={10}
            aria-label="10-digit phone number to call"
            className="w-full bg-transparent text-center font-mono text-2xl font-semibold tracking-[0.14em] text-white placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-600 focus:outline-none"
          />
          {phone && (
            <button
              type="button"
              onClick={backspace}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-800 hover:text-white active:scale-95"
              aria-label="Delete digit"
            >
              <Delete className="h-5 w-5" />
            </button>
          )}
        </div>

        {/* Live Online Status Pill */}
        <div className="mt-3 flex min-h-[36px] items-center justify-center">
          {checking && (
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Checking availability...
            </span>
          )}
          {!checking && status && (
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
          )}
          {!checking && !status && phone.length > 0 && phone.length < 10 && (
            <span className="text-xs text-slate-500">{10 - phone.length} more digit{10 - phone.length === 1 ? '' : 's'}</span>
          )}
        </div>

        {/* Touch Keypad */}
        {showPad && (
          <div className="mx-auto mt-3 grid max-w-[280px] grid-cols-3 gap-2.5">
            {KEYS.map((key) => {
              const isDigit = /^\d$/.test(key);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => appendDigit(key)}
                  disabled={!isDigit}
                  className={`flex h-14 items-center justify-center rounded-2xl text-xl font-semibold transition active:scale-95 ${
                    isDigit
                      ? 'border border-slate-800/90 bg-slate-950/70 text-white hover:bg-slate-800/90'
                      : 'border border-transparent bg-transparent text-slate-700'
                  }`}
                >
                  {key}
                </button>
              );
            })}
          </div>
        )}

        {/* Primary Call Button */}
        <div className="mt-5 flex justify-center">
          <button
            type="button"
            onClick={() => handleCall(phone, status?.name)}
            disabled={!canCall}
            className="inline-flex h-14 w-full max-w-[280px] items-center justify-center gap-2.5 rounded-2xl bg-emerald-500 text-base font-semibold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 disabled:shadow-none active:scale-[0.98]"
          >
            {calling ? <Loader2 className="h-5 w-5 animate-spin" /> : <Phone className="h-5 w-5" />}
            {calling ? 'Calling...' : status?.online && status.name && !isSelf ? `Call ${status.name}` : 'Call'}
          </button>
        </div>
      </section>

      {/* Recent Calls */}
      {recentCalls.length > 0 && (
        <section className="rounded-3xl border border-slate-800/80 bg-slate-900/50 p-4">
          <div className="mb-3 flex items-center gap-2 px-1 text-xs font-medium uppercase tracking-wider text-slate-400">
            <Clock className="h-3.5 w-3.5" />
            Recent Calls
          </div>
          <div className="space-y-1.5">
            {recentCalls.map((item) => (
              <div
                key={`${item.phone}-${item.timestamp}`}
                className="flex items-center justify-between gap-3 rounded-2xl px-3 py-2.5 transition hover:bg-slate-800/60"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-800 text-sm font-semibold text-slate-200">
                    {item.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-white">{item.name}</div>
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
                <button
                  type="button"
                  onClick={() => handleCall(item.phone, item.name)}
                  disabled={!connected}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400 transition hover:bg-emerald-500 hover:text-slate-950 disabled:opacity-40 active:scale-95"
                  aria-label={`Call ${item.name}`}
                >
                  <Phone className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
