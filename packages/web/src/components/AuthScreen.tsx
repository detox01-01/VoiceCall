import { ArrowLeft, Loader2, Lock, Phone, ShieldCheck, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { formatPhone, isValidPasscode, isValidPhone, normalizePhone, type AuthAck, type AuthCheckAck } from '@voicecall/sdk';

type AuthStep = 'phone' | 'login' | 'signup';

interface AuthScreenProps {
  onCheckPhone: (phone: string) => Promise<AuthCheckAck>;
  onLogin: (phone: string, passcode: string) => Promise<AuthAck>;
  onSignup: (phone: string, name: string, passcode: string) => Promise<AuthAck>;
}

export function AuthScreen({ onCheckPhone, onLogin, onSignup }: AuthScreenProps) {
  const [step, setStep] = useState<AuthStep>('phone');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [existingName, setExistingName] = useState('');
  const [passcode, setPasscode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleaned = normalizePhone(phone);
    if (!isValidPhone(cleaned)) {
      setError('Please enter a valid 10-digit phone number.');
      return;
    }

    setBusy(true);
    try {
      const res = await onCheckPhone(cleaned);
      if (!res.ok) {
        setError(res.error || 'Could not check number. Please try again.');
        return;
      }
      setPhone(cleaned);
      setPasscode('');
      if (res.exists) {
        setExistingName(res.name || 'User');
        setStep('login');
      } else {
        setStep('signup');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach voice server.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isValidPasscode(passcode)) {
      setError('Enter your 4-digit passcode.');
      return;
    }

    setBusy(true);
    try {
      const res = await onLogin(phone, passcode);
      if (!res.ok) {
        setError(res.error || 'Incorrect passcode.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setError('Please enter your name (at least 2 characters).');
      return;
    }
    if (!isValidPasscode(passcode)) {
      setError('Create a 4-digit numeric passcode.');
      return;
    }

    setBusy(true);
    try {
      const res = await onSignup(phone, trimmedName, passcode);
      if (!res.ok) {
        setError(res.error || 'Could not create account.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Signup failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm">
        {/* Brand */}
        <div className="mb-7 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-cyan-600 shadow-lg shadow-emerald-500/20">
            <Phone className="h-7 w-7 text-white" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-white">VoiceCall</h1>
          <p className="mt-1 text-sm text-slate-400">
            Private internet calling with your permanent 10-digit number
          </p>
        </div>

        {/* Card */}
        <div className="rounded-3xl border border-slate-800/90 bg-slate-900/75 p-6 shadow-2xl backdrop-blur-xl">
          {step === 'phone' && (
            <form onSubmit={handleContinue} className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-white">Sign in or Create Number</h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Existing numbers log in. New numbers automatically sign up.
                </p>
              </div>

              <div>
                <label htmlFor="auth-name" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Your Name <span className="text-slate-500">(for new signup)</span>
                </label>
                <input
                  id="auth-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your name"
                  maxLength={32}
                  autoComplete="name"
                  className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 px-4 py-3 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div>
                <label htmlFor="auth-phone" className="mb-1.5 block text-xs font-medium text-slate-300">
                  10-Digit Phone Number
                </label>
                <input
                  id="auth-phone"
                  type="tel"
                  inputMode="numeric"
                  value={phone}
                  onChange={(e) => {
                    setPhone(normalizePhone(e.target.value));
                    setError(null);
                  }}
                  placeholder="9876543210"
                  maxLength={10}
                  autoComplete="tel"
                  required
                  className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 px-4 py-3 font-mono text-lg tracking-[0.16em] text-white placeholder:tracking-normal placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                  <span>Choose any unique 10-digit number</span>
                  <span className="font-mono">{phone.length}/10</span>
                </div>
              </div>

              {error && <ErrorBanner message={error} />}

              <button
                type="submit"
                disabled={busy || phone.length !== 10}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 active:scale-[0.99]"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Continue
              </button>
            </form>
          )}

          {step === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setStep('phone');
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Change number
              </button>

              <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3.5">
                <div className="flex items-center gap-2 text-xs text-emerald-400">
                  <Lock className="h-3.5 w-3.5" />
                  Account found
                </div>
                <div className="mt-1 text-base font-semibold text-white">Welcome back, {existingName}</div>
                <div className="font-mono text-xs text-slate-400">{formatPhone(phone)}</div>
              </div>

              <div>
                <label htmlFor="login-pin" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Enter 4-Digit Passcode
                </label>
                <input
                  id="login-pin"
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  value={passcode}
                  onChange={(e) => {
                    setPasscode(e.target.value.replace(/\D/g, '').slice(0, 4));
                    setError(null);
                  }}
                  maxLength={4}
                  autoFocus
                  placeholder="4-digit PIN"
                  className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 px-4 py-3.5 text-center font-mono text-2xl tracking-[0.55em] text-white placeholder:font-sans placeholder:text-sm placeholder:tracking-normal placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              {error && <ErrorBanner message={error} />}

              <button
                type="submit"
                disabled={busy || passcode.length !== 4}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 active:scale-[0.99]"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Sign In
              </button>
            </form>
          )}

          {step === 'signup' && (
            <form onSubmit={handleSignup} className="space-y-4">
              <button
                type="button"
                onClick={() => {
                  setStep('phone');
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Change number
              </button>

              <div className="rounded-2xl border border-cyan-500/25 bg-cyan-500/5 p-3.5">
                <div className="flex items-center gap-2 text-xs text-cyan-300">
                  <UserPlus className="h-3.5 w-3.5" />
                  New permanent number
                </div>
                <div className="mt-1 font-mono text-base font-semibold text-white">{formatPhone(phone)}</div>
              </div>

              <div>
                <label htmlFor="signup-name" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Your Display Name
                </label>
                <input
                  id="signup-name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setError(null);
                  }}
                  placeholder="Enter your name"
                  maxLength={32}
                  required
                  className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 px-4 py-3 text-sm text-white placeholder:text-slate-600 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div>
                <label htmlFor="signup-pin" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Create 4-Digit Passcode
                </label>
                <input
                  id="signup-pin"
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  value={passcode}
                  onChange={(e) => {
                    setPasscode(e.target.value.replace(/\D/g, '').slice(0, 4));
                    setError(null);
                  }}
                  placeholder="4-digit PIN"
                  maxLength={4}
                  autoFocus={name.trim().length >= 2}
                  className="w-full rounded-xl border border-slate-700/90 bg-slate-950/80 px-4 py-3.5 text-center font-mono text-2xl tracking-[0.55em] text-white placeholder:font-sans placeholder:text-sm placeholder:tracking-normal placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Remember this passcode — you&apos;ll need it to log in on other devices.
                </p>
              </div>

              {error && <ErrorBanner message={error} />}

              <button
                type="submit"
                disabled={busy || name.trim().length < 2 || passcode.length !== 4}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:bg-slate-800 disabled:text-slate-500 active:scale-[0.99]"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Create Account & Enter
              </button>
            </form>
          )}
        </div>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5 text-slate-400" />
          Passcodes are salted & hashed on the server
        </div>
      </div>
    </div>
  );
}

function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-200">
      {message}
    </div>
  );
}
