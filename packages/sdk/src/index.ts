export { VoiceClient } from './VoiceClient.js';
export { AudioController, type AudioOptions } from './AudioController.js';
export { PeerManager } from './PeerManager.js';
export type {
  VoiceClientOptions,
  VoiceClientEvents,
  ParticipantState,
  SessionMode,
  IncomingCallHandle,
  SpeakingEvent,
} from './types.js';
export {
  generateShortId,
  generateRoomCode,
  normalizeId,
  normalizePhone,
  isValidPhone,
  isValidPasscode,
  formatPhone,
  type PeerInfo,
  type IceServerConfig,
  type AuthAck,
  type AuthCheckAck,
  type LookupUserAck,
} from '@voicecall/protocol';
