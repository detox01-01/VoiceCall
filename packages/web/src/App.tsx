import { Phone, Settings, Users } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  VoiceClient,
  generateShortId,
  type IncomingCallHandle,
  type ParticipantState,
  type PeerInfo,
  type SessionMode,
} from '@voicecall/sdk';
import { Header } from './components/Header';
import { CallById } from './components/CallById';
import { SquadRoom } from './components/SquadRoom';
import { IncomingCallModal } from './components/IncomingCallModal';
import { ActiveCallBar } from './components/ActiveCallBar';
import { DeviceSettings } from './components/DeviceSettings';

type Tab = 'call' | 'squad' | 'settings';

const STORAGE_ID_KEY = 'voicecall_user_id';
const STORAGE_NAME_KEY = 'voicecall_display_name';

function getSavedUserId(): string {
  try {
    const existing = localStorage.getItem(STORAGE_ID_KEY);
    if (existing) return existing;
    const created = generateShortId();
    localStorage.setItem(STORAGE_ID_KEY, created);
    return created;
  } catch {
    return generateShortId();
  }
}

function getSavedDisplayName(fallback: string): string {
  try {
    return localStorage.getItem(STORAGE_NAME_KEY) || fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const urlCallId = params.get('call') ?? '';
  const urlRoomId = params.get('room') ?? '';

  const [tab, setTab] = useState<Tab>(urlRoomId ? 'squad' : 'call');
  const [connected, setConnected] = useState(false);
  const [onlineCount, setOnlineCount] = useState(0);
  const [selfUser, setSelfUser] = useState<PeerInfo | null>(null);
  const [displayName, setDisplayName] = useState(() => getSavedDisplayName('Player'));

  const [sessionMode, setSessionMode] = useState<SessionMode>('idle');
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [remotePeer, setRemotePeer] = useState<PeerInfo | null>(null);
  const [participants, setParticipants] = useState<ParticipantState[]>([]);
  const [incomingCall, setIncomingCall] = useState<IncomingCallHandle | null>(null);

  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [localSpeaking, setLocalSpeaking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [echoCancellation, setEchoCancellation] = useState(true);
  const [noiseSuppression, setNoiseSuppression] = useState(true);
  const [autoGainControl, setAutoGainControl] = useState(true);
  const [pushToTalk, setPushToTalk] = useState(false);
  const [pttActive, setPttActive] = useState(false);

  const clientRef = useRef<VoiceClient | null>(null);

  useEffect(() => {
    const userId = getSavedUserId();
    const initialName = getSavedDisplayName(`Player-${userId.slice(0, 3)}`);
    setDisplayName(initialName);

    const serverUrl = (import.meta.env.VITE_SIGNALING_URL as string | undefined) || window.location.origin;

    const client = new VoiceClient({
      serverUrl,
      userId,
      displayName: initialName,
      gameId: 'standalone',
    });
    clientRef.current = client;

    client.on('connected', ({ user }) => {
      setConnected(true);
      setSelfUser(user);
      setErrorMsg(null);
      client.listAudioInputs().then(setDevices).catch(() => {});
    });

    client.on('disconnected', () => {
      setConnected(false);
    });

    client.on('onlineCount', ({ count }) => {
      setOnlineCount(count);
    });

    client.on('sessionChanged', ({ mode, roomId, remotePeer: peer }) => {
      setSessionMode(mode);
      setActiveRoomId(roomId);
      setRemotePeer(peer ?? null);
      if (mode === 'room') setTab('squad');
      if (mode === 'call' || mode === 'calling') setTab('call');
    });

    client.on('participantsChanged', (list) => {
      setParticipants(list);
    });

    client.on('localSpeaking', ({ isSpeaking }) => {
      setLocalSpeaking(isSpeaking);
    });

    client.on('incomingCall', (call) => {
      setIncomingCall(call);
    });

    client.on('callEnded', ({ reason }) => {
      setIncomingCall(null);
      if (reason === 'declined') {
        setErrorMsg('Call was declined.');
      } else if (reason === 'offline') {
        setErrorMsg('User went offline.');
      }
    });

    client.on('error', ({ message }) => {
      setErrorMsg(message);
    });

    client.connect().catch((err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to connect to voice server.');
    });

    return () => {
      client.disconnect();
    };
  }, []);

  // Spacebar Push-to-Talk on desktop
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
    if (enabled) {
      setMuted(true);
      clientRef.current?.setMuted(true);
    } else {
      setMuted(false);
      clientRef.current?.setMuted(false);
    }
  };

  const handleCall = async (targetId: string) => {
    setErrorMsg(null);
    try {
      await clientRef.current?.unlockAudio();
      await clientRef.current?.callUser(targetId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to start call.');
    }
  };

  const handleJoinRoom = async (roomId: string) => {
    setErrorMsg(null);
    try {
      await clientRef.current?.unlockAudio();
      await clientRef.current?.joinRoom(roomId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to join room.');
    }
  };

  const handleDisplayNameChange = (name: string) => {
    setDisplayName(name);
    try {
      localStorage.setItem(STORAGE_NAME_KEY, name);
    } catch {
      // Ignore storage error
    }
  };

  const handleDeviceChange = async (deviceId: string) => {
    setSelectedDeviceId(deviceId);
    try {
      await clientRef.current?.setInputDevice(deviceId || undefined);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to switch microphone.');
    }
  };

  const handleAudioOption = async (
    key: 'echoCancellation' | 'noiseSuppression' | 'autoGainControl',
    value: boolean,
  ) => {
    if (key === 'echoCancellation') setEchoCancellation(value);
    if (key === 'noiseSuppression') setNoiseSuppression(value);
    if (key === 'autoGainControl') setAutoGainControl(value);
    await clientRef.current?.setAudioOptions({ [key]: value });
  };

  return (
    <div className="min-h-screen bg-[#090d16] pb-28 text-slate-100">
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-5 sm:py-8">
        <Header user={selfUser} connected={connected} onlineCount={onlineCount} />

        {errorMsg && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            <span>{errorMsg}</span>
            <button
              onClick={() => setErrorMsg(null)}
              className="text-xs font-semibold uppercase text-rose-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Navigation tabs */}
        <nav className="grid grid-cols-3 gap-1.5 rounded-2xl border border-slate-800/80 bg-slate-900/60 p-1.5">
          <TabButton
            active={tab === 'call'}
            icon={<Phone className="h-4 w-4" />}
            label="Call by ID"
            onClick={() => setTab('call')}
          />
          <TabButton
            active={tab === 'squad'}
            icon={<Users className="h-4 w-4" />}
            label="Squad Room"
            onClick={() => setTab('squad')}
          />
          <TabButton
            active={tab === 'settings'}
            icon={<Settings className="h-4 w-4" />}
            label="Settings"
            onClick={() => setTab('settings')}
          />
        </nav>

        {tab === 'call' && (
          <CallById
            initialTargetId={urlCallId}
            sessionMode={sessionMode}
            remotePeer={remotePeer}
            connected={connected}
            onCall={handleCall}
            onLookup={(id) => clientRef.current!.lookupUser(id)}
            onCancel={() => clientRef.current?.leave()}
          />
        )}

        {tab === 'squad' && (
          <SquadRoom
            initialRoomCode={urlRoomId}
            sessionMode={sessionMode}
            activeRoomId={activeRoomId}
            selfUser={selfUser}
            selfMuted={muted}
            selfDeafened={deafened}
            localSpeaking={localSpeaking}
            participants={participants}
            connected={connected}
            onJoinRoom={handleJoinRoom}
            onPeerVolumeChange={(userId, vol) => clientRef.current?.setPeerVolume(userId, vol)}
          />
        )}

        {tab === 'settings' && (
          <DeviceSettings
            devices={devices}
            selectedDeviceId={selectedDeviceId}
            echoCancellation={echoCancellation}
            noiseSuppression={noiseSuppression}
            autoGainControl={autoGainControl}
            pushToTalk={pushToTalk}
            displayName={displayName}
            onDisplayNameChange={handleDisplayNameChange}
            onDeviceChange={handleDeviceChange}
            onRefreshDevices={() => {
              clientRef.current?.listAudioInputs().then(setDevices).catch(() => {});
            }}
            onToggleOption={handleAudioOption}
            onTogglePushToTalk={handleTogglePushToTalk}
          />
        )}
      </div>

      {incomingCall && (
        <IncomingCallModal
          call={incomingCall}
          onAccept={async () => {
            const c = incomingCall;
            setIncomingCall(null);
            await clientRef.current?.unlockAudio();
            await c.accept();
          }}
          onDecline={() => {
            incomingCall.decline();
            setIncomingCall(null);
          }}
        />
      )}

      <ActiveCallBar
        mode={sessionMode}
        muted={muted}
        deafened={deafened}
        pushToTalk={pushToTalk}
        pttActive={pttActive}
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
      />
    </div>
  );
}

function TabButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
        active
          ? 'bg-slate-800 text-white shadow-sm'
          : 'text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
