import { io, type Socket } from 'socket.io-client';
import {
  SocketEvents,
  normalizeId,
  type IceServerConfig,
  type PeerInfo,
  type RegisterAck,
  type CallInviteAck,
  type IncomingCallEvent,
  type CallAcceptedEvent,
  type CallEndedEvent,
  type RoomJoinAck,
  type RoomPeerJoinedEvent,
  type RoomPeerLeftEvent,
  type PeerStateChangedEvent,
  type RtcOfferEvent,
  type RtcAnswerEvent,
  type RtcIceCandidateEvent,
  type LookupUserAck,
} from '@voicecall/protocol';
import { EventEmitter } from './EventEmitter.js';
import { AudioController, type AudioOptions } from './AudioController.js';
import { PeerManager } from './PeerManager.js';
import type {
  ParticipantState,
  SessionMode,
  VoiceClientEvents,
  VoiceClientOptions,
} from './types.js';

export class VoiceClient extends EventEmitter<VoiceClientEvents> {
  private options: VoiceClientOptions;
  private socket: Socket | null = null;
  private audio: AudioController;
  private peerManager: PeerManager;

  private selfUser: PeerInfo | null = null;
  private iceServers: IceServerConfig[] = [
    { urls: 'stun:stun.l.google.com:19302' },
  ];

  private mode: SessionMode = 'idle';
  private activeRoomId: string | null = null;
  private activeCallId: string | null = null;
  private remoteCallPeer: PeerInfo | null = null;
  private participants = new Map<string, ParticipantState>();

  private muted = false;
  private deafened = false;

  constructor(options: VoiceClientOptions = {}) {
    super();
    this.options = options;

    this.audio = new AudioController(options.audio, {
      onLocalSpeaking: (isSpeaking, level) => {
        this.emit('localSpeaking', { isSpeaking, level });
      },
      onRemoteSpeaking: (userId, isSpeaking, level) => {
        const p = this.participants.get(userId);
        if (p) {
          p.isSpeaking = isSpeaking;
          p.speakingLevel = level;
          this.emit('participantSpeaking', { userId, isSpeaking, level });
          this.emitParticipants();
        }
      },
    });

    this.peerManager = new PeerManager({
      onOffer: (toUserId, sdp) => {
        if (!this.socket || !this.activeRoomId) return;
        this.socket.emit(SocketEvents.RTC_OFFER, {
          toUserId,
          roomId: this.activeRoomId,
          sdp,
        });
      },
      onAnswer: (toUserId, sdp) => {
        if (!this.socket || !this.activeRoomId) return;
        this.socket.emit(SocketEvents.RTC_ANSWER, {
          toUserId,
          roomId: this.activeRoomId,
          sdp,
        });
      },
      onIceCandidate: (toUserId, candidate) => {
        if (!this.socket || !this.activeRoomId) return;
        this.socket.emit(SocketEvents.RTC_ICE_CANDIDATE, {
          toUserId,
          roomId: this.activeRoomId,
          candidate,
        });
      },
      onRemoteStream: (userId, stream) => {
        this.audio.attachRemoteStream(userId, stream);
      },
      onConnectionStateChange: (userId, state) => {
        const p = this.participants.get(userId);
        if (p) {
          p.connectionState = state;
          this.emitParticipants();
        }
      },
    });
  }

  async connect(): Promise<PeerInfo> {
    if (this.socket?.connected && this.selfUser) {
      return this.selfUser;
    }

    const serverUrl = this.options.serverUrl || window.location.origin;

    this.socket = io(serverUrl, {
      transports: ['websocket', 'polling'],
      autoConnect: true,
    });

    this.bindSocketEvents(this.socket);

    await new Promise<void>((resolve, reject) => {
      if (!this.socket) return reject(new Error('Socket init failed'));
      const onConnect = () => {
        this.socket?.off('connect_error', onErr);
        resolve();
      };
      const onErr = (err: Error) => {
        this.socket?.off('connect', onConnect);
        reject(err);
      };
      this.socket.once('connect', onConnect);
      this.socket.once('connect_error', onErr);
    });

    return this.register();
  }

  private async register(): Promise<PeerInfo> {
    if (!this.socket) throw new Error('Not connected to signaling server.');

    return new Promise<PeerInfo>((resolve, reject) => {
      this.socket!.emit(
        SocketEvents.REGISTER,
        {
          userId: this.options.userId,
          displayName: this.options.displayName,
          gameId: this.options.gameId,
        },
        (ack: RegisterAck) => {
          if (!ack?.ok || !ack.user) {
            const message = ack?.error || 'Failed to register user ID.';
            this.emit('error', { message });
            reject(new Error(message));
            return;
          }

          this.selfUser = ack.user;
          this.iceServers = this.options.iceServers ?? ack.iceServers ?? this.iceServers;
          this.peerManager.setIceServers(this.iceServers);

          this.emit('connected', { user: ack.user, iceServers: this.iceServers });
          resolve(ack.user);
        },
      );
    });
  }

  disconnect(): void {
    this.leave();
    this.socket?.disconnect();
    this.socket = null;
    this.selfUser = null;
  }

