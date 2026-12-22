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
  type PeerInfo,
  type IceServerConfig,
} from '@voicecall/protocol';
