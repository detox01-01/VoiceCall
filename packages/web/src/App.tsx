import { Bell, Loader2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  VoiceClient,
  formatPhone,
  type IncomingCallHandle,
  type ParticipantState,
  type PeerInfo,
  type SessionMode,
} from '@voicecall/sdk';
import { AuthScreen } from './components/AuthScreen';
import { Header, type ClientPlatform } from './components/Header';
import { DialerView, type RecentCall } from './components/DialerView';
import { ActiveCallView } from './components/ActiveCallView';
import { IncomingCallModal } from './components/IncomingCallModal';
import { DeviceSettings } from './components/DeviceSettings';
import {
  acquireWakeLock,
  startCallKeepAlive,
  stopCallKeepAlive,
  updateCallKeepAliveTitle,
} from './utils/mobileCallKeepAlive';
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushState,
  type PushState,
} from './utils/pushNotifications';
import {
  deleteContact,
  fetchContacts,
  loadCachedContacts,
  saveCachedContacts,
  saveContact,
  type SavedContact,
} from './utils/contactsApi';

interface VoiceCallNativeBridge {
  isNativeApp?: () => boolean;
  startBackgroundService?: (authToken: string, serverUrl: string) => void;
  stopBackgroundService?: () => void;
  dismissIncomingCall?: () => void;
  consumePendingAnswer?: () => string;
}

interface PendingNativeAnswer {
  callId: string;
  roomId: string;
  fromPhone: string;
  fromName: string;
  isConference?: boolean;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function detectPlatform(isNative: boolean): ClientPlatform {
  if (isNative) return 'native';
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

function getNativeBridge(): VoiceCallNativeBridge | undefined {
  return (window as unknown as { VoiceCallNative?: VoiceCallNativeBridge }).VoiceCallNative;
}

const SESSION_TOKEN_KEY = 'voicecall_session_token';
const RECENT_CALLS_KEY = 'voicecall_recent_calls';
const MAX_RECENT_CALLS = 20;

function loadRecentCalls(): RecentCall[] {
  try {
    const raw = localStorage.getItem(RECENT_CALLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as RecentCall[];
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT_CALLS) : [];
  } catch {
    return [];
  }
}

function saveRecentCalls(list: RecentCall[]) {
  try {
    localStorage.setItem(RECENT_CALLS_KEY, JSON.stringify(list.slice(0, MAX_RECENT_CALLS)));
  } catch {
    // Ignore storage errors
  }
}

function playJoinChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(523.25, ctx.currentTime);
    osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // Ignore autoplay restrictions
  }
}

