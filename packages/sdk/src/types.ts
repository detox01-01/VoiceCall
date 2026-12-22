import type { IceServerConfig, PeerInfo } from '@voicecall/protocol';

export interface VoiceClientOptions {
  /** Signaling server URL. Defaults to current origin (works great with Vite proxy / ngrok). */
  serverUrl?: string;
  /** Optional custom User ID. If omitted, the server generates a short ID like A7K9-M2P4. */
  userId?: string;
  /** Display name shown to other players. */
  displayName?: string;
  /** Namespace for your game (e.g. 'my-shooter'). Defaults to 'standalone'. */
  gameId?: string;
  /** Override ICE servers (STUN/TURN). Usually supplied automatically by the signaling server. */
  iceServers?: IceServerConfig[];
  /** Audio constraint defaults. */
  audio?: {
    echoCancellation?: boolean;
    noiseSuppression?: boolean;
    autoGainControl?: boolean;
  };
}

export interface ParticipantState extends PeerInfo {
  isSpeaking: boolean;
  speakingLevel: number; // 0..1
  volume: number; // 0..1.5
  connectionState: RTCPeerConnectionState;
}

export type SessionMode = 'idle' | 'calling' | 'ringing' | 'call' | 'room';

export interface IncomingCallHandle {
  callId: string;
  roomId: string;
  from: PeerInfo;
  accept: () => Promise<void>;
  decline: () => void;
}

export interface SpeakingEvent {
  userId: string;
  isSpeaking: boolean;
  level: number;
}

export interface VoiceClientEvents {
  connected: { user: PeerInfo; iceServers: IceServerConfig[] };
  disconnected: { reason: string };
  onlineCount: { count: number };
  incomingCall: IncomingCallHandle;
  callEnded: { callId: string; reason: string; byUserId?: string };
  sessionChanged: { mode: SessionMode; roomId: string | null; callId: string | null; remotePeer?: PeerInfo | null };
  participantsChanged: ParticipantState[];
  participantSpeaking: SpeakingEvent;
  localSpeaking: { isSpeaking: boolean; level: number };
  error: { message: string };
}