  getCurrentUser(): PeerInfo | null {
    return this.selfUser;
  }

  getSession() {
    return {
      mode: this.mode,
      roomId: this.activeRoomId,
      callId: this.activeCallId,
      remotePeer: this.remoteCallPeer,
    };
  }

  getParticipants(): ParticipantState[] {
    return Array.from(this.participants.values());
  }

  async lookupUser(userId: string): Promise<LookupUserAck> {
    if (!this.socket?.connected) throw new Error('Not connected.');
    return new Promise((resolve) => {
      this.socket!.emit(SocketEvents.USER_LOOKUP, normalizeId(userId), (ack: LookupUserAck) => {
        resolve(ack ?? { ok: false, online: false });
      });
    });
  }

  async unlockAudio(): Promise<void> {
    await this.audio.unlockAudio();
  }

  /** Start a direct 1-on-1 call to a specific User ID. */
  async callUser(targetUserId: string): Promise<{ callId: string; roomId: string }> {
    if (!this.socket?.connected) throw new Error('Not connected to server.');
    if (this.mode !== 'idle') {
      this.leave();
    }

    const stream = await this.audio.ensureLocalStream();
    this.peerManager.setLocalStream(stream);

    return new Promise((resolve, reject) => {
      this.socket!.emit(
        SocketEvents.CALL_INVITE,
        { targetUserId: normalizeId(targetUserId) },
        (ack: CallInviteAck) => {
          if (!ack?.ok || !ack.callId || !ack.roomId) {
            const message = ack?.error || 'Could not start call.';
            this.audio.stopLocalStream();
            this.emit('error', { message });
            reject(new Error(message));
            return;
          }

          this.activeCallId = ack.callId;
          this.activeRoomId = ack.roomId;
          this.setMode('calling');
          resolve({ callId: ack.callId, roomId: ack.roomId });
        },
      );
    });
  }

  async acceptIncomingCall(call: IncomingCallEvent): Promise<void> {
    if (!this.socket?.connected) throw new Error('Not connected to server.');
    if (this.mode !== 'idle') {
      this.leave();
    }

    const stream = await this.audio.ensureLocalStream();
    this.peerManager.setLocalStream(stream);

    this.activeCallId = call.callId;
    this.activeRoomId = call.roomId;
    this.remoteCallPeer = call.from;
    this.upsertParticipant(call.from);
    this.setMode('call');

    this.socket.emit(SocketEvents.CALL_ACCEPT, { callId: call.callId });
    this.socket.emit(SocketEvents.ROOM_JOIN, { roomId: call.roomId }, async (ack: RoomJoinAck) => {
      if (ack?.ok && ack.peers) {
        for (const peer of ack.peers) {
          this.upsertParticipant(peer);
          await this.peerManager.createOffer(peer.userId);
        }
      }
    });
  }

  declineIncomingCall(callId: string): void {
    this.socket?.emit(SocketEvents.CALL_DECLINE, { callId });
  }

  /** Join (or create) a squad / conference voice room by Room Code/ID. */
  async joinRoom(roomId: string): Promise<string> {
    if (!this.socket?.connected) throw new Error('Not connected to server.');
    const normalized = normalizeId(roomId);
    if (!normalized) throw new Error('Room ID cannot be empty.');

    if (this.mode !== 'idle') {
      this.leave();
    }

    const stream = await this.audio.ensureLocalStream();
    this.peerManager.setLocalStream(stream);

    return new Promise((resolve, reject) => {
      this.socket!.emit(SocketEvents.ROOM_JOIN, { roomId: normalized }, async (ack: RoomJoinAck) => {
        if (!ack?.ok || !ack.roomId) {
          const message = ack?.error || 'Failed to join room.';
          this.audio.stopLocalStream();
          this.emit('error', { message });
          reject(new Error(message));
          return;
        }

        this.activeRoomId = ack.roomId;
        this.activeCallId = null;
        this.remoteCallPeer = null;
        this.setMode('room');

        const peers = ack.peers ?? [];
        for (const peer of peers) {
          this.upsertParticipant(peer);
          await this.peerManager.createOffer(peer.userId);
        }

        this.broadcastAudioState();
        resolve(ack.roomId);
      });
    });
  }