export default function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [connected, setConnected] = useState(false);
  const [onlineCount, setOnlineCount] = useState(0);
  const [selfUser, setSelfUser] = useState<PeerInfo | null>(null);

  const [sessionMode, setSessionMode] = useState<SessionMode>('idle');
  const [remotePeer, setRemotePeer] = useState<PeerInfo | null>(null);
  const [participants, setParticipants] = useState<ParticipantState[]>([]);
  const [incomingCall, setIncomingCall] = useState<IncomingCallHandle | null>(null);
  const [recentCalls, setRecentCalls] = useState<RecentCall[]>(() => loadRecentCalls());
  const [contacts, setContacts] = useState<SavedContact[]>([]);
  const isNativeApp = Boolean(getNativeBridge()?.isNativeApp?.());
  const platform = detectPlatform(isNativeApp);
  const [desktopInstallPrompt, setDesktopInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [echoCancellation, setEchoCancellation] = useState(true);
  const [noiseSuppression, setNoiseSuppression] = useState(true);
  const [autoGainControl, setAutoGainControl] = useState(true);
  const [enhancedNoiseCancellation, setEnhancedNoiseCancellation] = useState(true);
  const [pushToTalk, setPushToTalk] = useState(false);
  const [pttActive, setPttActive] = useState(false);
  const [pushState, setPushState] = useState<PushState>('disabled');
  const [pushBannerDismissed, setPushBannerDismissed] = useState(false);

  const clientRef = useRef<VoiceClient | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const addRecentCall = useCallback((entry: RecentCall) => {
    setRecentCalls((prev) => {
      const next = [entry, ...prev.filter((r) => r.phone !== entry.phone || Date.now() - r.timestamp > 5000)].slice(0, MAX_RECENT_CALLS);
      saveRecentCalls(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const serverUrl = (import.meta.env.VITE_SIGNALING_URL as string | undefined) || window.location.origin;

    const client = new VoiceClient({
      serverUrl,
      gameId: 'standalone',
    });
    clientRef.current = client;

    client.on('connected', ({ user }) => {
      setConnected(true);
      setSelfUser(user);
      setErrorMsg(null);
      client.listAudioInputs().then(setDevices).catch(() => {});
    });

    client.on('authInvalid', () => {
      try {
        localStorage.removeItem(SESSION_TOKEN_KEY);
      } catch {
        // Ignore
      }
      setSelfUser(null);
      setConnected(false);
    });

    client.on('disconnected', () => {
      setConnected(false);
    });

    client.on('onlineCount', ({ count }) => {
      setOnlineCount(count);
    });

    client.on('sessionChanged', ({ mode, remotePeer: peer }) => {
      setSessionMode(mode);
      setRemotePeer(peer ?? null);
    });

    client.on('participantsChanged', (list) => {
      setParticipants(list);
    });

    client.on('participantJoined', (peer) => {
      playJoinChime();
      showToast(`${peer.displayName} (${formatPhone(peer.userId)}) joined the call`);
      if (client.getParticipants().length > 1) {
        addRecentCall({
          phone: peer.userId,
          name: peer.displayName,
          type: 'conference',
          timestamp: Date.now(),
        });
      }
    });

    client.on('participantLeft', ({ userId, displayName }) => {
      showToast(`${displayName || formatPhone(userId)} left the call`);
    });

    client.on('localSpeaking', ({ isSpeaking }) => {
      setLocalSpeaking(isSpeaking);
    });

    client.on('incomingCall', (call) => {
      setIncomingCall(call);
    });

    client.on('callEnded', ({ reason, byName, byUserId }) => {
      setIncomingCall(null);
      const who = byName || (byUserId ? formatPhone(byUserId) : 'User');
      if (reason === 'declined') {
        setErrorMsg(`${who} declined the call.`);
      } else if (reason === 'offline') {
        setErrorMsg(`${who} went offline.`);
      }
    });

    client.on('conferenceInviteEnded', ({ reason, byName, byUserId }) => {
      const who = byName || (byUserId ? formatPhone(byUserId) : 'User');
      showToast(reason === 'declined' ? `${who} declined the conference invite.` : `${who} is unavailable.`);
    });

    client.on('error', ({ message }) => {
      setErrorMsg(message);
    });

    // Always verify saved session on page load before allowing access
    const savedToken = (() => {
      try {
        return localStorage.getItem(SESSION_TOKEN_KEY) || '';
      } catch {
        return '';
      }
    })();

    if (!savedToken) {
      setAuthChecking(false);
      return () => {
        client.disconnect();
      };
    }

    client
      .connect(savedToken)
      .catch(() => {
        try {
          localStorage.removeItem(SESSION_TOKEN_KEY);
        } catch {
          // Ignore
        }
        setSelfUser(null);
      })
      .finally(() => {
        setAuthChecking(false);
      });

    return () => {
      client.disconnect();
    };
  }, [addRecentCall, showToast]);

  // Mobile wake lock, audio recovery, and WebSocket auto-reconnect when screen turns back on
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void acquireWakeLock();
        void clientRef.current?.unlockAudio();
        void clientRef.current?.reconnectNow();
      }
    };
    const onOnline = () => {
      void clientRef.current?.reconnectNow();
    };
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDesktopInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setDesktopInstallPrompt(null);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', onOnline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  // Activate Screen Wake Lock + Media Session while in a call so screen lock doesn't kill audio
  useEffect(() => {
    if (sessionMode === 'idle') {
      stopCallKeepAlive();
      return;
    }

    const title =
      participants.length > 1
        ? `Conference Call (${participants.length + 1} people)`
        : participants[0]?.displayName || remotePeer?.displayName || 'Active Voice Call';

    startCallKeepAlive(title, () => clientRef.current?.leave());
    updateCallKeepAliveTitle(title);

    return () => {
      stopCallKeepAlive();
    };
  }, [sessionMode, participants.length, participants[0]?.displayName, remotePeer?.displayName]);

  useEffect(() => {
    if (!selfUser) return;
    void getPushState().then(setPushState);
  }, [selfUser]);

  const handleTogglePush = async (enable: boolean) => {
    const serverUrl = (import.meta.env.VITE_SIGNALING_URL as string | undefined) || window.location.origin;
    const token = (() => {
      try {
        return localStorage.getItem(SESSION_TOKEN_KEY) || '';
      } catch {
        return '';
      }
    })();
    if (!token) return;

    if (enable) {
      const res = await enablePushNotifications(serverUrl, token);
      if (res.ok) {
        setPushState('enabled');
        setPushBannerDismissed(true);
        showToast('Call alerts enabled');
      } else {
        setErrorMsg(res.error || 'Could not enable call alerts.');
        void getPushState().then(setPushState);
      }
    } else {
      await disablePushNotifications(serverUrl, token);
      setPushState('disabled');
    }
  };

  // Desktop Spacebar Push-to-Talk
  useEffect(() => {
    if (!pushToTalk || sessionMode === 'idle') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      setPttActive(true);
      setMuted(false);
      clientRef.current?.setMuted(false);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      setPttActive(false);
      setMuted(true);
      clientRef.current?.setMuted(true);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [pushToTalk, sessionMode]);

  const finishAuth = async (token: string) => {
    try {
      localStorage.setItem(SESSION_TOKEN_KEY, token);
    } catch {
      // Ignore
    }
    await clientRef.current?.connect(token);
  };

  const getServerUrl = () =>
    (import.meta.env.VITE_SIGNALING_URL as string | undefined) || window.location.origin;

  const getSavedToken = () => {
    try {
      return localStorage.getItem(SESSION_TOKEN_KEY) || '';
    } catch {
      return '';
    }
  };

  const refreshContacts = useCallback(async (ownerPhone?: string) => {
    const token = getSavedToken();
    const phone = ownerPhone || selfUser?.userId;
    if (!token || !phone) return;
    try {
      const res = await fetchContacts(getServerUrl(), token);
      if (res.ok && res.contacts) {
        setContacts(res.contacts);
        saveCachedContacts(phone, res.contacts);
      }
    } catch {
      // Keep cached contacts if offline
    }
  }, [selfUser?.userId]);

  useEffect(() => {
    if (!selfUser) {
      setContacts([]);
      return;
    }
    setContacts(loadCachedContacts(selfUser.userId));
    void refreshContacts(selfUser.userId);
    const token = getSavedToken();
    if (token) {
      getNativeBridge()?.startBackgroundService?.(token, getServerUrl());
    }
  }, [selfUser, refreshContacts]);

  // Handle Answer button tapped on Android lock-screen incoming call notification
  useEffect(() => {
    if (!selfUser || !connected) return;

    const handleNativeAnswer = async (payload: PendingNativeAnswer) => {
      if (!payload?.roomId || !clientRef.current) return;
      setIncomingCall(null);
      getNativeBridge()?.dismissIncomingCall?.();
      addRecentCall({
        phone: payload.fromPhone || '',
        name: payload.fromName || formatPhone(payload.fromPhone || ''),
        type: payload.isConference ? 'conference' : 'incoming',
        timestamp: Date.now(),
      });
      try {
        await clientRef.current.unlockAudio();
        await clientRef.current.joinAcceptedCallRoom(
          payload.roomId,
          payload.fromPhone
            ? {
                userId: payload.fromPhone,
                displayName: payload.fromName || payload.fromPhone,
                gameId: 'standalone',
                muted: false,
                deafened: false,
              }
            : undefined,
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not join call.');
      }
    };

    // Cold start case
    const rawPending = getNativeBridge()?.consumePendingAnswer?.();
    if (rawPending) {
      try {
        void handleNativeAnswer(JSON.parse(rawPending) as PendingNativeAnswer);
      } catch {
        // Ignore malformed payload
      }
    }

    // Warm resume case (onNewIntent)
    const onNativeEvent = (e: Event) => {
      const detail = (e as CustomEvent<PendingNativeAnswer>).detail;
      if (detail) void handleNativeAnswer(detail);
    };
    window.addEventListener('voicecall:answer', onNativeEvent);
    return () => {
      window.removeEventListener('voicecall:answer', onNativeEvent);
    };
  }, [selfUser, connected, addRecentCall]);

  const handleSaveContact = async (phone: string, name: string) => {
    const token = getSavedToken();
    if (!token || !selfUser) throw new Error('Not logged in.');
    const res = await saveContact(getServerUrl(), token, phone, name);
    if (!res.ok) throw new Error(res.error || 'Could not save contact.');
    showToast(`Saved ${name}`);
    await refreshContacts(selfUser.userId);
  };

  const handleDeleteContact = async (phone: string) => {
    const token = getSavedToken();
    if (!token || !selfUser) return;
    await deleteContact(getServerUrl(), token, phone);
    setContacts((prev) => {
      const next = prev.filter((c) => c.phone !== phone);
      saveCachedContacts(selfUser.userId, next);
      return next;
    });
  };

  const handleLogout = async () => {
    const token = getSavedToken();
    getNativeBridge()?.stopBackgroundService?.();
    await clientRef.current?.logout(token);
    try {
      localStorage.removeItem(SESSION_TOKEN_KEY);
    } catch {
      // Ignore
    }
    setSelfUser(null);
    setConnected(false);
    setContacts([]);
    setSessionMode('idle');
    setParticipants([]);
    setIncomingCall(null);
    setSettingsOpen(false);
  };

  const handleCall = async (phone: string, knownName?: string) => {
    setErrorMsg(null);
    try {
      await clientRef.current?.unlockAudio();
      const res = await clientRef.current?.callUser(phone);
      if (res) {
        addRecentCall({
          phone,
          name: res.target?.displayName || knownName || formatPhone(phone),
          type: 'outgoing',
          timestamp: Date.now(),
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to place call.');
    }
  };

  const handleAddPerson = async (phone: string) => {
    const res = await clientRef.current?.addParticipantToCall(phone);
    if (res) {
      showToast(`Ringing ${res.target?.displayName || formatPhone(phone)}...`);
    }
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    clientRef.current?.setMuted(next);
  };

  const handleToggleDeafen = () => {
    const next = !deafened;
    setDeafened(next);
    clientRef.current?.setDeafened(next);
  };

  const handleTogglePushToTalk = (enabled: boolean) => {
    setPushToTalk(enabled);
    setPttActive(false);
    setMuted(enabled);
    clientRef.current?.setMuted(enabled);
  };

  const handleDeviceChange = async (deviceId: string) => {
    setSelectedDeviceId(deviceId);
    try {
      await clientRef.current?.setInputDevice(deviceId || undefined);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to switch microphone.');
    }
  };

  const handleInstallDesktop = async () => {
    if (!desktopInstallPrompt) return;
    await desktopInstallPrompt.prompt();
    const { outcome } = await desktopInstallPrompt.userChoice;
    if (outcome === 'accepted') setDesktopInstallPrompt(null);
  };

  const handleAudioOption = async (
    key: 'echoCancellation' | 'noiseSuppression' | 'autoGainControl' | 'enhancedNoiseCancellation',
    value: boolean,
  ) => {
    if (key === 'echoCancellation') setEchoCancellation(value);
    if (key === 'noiseSuppression') setNoiseSuppression(value);
    if (key === 'autoGainControl') setAutoGainControl(value);
    if (key === 'enhancedNoiseCancellation') setEnhancedNoiseCancellation(value);
    await clientRef.current?.setAudioOptions({ [key]: value });
  };

  // Initial session check loader
  if (authChecking) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 bg-[#060911] text-slate-400">
        <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
        <span className="text-sm">Verifying session...</span>
      </div>
    );
  }

  // Strictly block access until validly logged in
  if (!selfUser) {
    return (
      <AuthScreen
        onCheckPhone={(phone) => clientRef.current!.checkPhoneNumber(phone)}
        onLogin={async (phone, passcode) => {
          const res = await clientRef.current!.login(phone, passcode);
          if (res.ok && res.token) await finishAuth(res.token);
          return res;
        }}
        onSignup={async (phone, name, passcode) => {
          const res = await clientRef.current!.signup(phone, name, passcode);
          if (res.ok && res.token) await finishAuth(res.token);
          return res;
        }}
      />
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[#060911] text-slate-100">
      <div className="mx-auto max-w-md space-y-4 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:py-8">
        <Header
          user={selfUser}
          connected={connected}
          onlineCount={onlineCount}
          platform={platform}
          canInstallDesktop={Boolean(desktopInstallPrompt)}
          onInstallDesktop={() => void handleInstallDesktop()}
          onOpenSettings={() => setSettingsOpen(true)}
          onLogout={handleLogout}
        />

        {errorMsg && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-200">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="shrink-0 font-semibold uppercase text-rose-300 hover:text-white"
            >
              OK
            </button>
          </div>
        )}

        {pushState === 'disabled' && !pushBannerDismissed && sessionMode === 'idle' && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-100">
            <div className="flex items-center gap-2.5">
              <Bell className="h-4 w-4 shrink-0 text-emerald-400" />
              <span>Get a notification when someone calls while VoiceCall is closed.</span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void handleTogglePush(true)}
                className="rounded-lg bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Enable
              </button>
              <button
                type="button"
                onClick={() => setPushBannerDismissed(true)}
                className="text-slate-400 hover:text-white"
                aria-label="Dismiss"
              >
                ×
              </button>
            </div>
          </div>
        )}

        <DialerView
          connected={connected}
          selfPhone={selfUser.userId}
          contacts={contacts}
          recentCalls={recentCalls}
          onLookup={(phone) => clientRef.current!.lookupUser(phone)}
          onCall={handleCall}
          onRefreshContacts={() => refreshContacts(selfUser.userId)}
          onSaveContact={handleSaveContact}
          onDeleteContact={handleDeleteContact}
        />
      </div>

      {sessionMode !== 'idle' && (
        <ActiveCallView
          mode={sessionMode}
          selfUser={selfUser}
          remotePeer={remotePeer}
          participants={participants}
          contacts={contacts}
          recentCalls={recentCalls}
          muted={muted}
          deafened={deafened}
          pushToTalk={pushToTalk}
          pttActive={pttActive}
          localSpeaking={localSpeaking}
          toast={toast}
          onToggleMute={handleToggleMute}
          onToggleDeafen={handleToggleDeafen}
          onPttDown={() => {
            setPttActive(true);
            setMuted(false);
            clientRef.current?.setMuted(false);
          }}
          onPttUp={() => {
            setPttActive(false);
            setMuted(true);
            clientRef.current?.setMuted(true);
          }}
          onLeave={() => clientRef.current?.leave()}
          onLookup={(phone) => clientRef.current!.lookupUser(phone)}
          onAddPerson={handleAddPerson}
          onPeerVolumeChange={(userId, vol) => clientRef.current?.setPeerVolume(userId, vol)}
        />
      )}

      {incomingCall && (
        <IncomingCallModal
          call={incomingCall}
          onAccept={async () => {
            const c = incomingCall;
            setIncomingCall(null);
            getNativeBridge()?.dismissIncomingCall?.();
            addRecentCall({
              phone: c.from.userId,
              name: c.from.displayName,
              type: c.isConference ? 'conference' : 'incoming',
              timestamp: Date.now(),
            });
            await clientRef.current?.unlockAudio();
            await c.accept();
          }}
          onDecline={() => {
            getNativeBridge()?.dismissIncomingCall?.();
            addRecentCall({
              phone: incomingCall.from.userId,
              name: incomingCall.from.displayName,
              type: 'missed',
              timestamp: Date.now(),
            });
            incomingCall.decline();
            setIncomingCall(null);
          }}
        />
      )}

      {settingsOpen && (
        <DeviceSettings
          devices={devices}
          selectedDeviceId={selectedDeviceId}
          echoCancellation={echoCancellation}
          noiseSuppression={noiseSuppression}
          autoGainControl={autoGainControl}
          enhancedNoiseCancellation={enhancedNoiseCancellation}
          pushToTalk={pushToTalk}
          pushState={pushState}
          onTogglePush={(enable) => void handleTogglePush(enable)}
          onDeviceChange={handleDeviceChange}
          onRefreshDevices={() => {
            clientRef.current?.listAudioInputs().then(setDevices).catch(() => {});
          }}
          onToggleOption={handleAudioOption}
          onTogglePushToTalk={handleTogglePushToTalk}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
