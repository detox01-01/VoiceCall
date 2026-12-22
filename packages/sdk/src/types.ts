import type { IceServerConfig, PeerInfo } from '@voicecall/protocol';

export interface VoiceClientOptions {
  /** Signaling server URL. Defaults to current origin (works great with Vite proxy / ngrok). */
  serverUrl?: string;
  /** Verified auth session token (required for phone calling / lookup). */
  authToken?: string;
  /** Optional custom User ID (for headless game rooms). */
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
  volume: number; // 0..1
  connectionState: RTCPeerConnectionState;
}

export type SessionMode = 'idle' | 'calling' | 'ringing' | 'call' | 'room';

export interface IncomingCallHandle {
  callId: string;
  roomId: string;
  from: PeerInfo;
  isConference?: boolean;
  existingParticipants?: PeerInfo[];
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
  authInvalid: { message: string };
  disconnected: { reason: string };
  onlineCount: { count: number };
  incomingCall: IncomingCallHandle;
  callEnded: { callId: string; reason: string; byUserId?: string; byName?: string };
  conferenceInviteEnded: { callId: string; reason: string; byUserId?: string; byName?: string };
  sessionChanged: { mode: SessionMode; roomId: string | null; callId: string | null; remotePeer?: PeerInfo | null };
  participantsChanged: ParticipantState[];
  participantJoined: PeerInfo;
  participantLeft: { userId: string; displayName?: string };
  participantSpeaking: SpeakingEvent;
  localSpeaking: { isSpeaking: boolean; level: number };
  error: { message: string };
}
