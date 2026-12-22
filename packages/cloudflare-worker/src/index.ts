import { DurableObject } from 'cloudflare:workers';
import {
  SocketEvents,
  generateShortId,
  normalizeId,
  normalizePhone,
  isValidPhone,
  isValidPasscode,
  type IceServerConfig,
  type PeerInfo,
  type AuthCheckPayload,
  type AuthSignupPayload,
  type AuthLoginPayload,
  type AuthVerifyPayload,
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
  isConference: boolean;
}

interface WsAttachment {
  userId?: string;
  info?: PeerInfo;
  authenticated?: boolean;
  authToken?: string;
  rooms: string[];
  calls: PendingCall[];
}

interface UserRow {
  phone: string;
  name: string;
  salt: string;
  passcode_hash: string;
  created_at: number;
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

function randomHex(byteLength = 16): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPasscode(passcode: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${passcode}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export class SignalingHub extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.initSchema();
  }

  private initSchema(): void {
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS users (
        phone TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        salt TEXT NOT NULL,
        passcode_hash TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        phone TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
    `);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const headers = corsHeaders(this.env, request.headers.get('Origin'));

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === '/api/health') {
      const registered = this.getAllRegistered();
      const roomSet = new Set<string>();
      for (const { att } of registered) {
        for (const r of att.rooms) roomSet.add(r);
      }
      const totalRow = this.ctx.storage.sql.exec('SELECT COUNT(*) AS count FROM users').toArray()[0] as { count: number } | undefined;
      return Response.json(
        {
          ok: true,
          runtime: 'cloudflare-durable-object',
          authEnabled: true,
          registeredAccounts: Number(totalRow?.count ?? 0),
          onlineUsers: registered.length,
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

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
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
      case SocketEvents.AUTH_CHECK:
        this.onAuthCheck((msg.d ?? {}) as AuthCheckPayload, reply);
        break;
      case SocketEvents.AUTH_SIGNUP:
        await this.onAuthSignup((msg.d ?? {}) as AuthSignupPayload, reply);
        break;
      case SocketEvents.AUTH_LOGIN:
        await this.onAuthLogin((msg.d ?? {}) as AuthLoginPayload, reply);
        break;
      case SocketEvents.AUTH_VERIFY:
        this.onAuthVerify((msg.d ?? {}) as AuthVerifyPayload, reply);
        break;
      case SocketEvents.AUTH_LOGOUT:
        this.onAuthLogout(ws, (msg.d ?? {}) as AuthVerifyPayload, reply);
        break;
      case SocketEvents.REGISTER:
        this.onRegister(ws, (msg.d ?? {}) as RegisterPayload, reply);
        break;
      case SocketEvents.USER_LOOKUP:
        this.onLookup(ws, String(msg.d ?? ''), reply);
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

  private getUserRow(phone: string): UserRow | undefined {
    const rows = this.ctx.storage.sql
      .exec('SELECT phone, name, salt, passcode_hash, created_at FROM users WHERE phone = ?', phone)
      .toArray() as unknown as UserRow[];
    return rows[0];
  }

  private getSessionUser(token: string): { phone: string; name: string } | undefined {
    if (!token) return undefined;
    const rows = this.ctx.storage.sql
      .exec(
        'SELECT u.phone, u.name FROM sessions s JOIN users u ON u.phone = s.phone WHERE s.token = ?',
        token,
      )
      .toArray() as unknown as Array<{ phone: string; name: string }>;
    return rows[0];
  }

  private createSession(phone: string): string {
    const token = randomHex(24);
    this.ctx.storage.sql.exec(
      'INSERT INTO sessions (token, phone, created_at) VALUES (?, ?, ?)',
      token,
      phone,
      Date.now(),
    );
    return token;
  }

  private onAuthCheck(payload: AuthCheckPayload, reply: (d: unknown) => void): void {
    const phone = normalizePhone(payload.phone ?? '');
    if (!isValidPhone(phone)) {
      reply({ ok: false, exists: false, error: 'Enter a valid 10-digit number.' });
      return;
    }
    const row = this.getUserRow(phone);
    reply({
      ok: true,
      exists: Boolean(row),
      name: row?.name,
    });
  }

  private async onAuthSignup(payload: AuthSignupPayload, reply: (d: unknown) => void): Promise<void> {
    const phone = normalizePhone(payload.phone ?? '');
    const name = (payload.name ?? '').trim().slice(0, 32);
    const passcode = (payload.passcode ?? '').trim();

    if (!isValidPhone(phone)) {
      reply({ ok: false, error: 'Phone number must be exactly 10 digits.' });
      return;
    }
    if (name.length < 2) {
      reply({ ok: false, error: 'Please enter your name (at least 2 characters).' });
      return;
    }
    if (!isValidPasscode(passcode)) {
      reply({ ok: false, error: 'Passcode must be exactly 4 digits.' });
      return;
    }
    if (this.getUserRow(phone)) {
      reply({ ok: false, error: 'This number is already registered. Please log in.' });
      return;
    }

    const salt = randomHex(16);
    const hash = await hashPasscode(passcode, salt);
    this.ctx.storage.sql.exec(
      'INSERT INTO users (phone, name, salt, passcode_hash, created_at) VALUES (?, ?, ?, ?, ?)',
      phone,
      name,
      salt,
      hash,
      Date.now(),
    );

    const token = this.createSession(phone);
    reply({
      ok: true,
      token,
      user: { phone, name },
    });
  }

  private async onAuthLogin(payload: AuthLoginPayload, reply: (d: unknown) => void): Promise<void> {
    const phone = normalizePhone(payload.phone ?? '');
    const passcode = (payload.passcode ?? '').trim();

    if (!isValidPhone(phone)) {
      reply({ ok: false, error: 'Phone number must be exactly 10 digits.' });
      return;
    }
    if (!isValidPasscode(passcode)) {
      reply({ ok: false, error: 'Passcode must be exactly 4 digits.' });
      return;
    }

    const row = this.getUserRow(phone);
    if (!row) {
      reply({ ok: false, error: 'Number not found. Create an account instead.' });
      return;
    }

    const expected = await hashPasscode(passcode, row.salt);
    if (expected !== row.passcode_hash) {
      reply({ ok: false, error: 'Incorrect 4-digit passcode.' });
      return;
    }

    const token = this.createSession(phone);
    reply({
      ok: true,
      token,
      user: { phone: row.phone, name: row.name },
    });
  }

  private onAuthVerify(payload: AuthVerifyPayload, reply: (d: unknown) => void): void {
    const user = this.getSessionUser(payload.token ?? '');
    if (!user) {
      reply({ ok: false, error: 'Session expired. Please log in again.' });
      return;
    }
    reply({ ok: true, token: payload.token, user });
  }

  private onAuthLogout(ws: WebSocket, payload: AuthVerifyPayload, reply: (d: unknown) => void): void {
    const token = payload.token || this.getAttachment(ws).authToken;
    if (token) {
      this.ctx.storage.sql.exec('DELETE FROM sessions WHERE token = ?', token);
    }
    this.cleanupSocket(ws);
    reply({ ok: true });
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

  private getRoomMembers(roomId: string, excludeWs?: WebSocket): Array<{ ws: WebSocket; att: WsAttachment; info: PeerInfo }> {
    const members: Array<{ ws: WebSocket; att: WsAttachment; info: PeerInfo }> = [];
    for (const entry of this.getAllRegistered()) {
      if (excludeWs && entry.ws === excludeWs) continue;
      if (entry.att.rooms.includes(roomId)) members.push(entry);
    }
    return members;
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
    const gameId = (payload.gameId ?? 'standalone').trim().slice(0, 48) || 'standalone';

    let userId: string;
    let displayName: string;
    let authenticated = false;

    if (payload.authToken) {
      const sessionUser = this.getSessionUser(payload.authToken);
      if (!sessionUser) {
        reply({
          ok: false,
          authInvalid: true,
          error: 'Invalid or expired login session. Please sign in again.',
        });
        return;
      }
      userId = sessionUser.phone;
      displayName = sessionUser.name;
      authenticated = true;
    } else if (gameId !== 'standalone') {
      // Headless game SDK compatibility (rooms/proximity voice)
      const requestedId = payload.userId ? normalizeId(payload.userId) : '';
      userId = requestedId || generateShortId();
      displayName = (payload.displayName ?? '').trim().slice(0, 32) || userId;
    } else {
      reply({
        ok: false,
        authInvalid: true,
        error: 'Please log in with your 10-digit number and passcode.',
      });
      return;
    }

    // If the same authenticated user opens a fresh session/tab, replace stale connection cleanly
    const existing = this.findByUserId(userId);
    if (existing && existing.ws !== ws) {
      if (authenticated) {
        this.cleanupSocket(existing.ws);
        try {
          existing.ws.close(1000, 'replaced_by_new_session');
        } catch {
          // Ignore
        }
      } else {
        reply({
          ok: false,
          error: `User ID "${userId}" is already connected. Try another ID.`,
        });
        return;
      }
    }

    const info: PeerInfo = {
      userId,
      displayName,
      gameId,
      muted: false,
      deafened: false,
      authenticated,
    };

    const att = this.getAttachment(ws);
    att.userId = userId;
    att.info = info;
    att.authenticated = authenticated;
    att.authToken = payload.authToken;
    this.setAttachment(ws, att);

    this.broadcastOnlineCount();

    reply({
      ok: true,
      user: info,
      iceServers: buildIceServers(this.env),
    });
  }

  private onLookup(ws: WebSocket, rawId: string, reply: (d: unknown) => void): void {
    const caller = this.getAttachment(ws);
    if (!caller.authenticated) {
      reply({ ok: false, online: false, error: 'Please log in first.' });
      return;
    }

    const cleanedPhone = normalizePhone(rawId);
    const idToLookup = cleanedPhone.length === 10 ? cleanedPhone : normalizeId(rawId);
    const account = isValidPhone(idToLookup) ? this.getUserRow(idToLookup) : undefined;
    const onlineEntry = this.findByUserId(idToLookup);

    reply({
      ok: true,
      exists: Boolean(account || onlineEntry),
      online: Boolean(onlineEntry),
      name: onlineEntry?.info.displayName ?? account?.name,
      user: onlineEntry?.info,
    });
  }

  private onCallInvite(ws: WebSocket, payload: CallInvitePayload, reply: (d: unknown) => void): void {
    const caller = this.getAttachment(ws);
    if (!caller.info || !caller.authenticated) {
      reply({ ok: false, error: 'Please log in before making a call.' });
      return;
    }

    const rawTarget = payload.targetUserId ?? '';
    const cleaned = normalizePhone(rawTarget);
    const targetId = isValidPhone(cleaned) ? cleaned : normalizeId(rawTarget);

    if (!targetId || (caller.info.gameId === 'standalone' && !isValidPhone(targetId))) {
      reply({ ok: false, error: 'Enter a valid 10-digit phone number.' });
      return;
    }
    if (targetId === caller.info.userId) {
      reply({ ok: false, error: 'You cannot call your own number.' });
      return;
    }

    const callee = this.findByUserId(targetId);
    if (!callee) {
      const account = this.getUserRow(targetId);
      reply({
        ok: false,
        error: account
          ? `${account.name} (${targetId}) is currently offline.`
          : `No user found with number ${targetId}.`,
      });
      return;
    }

    const isConference = Boolean(payload.roomId);
    const roomId = payload.roomId ? normalizeId(payload.roomId) : `CALL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

    if (isConference && callee.att.rooms.includes(roomId)) {
      reply({ ok: false, error: `${callee.info.displayName} is already in this call.` });
      return;
    }

    const existingParticipants = isConference ? this.getRoomMembers(roomId).map((m) => m.info) : [caller.info];

    const callId = crypto.randomUUID();
    const pending: PendingCall = {
      callId,
      roomId,
      callerId: caller.info.userId,
      calleeId: callee.info.userId,
      accepted: false,
      isConference,
    };

    caller.calls.push(pending);
    this.setAttachment(ws, caller);
    callee.att.calls.push(pending);
    this.setAttachment(callee.ws, callee.att);

    this.emitEvent(callee.ws, SocketEvents.CALL_INCOMING, {
      callId,
      roomId,
      from: caller.info,
      isConference,
      existingParticipants,
    });

    reply({ ok: true, callId, roomId, target: callee.info });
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
      isConference: call.isConference,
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
        byName: callee.info.displayName,
      });
      this.removeCallFromSocket(caller.ws, call.callId);
    }
    this.removeCallFromSocket(ws, call.callId);
  }

  private onCallHangup(ws: WebSocket, payload: CallRespondPayload): void {
    const actor = this.getAttachment(ws);
    const call = actor.calls.find((c) => c.callId === payload.callId);
    if (!actor.info || !call) return;

    const roomMembers = this.getRoomMembers(call.roomId, ws);

    // If 2+ OTHER people are still talking in this conference call, keep them connected!
    if (roomMembers.length >= 2 && call.accepted) {
      this.removeCallFromSocket(ws, call.callId);
      return;
    }

    const otherId = actor.info.userId === call.callerId ? call.calleeId : call.callerId;
    const other = this.findByUserId(otherId);
    if (other && (!call.accepted || roomMembers.length <= 1)) {
      this.emitEvent(other.ws, SocketEvents.CALL_ENDED, {
        callId: call.callId,
        reason: call.accepted ? 'hangup' : 'cancelled',
        byUserId: actor.info.userId,
        byName: actor.info.displayName,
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

    const alreadyIn = att.rooms.includes(roomId);
    if (!alreadyIn) {
      att.rooms.push(roomId);
      this.setAttachment(ws, att);
    }

    const existingPeers: PeerInfo[] = [];
    for (const entry of this.getAllRegistered()) {
      if (entry.ws === ws) continue;
      if (!entry.att.rooms.includes(roomId)) continue;
      existingPeers.push(entry.info);
      if (!alreadyIn) {
        this.emitEvent(entry.ws, SocketEvents.ROOM_PEER_JOINED, {
          roomId,
          peer: att.info,
        });
      }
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
    const userName = att.info.displayName;

    const leftRooms = [...att.rooms];
    const leftCalls = [...att.calls];
    att.rooms = [];
    att.calls = [];
    att.userId = undefined;
    att.info = undefined;
    att.authenticated = false;
    this.setAttachment(ws, att);

    for (const roomId of leftRooms) {
      const remaining = this.getRoomMembers(roomId);
      for (const entry of remaining) {
        this.emitEvent(entry.ws, SocketEvents.ROOM_PEER_LEFT, {
          roomId,
          userId,
        });
      }
    }

    for (const call of leftCalls) {
      const remaining = this.getRoomMembers(call.roomId);
      // If 2+ people remain in conference call, only remove this socket's call record
      if (call.accepted && remaining.length >= 2) {
        continue;
      }
      const otherId = call.callerId === userId ? call.calleeId : call.callerId;
      const other = this.findByUserId(otherId);
      if (other) {
        this.emitEvent(other.ws, SocketEvents.CALL_ENDED, {
          callId: call.callId,
          reason: 'offline',
          byUserId: userId,
          byName: userName,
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

    const id = env.SIGNALING_HUB.idFromName('global-hub');
    const stub = env.SIGNALING_HUB.get(id);
    return stub.fetch(request);
  },
};
