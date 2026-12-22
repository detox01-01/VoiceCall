export interface PeerInfo {
  userId: string;
  displayName: string;
  gameId: string;
  muted: boolean;
  deafened: boolean;
  authenticated?: boolean;
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface AuthCheckPayload {
  phone: string;
}

export interface AuthCheckAck {
  ok: boolean;
  exists: boolean;
  name?: string;
  error?: string;
}

export interface AuthSignupPayload {
  phone: string;
  name: string;
  passcode: string;
}

export interface AuthLoginPayload {
  phone: string;
  passcode: string;
}

export interface AuthAck {
  ok: boolean;
  token?: string;
  user?: {
    phone: string;
    name: string;
  };
  error?: string;
}

export interface AuthVerifyPayload {
  token: string;
}

export interface RegisterPayload {
  userId?: string;
  displayName?: string;
  gameId?: string;
  authToken?: string;
}

export interface RegisterAck {
  ok: boolean;
  user?: PeerInfo;
  iceServers?: IceServerConfig[];
  authInvalid?: boolean;
  error?: string;
}

export interface CallInvitePayload {
  targetUserId: string;
  /** When adding a new person into an existing active call / conference */
  roomId?: string;
  isConference?: boolean;
}

export interface CallInviteAck {
  ok: boolean;
  callId?: string;
  roomId?: string;
  target?: PeerInfo;
  error?: string;
}

export interface IncomingCallEvent {
  callId: string;
  roomId: string;
  from: PeerInfo;
  isConference?: boolean;
  existingParticipants?: PeerInfo[];
}

export interface CallRespondPayload {
  callId: string;
  roomId?: string;
}

export interface CallEndedEvent {
  callId: string;
  reason: 'declined' | 'hangup' | 'busy' | 'offline' | 'cancelled' | 'error';
  byUserId?: string;
  byName?: string;
}

export interface CallAcceptedEvent {
  callId: string;
  roomId: string;
  peer: PeerInfo;
  isConference?: boolean;
}

export interface RoomJoinPayload {
  roomId: string;
}

export interface RoomJoinAck {
  ok: boolean;
  roomId?: string;
  peers?: PeerInfo[];
  error?: string;
}

export interface RoomLeavePayload {
  roomId: string;
}

export interface RoomPeerJoinedEvent {
  roomId: string;
  peer: PeerInfo;
}

export interface RoomPeerLeftEvent {
  roomId: string;
  userId: string;
}

export interface PeerStatePayload {
  roomId: string;
  muted: boolean;
  deafened: boolean;
}

export interface PeerStateChangedEvent {
  roomId: string;
  userId: string;
  muted: boolean;
  deafened: boolean;
}

export interface RtcOfferPayload {
  toUserId: string;
  roomId: string;
  sdp: RTCSessionDescriptionInit;
}

export interface RtcAnswerPayload {
  toUserId: string;
  roomId: string;
  sdp: RTCSessionDescriptionInit;
}

export interface RtcIceCandidatePayload {
  toUserId: string;
  roomId: string;
  candidate: RTCIceCandidateInit;
}

export interface RtcOfferEvent {
  fromUserId: string;
  roomId: string;
  sdp: RTCSessionDescriptionInit;
}

export interface RtcAnswerEvent {
  fromUserId: string;
  roomId: string;
  sdp: RTCSessionDescriptionInit;
}

export interface RtcIceCandidateEvent {
  fromUserId: string;
  roomId: string;
  candidate: RTCIceCandidateInit;
}

export interface LookupUserAck {
  ok: boolean;
  exists?: boolean;
  online: boolean;
  user?: PeerInfo;
  name?: string;
  error?: string;
}

export const SocketEvents = {
  // Auth (permanent 10-digit number + 4-digit passcode)
  AUTH_CHECK: 'auth:check',
  AUTH_SIGNUP: 'auth:signup',
  AUTH_LOGIN: 'auth:login',
  AUTH_VERIFY: 'auth:verify',
  AUTH_LOGOUT: 'auth:logout',

  // Presence & identity
  REGISTER: 'register',
  USER_LOOKUP: 'user:lookup',
  ONLINE_COUNT: 'presence:count',

  // Direct & conference call signaling
  CALL_INVITE: 'call:invite',
  CALL_INCOMING: 'call:incoming',
  CALL_ACCEPT: 'call:accept',
  CALL_ACCEPTED: 'call:accepted',
  CALL_DECLINE: 'call:decline',
  CALL_HANGUP: 'call:hangup',
  CALL_ENDED: 'call:ended',

  // Active call / room mesh membership
  ROOM_JOIN: 'room:join',
  ROOM_LEAVE: 'room:leave',
  ROOM_PEER_JOINED: 'room:peer-joined',
  ROOM_PEER_LEFT: 'room:peer-left',

  // Peer audio state
  PEER_STATE: 'peer:state',
  PEER_STATE_CHANGED: 'peer:state-changed',

  // WebRTC negotiation
  RTC_OFFER: 'rtc:offer',
  RTC_ANSWER: 'rtc:answer',
  RTC_ICE_CANDIDATE: 'rtc:ice-candidate',
} as const;

export function generateShortId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `${part(4)}-${part(4)}`;
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `SQUAD-${code}`;
}

export function normalizeId(raw: string): string {
  return raw.trim().toUpperCase();
}

export function normalizePhone(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 10);
}

export function isValidPhone(raw: string): boolean {
  return /^\d{10}$/.test(raw.trim());
}

export function isValidPasscode(raw: string): boolean {
  return /^\d{4}$/.test(raw.trim());
}

export function formatPhone(raw: string): string {
  const digits = normalizePhone(raw);
  if (digits.length !== 10) return raw;
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}