  /** Leave the current call or squad room. */
  leave(): void {
    if (this.activeCallId) {
      this.socket?.emit(SocketEvents.CALL_HANGUP, { callId: this.activeCallId });
    }
    if (this.activeRoomId) {
      this.socket?.emit(SocketEvents.ROOM_LEAVE, { roomId: this.activeRoomId });
    }

    this.peerManager.closeAll();
    this.audio.stopAll();
    this.participants.clear();
    this.activeCallId = null;
    this.activeRoomId = null;
    this.remoteCallPeer = null;
    this.setMode('idle');
    this.emitParticipants();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.audio.setMuted(muted);
    this.broadcastAudioState();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setDeafened(deafened: boolean): void {
    this.deafened = deafened;
    this.audio.setDeafened(deafened);
    this.broadcastAudioState();
  }

  isDeafened(): boolean {
    return this.deafened;
  }

  /** Adjust volume for a specific player (0.0 to 1.0). Useful for proximity voice in games! */
  setPeerVolume(userId: string, volume: number): void {
    const id = normalizeId(userId);
    this.audio.setPeerVolume(id, volume);
    const p = this.participants.get(id);
    if (p) {
      p.volume = Math.max(0, Math.min(1, volume));
      this.emitParticipants();
    }
  }

  async setAudioOptions(options: Partial<AudioOptions>): Promise<void> {
    await this.audio.setOptions(options);
  }

  async setInputDevice(deviceId: string | undefined): Promise<void> {
    const newStream = await this.audio.setInputDevice(deviceId);
    if (newStream) {
      this.peerManager.setLocalStream(newStream);
    }
  }

  async listAudioInputs(): Promise<MediaDeviceInfo[]> {
    return this.audio.listAudioInputs();
  }

  private broadcastAudioState(): void {
    if (!this.socket || !this.activeRoomId) return;
    this.socket.emit(SocketEvents.PEER_STATE, {
      roomId: this.activeRoomId,
      muted: this.muted,
      deafened: this.deafened,
    });
  }

  private setMode(mode: SessionMode): void {
    this.mode = mode;
    this.emit('sessionChanged', {
      mode: this.mode,
      roomId: this.activeRoomId,
      callId: this.activeCallId,
      remotePeer: this.remoteCallPeer,
    });
  }

  private upsertParticipant(peer: PeerInfo): void {
    const existing = this.participants.get(peer.userId);
    this.participants.set(peer.userId, {
      ...peer,
      isSpeaking: existing?.isSpeaking ?? false,
      speakingLevel: existing?.speakingLevel ?? 0,
      volume: existing?.volume ?? 1,
      connectionState: existing?.connectionState ?? 'connecting',
    });
    this.emitParticipants();
  }

  private removeParticipant(userId: string): void {
    this.peerManager.closePeer(userId);
    this.audio.detachRemoteStream(userId);
    this.participants.delete(userId);
    this.emitParticipants();
  }

  private emitParticipants(): void {
    this.emit('participantsChanged', this.getParticipants());
  }

  private bindSocketEvents(socket: Socket): void {
    socket.on('disconnect', (reason) => {
      this.emit('disconnected', { reason });
    });

    socket.on(SocketEvents.ONLINE_COUNT, (payload: { count: number }) => {
      this.emit('onlineCount', payload);
    });

    socket.on(SocketEvents.CALL_INCOMING, (call: IncomingCallEvent) => {
      this.emit('incomingCall', {
        ...call,
        accept: () => this.acceptIncomingCall(call),
        decline: () => this.declineIncomingCall(call.callId),
      });
    });

    socket.on(SocketEvents.CALL_ACCEPTED, async (event: CallAcceptedEvent) => {
      if (event.callId !== this.activeCallId) return;
      this.activeRoomId = event.roomId;
      this.remoteCallPeer = event.peer;
      this.upsertParticipant(event.peer);
      this.setMode('call');

      socket.emit(SocketEvents.ROOM_JOIN, { roomId: event.roomId }, async (ack: RoomJoinAck) => {
        if (ack?.ok && ack.peers) {
          for (const peer of ack.peers) {
            this.upsertParticipant(peer);
            await this.peerManager.createOffer(peer.userId);
          }
        }
      });
    });

    socket.on(SocketEvents.CALL_ENDED, (event: CallEndedEvent) => {
      if (event.callId === this.activeCallId) {
        this.emit('callEnded', event);
        this.activeCallId = null;
        this.leave();
      }
    });

    socket.on(SocketEvents.ROOM_PEER_JOINED, (event: RoomPeerJoinedEvent) => {
      if (event.roomId !== this.activeRoomId) return;
      this.upsertParticipant(event.peer);
    });

    socket.on(SocketEvents.ROOM_PEER_LEFT, (event: RoomPeerLeftEvent) => {
      if (event.roomId !== this.activeRoomId) return;
      this.removeParticipant(event.userId);
    });

    socket.on(SocketEvents.PEER_STATE_CHANGED, (event: PeerStateChangedEvent) => {
      if (event.roomId !== this.activeRoomId) return;
      const p = this.participants.get(event.userId);
      if (p) {
        p.muted = event.muted;
        p.deafened = event.deafened;
        this.emitParticipants();
      }
    });

    socket.on(SocketEvents.RTC_OFFER, async (event: RtcOfferEvent) => {
      if (event.roomId !== this.activeRoomId) return;
      await this.peerManager.handleOffer(event.fromUserId, event.sdp);
    });

    socket.on(SocketEvents.RTC_ANSWER, async (event: RtcAnswerEvent) => {
      if (event.roomId !== this.activeRoomId) return;
      await this.peerManager.handleAnswer(event.fromUserId, event.sdp);
    });

    socket.on(SocketEvents.RTC_ICE_CANDIDATE, async (event: RtcIceCandidateEvent) => {
      if (event.roomId !== this.activeRoomId) return;
      await this.peerManager.handleIceCandidate(event.fromUserId, event.candidate);
    });
  }
}
