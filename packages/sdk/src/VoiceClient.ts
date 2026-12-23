import {
  SocketEvents,
  normalizeId,
  type IceServerConfig,
  type PeerInfo,
  type AuthCheckAck,
  type AuthAck,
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
import { WsTransport } from './WsTransport.js';
import type {
  ParticipantState,
  SessionMode,
  VoiceClientEvents,
  VoiceClientOptions,
} from './types.js';

export class VoiceClient extends EventEmitter<VoiceClientEvents> {
  private options: VoiceClientOptions;
  private socket: WsTransport | null = null;
  private audio: AudioController;
  private peerManager: PeerManager;

  private selfUser: PeerInfo | null = null;
  private iceServers: IceServerConfig[] = [
    {
      urls: [
        'stun:stun.l.google.com:19302',
        'stun:stun1.l.google.com:19302',
        'stun:stun.cloudflare.com:3478',
      ],
    },
  ];

  private mode: SessionMode = 'idle';
  private activeRoomId: string | null = null;
  private activeCallId: string | null = null;
  private remoteCallPeer: PeerInfo | null = null;
  private pendingConferenceCallIds = new Set<string>();
  private participants = new Map<string, ParticipantState>();

  private muted = false;
  private deafened = false;
  private manuallyDisconnected = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;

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

  /** Opens WebSocket connection only (used by auth screen before login). */
  async connectSocket(): Promise<void> {
    this.manuallyDisconnected = false;
    if (this.socket?.connected) return;
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    const serverUrl = this.options.serverUrl || window.location.origin;
    this.socket = new WsTransport(serverUrl);
    this.bindSocketEvents(this.socket);
    await this.socket.connect();
    this.reconnectAttempts = 0;
  }

  /** Re-establish signaling connection if suspended by mobile screen lock or network switch. */
  async reconnectNow(): Promise<void> {
    if (this.manuallyDisconnected || this.socket?.connected) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (!this.options.authToken && !this.selfUser) return;

    try {
      await this.connectSocket();
      await this.register();

      // If we were in an active call/room when the phone locked, seamlessly rejoin & re-sync
      if (this.activeRoomId && this.mode !== 'idle') {
        this.socket?.emit(SocketEvents.ROOM_JOIN, { roomId: this.activeRoomId }, async (raw) => {
          const ack = raw as RoomJoinAck;
          if (ack?.ok && ack.peers) {
            for (const peer of ack.peers) {
              this.upsertParticipant(peer);
              await this.peerManager.createOffer(peer.userId);
            }
          }
          this.broadcastAudioState();
        });
      }
      await this.audio.unlockAudio();
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.manuallyDisconnected || this.reconnectTimer) return;
    if (!this.options.authToken && !this.selfUser) return;
    const delay = Math.min(15000, 1000 * Math.pow(1.6, this.reconnectAttempts++));
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.reconnectNow();
    }, delay);
  }

  /** Check if a 10-digit phone number is already registered. */
  async checkPhoneNumber(phone: string): Promise<AuthCheckAck> {
    await this.connectSocket();
    return new Promise((resolve) => {
      this.socket!.emit(SocketEvents.AUTH_CHECK, { phone }, (raw) => {
        resolve((raw as AuthCheckAck) ?? { ok: false, exists: false, error: 'Request failed.' });
      });
    });
  }

  /** Sign up a new permanent 10-digit number with name + 4-digit passcode. */
  async signup(phone: string, name: string, passcode: string): Promise<AuthAck> {
    await this.connectSocket();
    const res = await new Promise<AuthAck>((resolve) => {
      this.socket!.emit(SocketEvents.AUTH_SIGNUP, { phone, name, passcode }, (raw) => {
        resolve((raw as AuthAck) ?? { ok: false, error: 'Signup failed.' });
      });
    });
    if (res.ok && res.token) {
      this.options.authToken = res.token;
    }
    return res;
  }

  /** Log in to an existing 10-digit number with 4-digit passcode. */
  async login(phone: string, passcode: string): Promise<AuthAck> {
    await this.connectSocket();
    const res = await new Promise<AuthAck>((resolve) => {
      this.socket!.emit(SocketEvents.AUTH_LOGIN, { phone, passcode }, (raw) => {
        resolve((raw as AuthAck) ?? { ok: false, error: 'Login failed.' });
      });
    });
    if (res.ok && res.token) {
      this.options.authToken = res.token;
    }
    return res;
  }

  /** Verify an existing saved session token. */
  async verifySession(token: string): Promise<AuthAck> {
    await this.connectSocket();
    const res = await new Promise<AuthAck>((resolve) => {
      this.socket!.emit(SocketEvents.AUTH_VERIFY, { token }, (raw) => {
        resolve((raw as AuthAck) ?? { ok: false, error: 'Verification failed.' });
      });
    });
    if (res.ok && res.token) {
      this.options.authToken = res.token;
    }
    return res;
  }

  /** Log out and invalidate the current session token on the server. */
  async logout(token?: string): Promise<void> {
    this.leave();
    if (this.socket?.connected) {
      await new Promise<void>((resolve) => {
        this.socket!.emit(SocketEvents.AUTH_LOGOUT, { token: token || this.options.authToken || '' }, () => resolve());
      });
    }
    this.options.authToken = undefined;
    this.selfUser = null;
  }

  async connect(authToken?: string): Promise<PeerInfo> {
    if (authToken) this.options.authToken = authToken;
    if (this.socket?.connected && this.selfUser && (!authToken || this.selfUser.authenticated)) {
      return this.selfUser;
    }

    await this.connectSocket();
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
          authToken: this.options.authToken,
        },
        (raw) => {
          const ack = raw as RegisterAck;
          if (!ack?.ok || !ack.user) {
            const message = ack?.error || 'Failed to register.';
            if (ack?.authInvalid) {
              this.emit('authInvalid', { message });
            } else {
              this.emit('error', { message });
            }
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
    this.manuallyDisconnected = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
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
      this.socket!.emit(SocketEvents.USER_LOOKUP, normalizeId(userId), (raw) => {
        const ack = raw as LookupUserAck;
        resolve(ack ?? { ok: false, online: false });
      });
    });
  }

  async unlockAudio(): Promise<void> {
    await this.audio.unlockAudio();
  }

  /** Start a direct 1-on-1 call to a specific 10-digit number / User ID. */
  async callUser(targetUserId: string): Promise<{ callId: string; roomId: string; target?: PeerInfo }> {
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
        (raw) => {
          const ack = raw as CallInviteAck;
          if (!ack?.ok || !ack.callId || !ack.roomId) {
            const message = ack?.error || 'Could not start call.';
            this.audio.stopLocalStream();
            this.emit('error', { message });
            reject(new Error(message));
            return;
          }

          this.activeCallId = ack.callId;
          this.activeRoomId = ack.roomId;
          this.remoteCallPeer = ack.target ?? null;
          this.setMode('calling');

          // Caller joins the room immediately so when callee accepts & joins,
          // callee deterministically initiates WebRTC offers (zero glare!).
          this.socket!.emit(SocketEvents.ROOM_JOIN, { roomId: ack.roomId }, () => {
            this.broadcastAudioState();
          });

          resolve({ callId: ack.callId, roomId: ack.roomId, target: ack.target });
        },
      );
    });
  }

  /** Add another person into the currently active 1-on-1 or conference call. */
  async addParticipantToCall(targetUserId: string): Promise<{ callId: string; target?: PeerInfo }> {
    if (!this.socket?.connected) throw new Error('Not connected to server.');
    if (!this.activeRoomId || (this.mode !== 'call' && this.mode !== 'calling')) {
      throw new Error('You must be in an active call to add someone.');
    }

    return new Promise((resolve, reject) => {
      this.socket!.emit(
        SocketEvents.CALL_INVITE,
        {
          targetUserId: normalizeId(targetUserId),
          roomId: this.activeRoomId,
          isConference: true,
        },
        (raw) => {
          const ack = raw as CallInviteAck;
          if (!ack?.ok || !ack.callId) {
            const message = ack?.error || 'Could not add user to call.';
            this.emit('error', { message });
            reject(new Error(message));
            return;
          }

          this.pendingConferenceCallIds.add(ack.callId);
          resolve({ callId: ack.callId, target: ack.target });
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
    if (call.existingParticipants) {
      for (const peer of call.existingParticipants) {
        if (peer.userId !== this.selfUser?.userId) {
          this.upsertParticipant(peer);
        }
      }
    }
    this.setMode('call');

    this.socket.emit(SocketEvents.CALL_ACCEPT, { callId: call.callId, roomId: call.roomId });
    this.socket.emit(SocketEvents.ROOM_JOIN, { roomId: call.roomId }, async (raw) => {
      const ack = raw as RoomJoinAck;
      if (ack?.ok && ack.peers) {
        for (const peer of ack.peers) {
          this.upsertParticipant(peer);
          await this.peerManager.createOffer(peer.userId);
        }
      }
      this.broadcastAudioState();
    });
  }

  declineIncomingCall(callId: string): void {
    this.socket?.emit(SocketEvents.CALL_DECLINE, { callId });
  }

  /** Join an accepted call room directly (used when Android lock-screen Answer hands off to WebView). */
  async joinAcceptedCallRoom(roomId: string, remotePeer?: PeerInfo): Promise<void> {
    if (!this.socket?.connected) throw new Error('Not connected to server.');
    const normalized = normalizeId(roomId);
    if (!normalized) throw new Error('Invalid call room.');

    if (this.mode !== 'idle') {
      this.leave();
    }

    const stream = await this.audio.ensureLocalStream();
    this.peerManager.setLocalStream(stream);

    this.activeRoomId = normalized;
    this.activeCallId = null;
    this.remoteCallPeer = remotePeer ?? null;
    if (remotePeer) this.upsertParticipant(remotePeer);
    this.setMode('call');

    await new Promise<void>((resolve, reject) => {
      this.socket!.emit(SocketEvents.ROOM_JOIN, { roomId: normalized }, async (raw) => {
        const ack = raw as RoomJoinAck;
        if (!ack?.ok) {
          reject(new Error(ack?.error || 'Could not join call.'));
          return;
        }
        const peers = ack.peers ?? [];
        for (const peer of peers) {
          this.upsertParticipant(peer);
          await this.peerManager.createOffer(peer.userId);
        }
        this.broadcastAudioState();
        resolve();
      });
    });
  }

  /** Join (or create) a voice room by code (for game SDK compatibility). */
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
      this.socket!.emit(SocketEvents.ROOM_JOIN, { roomId: normalized }, async (raw) => {
        const ack = raw as RoomJoinAck;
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

  /** Leave the current call or room. In a 3+ person conference call, others stay connected. */
  leave(): void {
    if (this.activeCallId) {
      this.socket?.emit(SocketEvents.CALL_HANGUP, {
        callId: this.activeCallId,
        roomId: this.activeRoomId ?? undefined,
      });
    }
    if (this.activeRoomId) {
      this.socket?.emit(SocketEvents.ROOM_LEAVE, { roomId: this.activeRoomId });
    }

    this.pendingConferenceCallIds.clear();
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
    const newStream = await this.audio.setOptions(options);
    if (newStream) {
      this.peerManager.setLocalStream(newStream);
    }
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

  private upsertParticipant(peer: PeerInfo): boolean {
    const isNew = !this.participants.has(peer.userId);
    const existing = this.participants.get(peer.userId);
    this.participants.set(peer.userId, {
      ...peer,
      isSpeaking: existing?.isSpeaking ?? false,
      speakingLevel: existing?.speakingLevel ?? 0,
      volume: existing?.volume ?? 0.6,
      connectionState: existing?.connectionState ?? 'connecting',
    });
    this.emitParticipants();
    return isNew;
  }

  private removeParticipant(userId: string): void {
    const existing = this.participants.get(userId);
    this.peerManager.closePeer(userId);
    this.audio.detachRemoteStream(userId);
    this.participants.delete(userId);
    this.emitParticipants();
    if (existing) {
      this.emit('participantLeft', { userId, displayName: existing.displayName });
    }
    if (this.mode === 'call' && this.participants.size === 0) {
      this.leave();
    }
  }

  private emitParticipants(): void {
    this.emit('participantsChanged', this.getParticipants());
  }

  private bindSocketEvents(socket: WsTransport): void {
    socket.on('disconnect', (raw) => {
      const reason = String(raw ?? 'connection_closed');
      this.emit('disconnected', { reason });
      if (!this.manuallyDisconnected && reason !== 'client_disconnect' && reason !== 'replaced_by_new_session') {
        this.scheduleReconnect();
      }
    });

    socket.on(SocketEvents.ONLINE_COUNT, (raw) => {
      this.emit('onlineCount', raw as { count: number });
    });

    socket.on(SocketEvents.CALL_INCOMING, (raw) => {
      const call = raw as IncomingCallEvent;
      this.emit('incomingCall', {
        ...call,
        accept: () => this.acceptIncomingCall(call),
        decline: () => this.declineIncomingCall(call.callId),
      });
    });

    socket.on(SocketEvents.CALL_ACCEPTED, (raw) => {
      const event = raw as CallAcceptedEvent;
      if (event.isConference) {
        this.pendingConferenceCallIds.delete(event.callId);
        this.upsertParticipant(event.peer);
        return;
      }
      if (event.callId !== this.activeCallId) return;
      this.activeRoomId = event.roomId;
      this.remoteCallPeer = event.peer;
      this.upsertParticipant(event.peer);
      this.setMode('call');
    });

    socket.on(SocketEvents.CALL_ENDED, (raw) => {
      const event = raw as CallEndedEvent;
      if (this.pendingConferenceCallIds.has(event.callId)) {
        this.pendingConferenceCallIds.delete(event.callId);
        this.emit('conferenceInviteEnded', event);
        return;
      }
      if (event.callId === this.activeCallId) {
        this.emit('callEnded', event);
        this.activeCallId = null;
        this.leave();
      }
    });

    socket.on(SocketEvents.ROOM_PEER_JOINED, (raw) => {
      const event = raw as RoomPeerJoinedEvent;
      if (event.roomId !== this.activeRoomId) return;
      const isNew = this.upsertParticipant(event.peer);
      if (this.mode === 'calling') {
        this.remoteCallPeer = event.peer;
        this.setMode('call');
      }
      if (isNew) {
        this.emit('participantJoined', event.peer);
      }
    });

    socket.on(SocketEvents.ROOM_PEER_LEFT, (raw) => {
      const event = raw as RoomPeerLeftEvent;
      if (event.roomId !== this.activeRoomId) return;
      this.removeParticipant(event.userId);
    });

    socket.on(SocketEvents.PEER_STATE_CHANGED, (raw) => {
      const event = raw as PeerStateChangedEvent;
      if (event.roomId !== this.activeRoomId) return;
      const p = this.participants.get(event.userId);
      if (p) {
        p.muted = event.muted;
        p.deafened = event.deafened;
        this.emitParticipants();
      }
    });

    socket.on(SocketEvents.RTC_OFFER, async (raw) => {
      const event = raw as RtcOfferEvent;
      if (event.roomId !== this.activeRoomId) return;
      await this.peerManager.handleOffer(event.fromUserId, event.sdp);
    });

    socket.on(SocketEvents.RTC_ANSWER, async (raw) => {
      const event = raw as RtcAnswerEvent;
      if (event.roomId !== this.activeRoomId) return;
      await this.peerManager.handleAnswer(event.fromUserId, event.sdp);
    });

    socket.on(SocketEvents.RTC_ICE_CANDIDATE, async (raw) => {
      const event = raw as RtcIceCandidateEvent;
      if (event.roomId !== this.activeRoomId) return;
      await this.peerManager.handleIceCandidate(event.fromUserId, event.candidate);
    });
  }
}
