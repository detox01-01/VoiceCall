import { DurableObject } from 'cloudflare:workers';
import {
  SocketEvents,
  generateShortId,
  normalizeId,
  type IceServerConfig,
  type PeerInfo,
  type RegisterPayload,
  type CallInvitePayload,
  type CallRespondPayload,
  type RoomJoinPayload,
  type RoomLeavePayload,
  type PeerStatePayload,
  type RtcOfferPayload,
  type RtcAnswerPayload,
  type RtcIceCandidatePayload,
} from '@voicecall/protocol';

export interface Env {
  SIGNALING_HUB: DurableObjectNamespace<SignalingHub>;
  CORS_ORIGIN?: string;
  TURN_URL?: string;
  TURN_USERNAME?: string;
  TURN_CREDENTIAL?: string;
}

interface WireMessage {
  t: 'emit';
  e: string;
  d?: unknown;
  id?: number;
}

interface PendingCall {
  callId: string;
  roomId: string;
  callerId: string;
  calleeId: string;
  accepted: boolean;
}

interface WsAttachment {
  userId?: string;
  info?: PeerInfo;
  rooms: string[];
  calls: PendingCall[];
}

function corsHeaders(env: Env, origin: string | null): HeadersInit {
  const allowed = env.CORS_ORIGIN ?? '*';
  let allowOrigin = '*';
  if (allowed !== '*' && origin) {
    const list = allowed.split(',').map((s) => s.trim());
    allowOrigin = list.includes(origin) ? origin : list[0] ?? '*';
  }
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

function buildIceServers(env: Env): IceServerConfig[] {
  const servers: IceServerConfig[] = [
    {
      urls: [
        'stun:stun.l.google.com:19302',
        'stun:stun1.l.google.com:19302',
      ],
    },
  ];

  const turnUrl = env.TURN_URL?.trim();
  const turnUsername = env.TURN_USERNAME?.trim();
  const turnCredential = env.TURN_CREDENTIAL?.trim();

  if (turnUrl) {
    servers.push({
      urls: turnUrl.split(',').map((u) => u.trim()).filter(Boolean),
      ...(turnUsername ? { username: turnUsername } : {}),
      ...(turnCredential ? { credential: turnCredential } : {}),
    });
  }

  return servers;
}

export class SignalingHub extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Free hibernation auto-reply for keepalive pings without waking the DO
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const headers = corsHeaders(this.env, request.headers.get('Origin'));

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === '/api/health') {
      const onlineUsers = this.getAllRegistered().length;
      const roomSet = new Set<string>();
      for (const { att } of this.getAllRegistered()) {
        for (const r of att.rooms) roomSet.add(r);
      }
      return Response.json(
        {
          ok: true,
          runtime: 'cloudflare-durable-object',
          onlineUsers,
          activeRooms: roomSet.size,
          turnConfigured: Boolean(this.env.TURN_URL?.trim()),
          timestamp: Date.now(),
        },
        { headers },
      );
    }

    if (url.pathname === '/ws' || url.pathname === '/') {
      const upgrade = request.headers.get('Upgrade');
      if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
        return new Response('VoiceCall Cloudflare Signaling Server is running. Connect via WebSocket at /ws.', {
          status: 200,
          headers,
        });
      }

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);

      const initial: WsAttachment = { rooms: [], calls: [] };
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment(initial);

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not found', { status: 404, headers });
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message !== 'string') return;
    if (message === 'ping') {
      this.safeSendRaw(ws, 'pong');
      return;
    }

    let msg: WireMessage;
    try {
      msg = JSON.parse(message) as WireMessage;
    } catch {
      return;
    }
    if (msg.t !== 'emit' || typeof msg.e !== 'string') return;

    const reply = (data: unknown) => {
      if (typeof msg.id === 'number') {
        this.safeSend(ws, { t: 'ack', id: msg.id, d: data });
      }
    };

    switch (msg.e) {
      case SocketEvents.REGISTER:
        this.onRegister(ws, (msg.d ?? {}) as RegisterPayload, reply);
        break;
      case SocketEvents.USER_LOOKUP:
        this.onLookup(String(msg.d ?? ''), reply);
        break;
      case SocketEvents.CALL_INVITE:
        this.onCallInvite(ws, (msg.d ?? {}) as CallInvitePayload, reply);
        break;
      case SocketEvents.CALL_ACCEPT:
        this.onCallAccept(ws, (msg.d ?? {}) as CallRespondPayload);
        break;
      case SocketEvents.CALL_DECLINE:
        this.onCallDecline(ws, (msg.d ?? {}) as CallRespondPayload);
        break;
      case SocketEvents.CALL_HANGUP:
        this.onCallHangup(ws, (msg.d ?? {}) as CallRespondPayload);
        break;
      case SocketEvents.ROOM_JOIN:
        this.onRoomJoin(ws, (msg.d ?? {}) as RoomJoinPayload, reply);
        break;
      case SocketEvents.ROOM_LEAVE:
        this.onRoomLeave(ws, (msg.d ?? {}) as RoomLeavePayload);
        break;
      case SocketEvents.PEER_STATE:
        this.onPeerState(ws, (msg.d ?? {}) as PeerStatePayload);
        break;
      case SocketEvents.RTC_OFFER:
        this.relayRtc(ws, SocketEvents.RTC_OFFER, (msg.d ?? {}) as RtcOfferPayload);
        break;
      case SocketEvents.RTC_ANSWER:
        this.relayRtc(ws, SocketEvents.RTC_ANSWER, (msg.d ?? {}) as RtcAnswerPayload);
        break;
      case SocketEvents.RTC_ICE_CANDIDATE:
        this.relayRtc(ws, SocketEvents.RTC_ICE_CANDIDATE, (msg.d ?? {}) as RtcIceCandidatePayload);
        break;
    }
  }

  webSocketClose(ws: WebSocket): void {
    this.cleanupSocket(ws);
  }

  webSocketError(ws: WebSocket): void {
    this.cleanupSocket(ws);
  }

  private getAttachment(ws: WebSocket): WsAttachment {
    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (att && Array.isArray(att.rooms)) {
      return { ...att, calls: Array.isArray(att.calls) ? att.calls : [] };
    }
    return { rooms: [], calls: [] };
  }

  private setAttachment(ws: WebSocket, att: WsAttachment): void {
    ws.serializeAttachment(att);
  }

  private getAllRegistered(): Array<{ ws: WebSocket; att: WsAttachment; info: PeerInfo }> {
    const result: Array<{ ws: WebSocket; att: WsAttachment; info: PeerInfo }> = [];
    for (const ws of this.ctx.getWebSockets()) {
      const att = this.getAttachment(ws);
      if (att.userId && att.info) {
        result.push({ ws, att, info: att.info });
      }
    }
    return result;
  }

  private findByUserId(userId: string): { ws: WebSocket; att: WsAttachment; info: PeerInfo } | undefined {
    for (const entry of this.getAllRegistered()) {
      if (entry.info.userId === userId) return entry;
    }
    return undefined;
  }

  private emitEvent(ws: WebSocket, event: string, data: unknown): void {
    this.safeSend(ws, { t: 'event', e: event, d: data });
  }

  private safeSend(ws: WebSocket, payload: unknown): void {
    this.safeSendRaw(ws, JSON.stringify(payload));
  }

  private safeSendRaw(ws: WebSocket, raw: string): void {
    try {
      ws.send(raw);
    } catch {
      // Socket already closed
    }
  }

  private broadcastOnlineCount(): void {
    const count = this.getAllRegistered().length;
    for (const ws of this.ctx.getWebSockets()) {
      this.emitEvent(ws, SocketEvents.ONLINE_COUNT, { count });
    }
  }

  private onRegister(ws: WebSocket, payload: RegisterPayload, reply: (d: unknown) => void): void {
    const requestedId = payload.userId ? normalizeId(payload.userId) : '';
    const userId = requestedId || generateShortId();

    const existing = this.findByUserId(userId);
    if (existing && existing.ws !== ws) {
      reply({
        ok: false,
        error: `User ID "${userId}" is already connected. Try another ID.`,
      });
      return;
    }

    const displayName = (payload.displayName ?? '').trim().slice(0, 32) || userId;
    const gameId = (payload.gameId ?? 'standalone').trim().slice(0, 48) || 'standalone';

    const info: PeerInfo = {
      userId,
      displayName,
      gameId,
      muted: false,
      deafened: false,
    };

    const att = this.getAttachment(ws);
    att.userId = userId;
    att.info = info;
    this.setAttachment(ws, att);

    this.broadcastOnlineCount();

    reply({
      ok: true,
      user: info,
      iceServers: buildIceServers(this.env),
    });
  }

  private onLookup(rawId: string, reply: (d: unknown) => void): void {
    const target = this.findByUserId(normalizeId(rawId));
    reply({
      ok: true,
      online: Boolean(target),
      user: target?.info,
    });
  }

  private onCallInvite(ws: WebSocket, payload: CallInvitePayload, reply: (d: unknown) => void): void {
    const caller = this.getAttachment(ws);
    if (!caller.info) {
      reply({ ok: false, error: 'Not registered yet.' });
      return;
    }

    const targetId = normalizeId(payload.targetUserId ?? '');
    if (!targetId) {
      reply({ ok: false, error: 'Please enter a valid User ID.' });
      return;
    }
    if (targetId === caller.info.userId) {
      reply({ ok: false, error: 'You cannot call yourself.' });
      return;
    }

    const callee = this.findByUserId(targetId);
    if (!callee) {
      reply({ ok: false, error: `User "${targetId}" is offline or not found.` });
      return;
    }

    const callId = crypto.randomUUID();
    const roomId = `CALL-${callId.slice(0, 8).toUpperCase()}`;

    const pending: PendingCall = {
      callId,
      roomId,
      callerId: caller.info.userId,
      calleeId: callee.info.userId,
      accepted: false,
    };

    caller.calls.push(pending);
    this.setAttachment(ws, caller);
    callee.att.calls.push(pending);
    this.setAttachment(callee.ws, callee.att);

    this.emitEvent(callee.ws, SocketEvents.CALL_INCOMING, {
      callId,
      roomId,
      from: caller.info,
    });

    reply({ ok: true, callId, roomId });
  }

  private removeCallFromSocket(ws: WebSocket, callId: string): void {
    const att = this.getAttachment(ws);
    const next = att.calls.filter((c) => c.callId !== callId);
    if (next.length !== att.calls.length) {
      att.calls = next;
      this.setAttachment(ws, att);
    }
  }

  private onCallAccept(ws: WebSocket, payload: CallRespondPayload): void {
    const callee = this.getAttachment(ws);
    const call = callee.calls.find((c) => c.callId === payload.callId);
    if (!callee.info || !call || call.calleeId !== callee.info.userId) return;

    const caller = this.findByUserId(call.callerId);
    if (!caller) {
      this.emitEvent(ws, SocketEvents.CALL_ENDED, {
        callId: call.callId,
        reason: 'offline',
      });
      this.removeCallFromSocket(ws, call.callId);
      return;
    }

    call.accepted = true;
    this.setAttachment(ws, callee);
    const callerCall = caller.att.calls.find((c) => c.callId === call.callId);
    if (callerCall) {
      callerCall.accepted = true;
      this.setAttachment(caller.ws, caller.att);
    }

    this.emitEvent(caller.ws, SocketEvents.CALL_ACCEPTED, {
      callId: call.callId,
      roomId: call.roomId,
      peer: callee.info,
    });
  }

  private onCallDecline(ws: WebSocket, payload: CallRespondPayload): void {
    const callee = this.getAttachment(ws);
    const call = callee.calls.find((c) => c.callId === payload.callId);
    if (!callee.info || !call) return;

    const caller = this.findByUserId(call.callerId);
    if (caller) {
      this.emitEvent(caller.ws, SocketEvents.CALL_ENDED, {
        callId: call.callId,
        reason: 'declined',
        byUserId: callee.info.userId,
      });
      this.removeCallFromSocket(caller.ws, call.callId);
    }
    this.removeCallFromSocket(ws, call.callId);
  }

  private onCallHangup(ws: WebSocket, payload: CallRespondPayload): void {
    const actor = this.getAttachment(ws);
    const call = actor.calls.find((c) => c.callId === payload.callId);
    if (!actor.info || !call) return;

    const otherId = actor.info.userId === call.callerId ? call.calleeId : call.callerId;
    const other = this.findByUserId(otherId);
    if (other) {
      this.emitEvent(other.ws, SocketEvents.CALL_ENDED, {
        callId: call.callId,
        reason: call.accepted ? 'hangup' : 'cancelled',
        byUserId: actor.info.userId,
      });
      this.removeCallFromSocket(other.ws, call.callId);
    }
    this.removeCallFromSocket(ws, call.callId);
  }

  private onRoomJoin(ws: WebSocket, payload: RoomJoinPayload, reply: (d: unknown) => void): void {
    const att = this.getAttachment(ws);
    if (!att.info) {
      reply({ ok: false, error: 'Not registered yet.' });
      return;
    }

    const roomId = normalizeId(payload.roomId ?? '');
    if (!roomId) {
      reply({ ok: false, error: 'Please enter a valid Room ID.' });
      return;
    }

    if (!att.rooms.includes(roomId)) {
      att.rooms.push(roomId);
      this.setAttachment(ws, att);
    }

    const existingPeers: PeerInfo[] = [];
    for (const entry of this.getAllRegistered()) {
      if (entry.ws === ws) continue;
      if (!entry.att.rooms.includes(roomId)) continue;
      existingPeers.push(entry.info);
      this.emitEvent(entry.ws, SocketEvents.ROOM_PEER_JOINED, {
        roomId,
        peer: att.info,
      });
    }

    reply({ ok: true, roomId, peers: existingPeers });
  }

  private onRoomLeave(ws: WebSocket, payload: RoomLeavePayload): void {
    const att = this.getAttachment(ws);
    if (!att.info) return;

    const roomId = normalizeId(payload.roomId ?? '');
    if (!roomId) return;

    att.rooms = att.rooms.filter((r) => r !== roomId);
    this.setAttachment(ws, att);

    for (const entry of this.getAllRegistered()) {
      if (entry.ws === ws) continue;
      if (!entry.att.rooms.includes(roomId)) continue;
      this.emitEvent(entry.ws, SocketEvents.ROOM_PEER_LEFT, {
        roomId,
        userId: att.info.userId,
      });
    }
  }

  private onPeerState(ws: WebSocket, payload: PeerStatePayload): void {
    const att = this.getAttachment(ws);
    if (!att.info) return;

    att.info.muted = Boolean(payload.muted);
    att.info.deafened = Boolean(payload.deafened);
    this.setAttachment(ws, att);

    const roomId = normalizeId(payload.roomId ?? '');
    if (!roomId) return;

    for (const entry of this.getAllRegistered()) {
      if (entry.ws === ws) continue;
      if (!entry.att.rooms.includes(roomId)) continue;
      this.emitEvent(entry.ws, SocketEvents.PEER_STATE_CHANGED, {
        roomId,
        userId: att.info.userId,
        muted: att.info.muted,
        deafened: att.info.deafened,
      });
    }
  }

  private relayRtc(
    ws: WebSocket,
    event: string,
    payload: RtcOfferPayload | RtcAnswerPayload | RtcIceCandidatePayload,
  ): void {
    const from = this.getAttachment(ws);
    const to = this.findByUserId(normalizeId(payload.toUserId ?? ''));
    if (!from.info || !to) return;

    const out: Record<string, unknown> = {
      fromUserId: from.info.userId,
      roomId: normalizeId(payload.roomId),
    };
    if ('sdp' in payload) out.sdp = payload.sdp;
    if ('candidate' in payload) out.candidate = payload.candidate;

    this.emitEvent(to.ws, event, out);
  }

  private cleanupSocket(ws: WebSocket): void {
    const att = this.getAttachment(ws);
    if (!att.info) return;
    const userId = att.info.userId;

    // Clear rooms on this socket first
    const leftRooms = [...att.rooms];
    const leftCalls = [...att.calls];
    att.rooms = [];
    att.calls = [];
    att.userId = undefined;
    att.info = undefined;
    this.setAttachment(ws, att);

    for (const roomId of leftRooms) {
      for (const entry of this.getAllRegistered()) {
        if (!entry.att.rooms.includes(roomId)) continue;
        this.emitEvent(entry.ws, SocketEvents.ROOM_PEER_LEFT, {
          roomId,
          userId,
        });
      }
    }

    for (const call of leftCalls) {
      const otherId = call.callerId === userId ? call.calleeId : call.callerId;
      const other = this.findByUserId(otherId);
      if (other) {
        this.emitEvent(other.ws, SocketEvents.CALL_ENDED, {
          callId: call.callId,
          reason: 'offline',
          byUserId: userId,
        });
        this.removeCallFromSocket(other.ws, call.callId);
      }
    }

    this.broadcastOnlineCount();
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: corsHeaders(env, request.headers.get('Origin')),
      });
    }

    // Route all signaling traffic to a single global Durable Object hub
    const id = env.SIGNALING_HUB.idFromName('global-hub');
    const stub = env.SIGNALING_HUB.get(id);
    return stub.fetch(request);
  },
};
