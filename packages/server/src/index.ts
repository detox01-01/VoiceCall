import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import http from 'node:http';
import crypto from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import {
  SocketEvents,
  generateShortId,
  normalizeId,
  normalizePhone,
  isValidPhone,
  isValidPasscode,
  type IceServerConfig,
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
import { UserRegistry } from './userRegistry.js';
import { RoomManager } from './roomManager.js';

const PORT = Number(process.env.PORT ?? 3001);
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? '*';

interface WireMessage {
  t: 'emit';
  e: string;
  d?: unknown;
  id?: number;
}

interface AccountRecord {
  phone: string;
  name: string;
  salt: string;
  passcodeHash: string;
  createdAt: number;
}

interface PendingCall {
  callId: string;
  roomId: string;
  callerId: string;
  calleeId: string;
  accepted: boolean;
  isConference: boolean;
}

function hashPasscode(passcode: string, salt: string): string {
  return crypto.createHash('sha256').update(`${salt}:${passcode}`).digest('hex');
}

function buildIceServers(): IceServerConfig[] {
  const servers: IceServerConfig[] = [
    {
      urls: [
        'stun:stun.l.google.com:19302',
        'stun:stun1.l.google.com:19302',
      ],
    },
  ];

  const turnUrl = process.env.TURN_URL?.trim();
  const turnUsername = process.env.TURN_USERNAME?.trim();
  const turnCredential = process.env.TURN_CREDENTIAL?.trim();

  if (turnUrl) {
    servers.push({
      urls: turnUrl.split(',').map((u) => u.trim()).filter(Boolean),
      ...(turnUsername ? { username: turnUsername } : {}),
      ...(turnCredential ? { credential: turnCredential } : {}),
    });
  }

  return servers;
}

const accounts = new Map<string, AccountRecord>();
const sessions = new Map<string, string>(); // token -> phone
const users = new UserRegistry();
const rooms = new RoomManager();
const calls = new Map<string, PendingCall>();
const sockets = new Map<string, WebSocket>();
const socketTokens = new Map<string, string>();

const app = express();
app.use(
  cors({
    origin: CORS_ORIGIN === '*' ? true : CORS_ORIGIN.split(',').map((s) => s.trim()),
    credentials: true,
  }),
);
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    runtime: 'node-ws',
    authEnabled: true,
    registeredAccounts: accounts.size,
    onlineUsers: users.count(),
    activeRooms: rooms.countRooms(),
    turnConfigured: Boolean(process.env.TURN_URL?.trim()),
    timestamp: Date.now(),
  });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function sendJson(ws: WebSocket | undefined, payload: unknown): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function emitTo(socketId: string | undefined, event: string, data: unknown): void {
  if (!socketId) return;
  sendJson(sockets.get(socketId), { t: 'event', e: event, d: data });
}

function emitToRoom(roomId: string, event: string, data: unknown, excludeSocketId?: string): void {
  for (const memberId of rooms.getMembers(roomId)) {
    const member = users.getByUserId(memberId);
    if (!member || member.socketId === excludeSocketId) continue;
    emitTo(member.socketId, event, data);
  }
}

function broadcastOnlineCount(): void {
  const count = users.count();
  for (const ws of sockets.values()) {
    sendJson(ws, { t: 'event', e: SocketEvents.ONLINE_COUNT, d: { count } });
  }
}

function cleanupSocket(socketId: string): void {
  socketTokens.delete(socketId);
  const user = users.unregisterBySocketId(socketId);
  if (!user) return;

  const leftRooms = rooms.leaveAll(user.info.userId);
  for (const roomId of leftRooms) {
    emitToRoom(roomId, SocketEvents.ROOM_PEER_LEFT, { roomId, userId: user.info.userId });
  }

  for (const [callId, call] of calls.entries()) {
    if (call.callerId === user.info.userId || call.calleeId === user.info.userId) {
      if (call.accepted && rooms.getMembers(call.roomId).length >= 2) {
        calls.delete(callId);
        continue;
      }
      const otherId = call.callerId === user.info.userId ? call.calleeId : call.callerId;
      const other = users.getByUserId(otherId);
      if (other) {
        emitTo(other.socketId, SocketEvents.CALL_ENDED, {
          callId,
          reason: 'offline',
          byUserId: user.info.userId,
          byName: user.info.displayName,
        });
      }
      calls.delete(callId);
    }
  }

  broadcastOnlineCount();
}

wss.on('connection', (ws) => {
  const socketId = crypto.randomUUID();
  sockets.set(socketId, ws);

  ws.on('message', (raw) => {
    const text = raw.toString();
    if (text === 'ping') {
      if (ws.readyState === WebSocket.OPEN) ws.send('pong');
      return;
    }

    let msg: WireMessage;
    try {
      msg = JSON.parse(text) as WireMessage;
    } catch {
      return;
    }
    if (msg.t !== 'emit' || typeof msg.e !== 'string') return;

    const reply = (data: unknown) => {
      if (typeof msg.id === 'number') {
        sendJson(ws, { t: 'ack', id: msg.id, d: data });
      }
    };

    switch (msg.e) {
      case SocketEvents.AUTH_CHECK: {
        const payload = (msg.d ?? {}) as AuthCheckPayload;
        const phone = normalizePhone(payload.phone ?? '');
        if (!isValidPhone(phone)) {
          reply({ ok: false, exists: false, error: 'Enter a valid 10-digit number.' });
          return;
        }
        const acc = accounts.get(phone);
        reply({ ok: true, exists: Boolean(acc), name: acc?.name });
        break;
      }

      case SocketEvents.AUTH_SIGNUP: {
        const payload = (msg.d ?? {}) as AuthSignupPayload;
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
        if (accounts.has(phone)) {
          reply({ ok: false, error: 'This number is already registered. Please log in.' });
          return;
        }

        const salt = crypto.randomBytes(16).toString('hex');
        accounts.set(phone, {
          phone,
          name,
          salt,
          passcodeHash: hashPasscode(passcode, salt),
          createdAt: Date.now(),
        });
        const token = crypto.randomBytes(24).toString('hex');
        sessions.set(token, phone);
        reply({ ok: true, token, user: { phone, name } });
        break;
      }

      case SocketEvents.AUTH_LOGIN: {
        const payload = (msg.d ?? {}) as AuthLoginPayload;
        const phone = normalizePhone(payload.phone ?? '');
        const passcode = (payload.passcode ?? '').trim();

        if (!isValidPhone(phone) || !isValidPasscode(passcode)) {
          reply({ ok: false, error: 'Enter a valid 10-digit number and 4-digit passcode.' });
          return;
        }
        const acc = accounts.get(phone);
        if (!acc) {
          reply({ ok: false, error: 'Number not found. Create an account instead.' });
          return;
        }
        if (hashPasscode(passcode, acc.salt) !== acc.passcodeHash) {
          reply({ ok: false, error: 'Incorrect 4-digit passcode.' });
          return;
        }
        const token = crypto.randomBytes(24).toString('hex');
        sessions.set(token, phone);
        reply({ ok: true, token, user: { phone: acc.phone, name: acc.name } });
        break;
      }

      case SocketEvents.AUTH_VERIFY: {
        const payload = (msg.d ?? {}) as AuthVerifyPayload;
        const phone = sessions.get(payload.token ?? '');
        const acc = phone ? accounts.get(phone) : undefined;
        if (!acc) {
          reply({ ok: false, error: 'Session expired. Please log in again.' });
          return;
        }
        reply({ ok: true, token: payload.token, user: { phone: acc.phone, name: acc.name } });
        break;
      }

      case SocketEvents.AUTH_LOGOUT: {
        const payload = (msg.d ?? {}) as AuthVerifyPayload;
        const token = payload.token || socketTokens.get(socketId);
        if (token) sessions.delete(token);
        cleanupSocket(socketId);
        reply({ ok: true });
        break;
      }

      case SocketEvents.REGISTER: {
        const payload = (msg.d ?? {}) as RegisterPayload;
        const gameId = (payload.gameId ?? 'standalone').trim().slice(0, 48) || 'standalone';

        let userId: string;
        let displayName: string;
        let authenticated = false;

        if (payload.authToken) {
          const phone = sessions.get(payload.authToken);
          const acc = phone ? accounts.get(phone) : undefined;
          if (!acc) {
            reply({ ok: false, authInvalid: true, error: 'Invalid or expired login session.' });
            return;
          }
          userId = acc.phone;
          displayName = acc.name;
          authenticated = true;
          socketTokens.set(socketId, payload.authToken);
        } else if (gameId !== 'standalone') {
          const requestedId = payload.userId ? normalizeId(payload.userId) : '';
          userId = requestedId || generateShortId();
          displayName = (payload.displayName ?? '').trim().slice(0, 32) || userId;
        } else {
          reply({ ok: false, authInvalid: true, error: 'Please log in with your 10-digit number and passcode.' });
          return;
        }

        const existing = users.getByUserId(userId);
        if (existing && existing.socketId !== socketId) {
          if (authenticated) {
            const oldWs = sockets.get(existing.socketId);
            cleanupSocket(existing.socketId);
            oldWs?.close(1000, 'replaced_by_new_session');
          } else {
            reply({ ok: false, error: `User ID "${userId}" is already connected.` });
            return;
          }
        }

        const record = users.register(socketId, {
          userId,
          displayName,
          gameId,
          muted: false,
          deafened: false,
          authenticated,
        });

        broadcastOnlineCount();
        reply({ ok: true, user: record.info, iceServers: buildIceServers() });
        break;
      }

      case SocketEvents.USER_LOOKUP: {
        const caller = users.getBySocketId(socketId);
        if (!caller?.info.authenticated) {
          reply({ ok: false, online: false, error: 'Please log in first.' });
          return;
        }
        const cleaned = normalizePhone(String(msg.d ?? ''));
        const idToLookup = isValidPhone(cleaned) ? cleaned : normalizeId(String(msg.d ?? ''));
        const acc = isValidPhone(idToLookup) ? accounts.get(idToLookup) : undefined;
        const target = users.getByUserId(idToLookup);
        reply({
          ok: true,
          exists: Boolean(acc || target),
          online: Boolean(target),
          name: target?.info.displayName ?? acc?.name,
          user: target?.info,
        });
        break;
      }

      case SocketEvents.CALL_INVITE: {
        const caller = users.getBySocketId(socketId);
        if (!caller?.info.authenticated) {
          reply({ ok: false, error: 'Please log in before making a call.' });
          return;
        }
        const payload = (msg.d ?? {}) as CallInvitePayload;
        const cleaned = normalizePhone(payload.targetUserId ?? '');
        const targetId = isValidPhone(cleaned) ? cleaned : normalizeId(payload.targetUserId ?? '');
        if (!targetId || (caller.info.gameId === 'standalone' && !isValidPhone(targetId))) {
          reply({ ok: false, error: 'Enter a valid 10-digit phone number.' });
          return;
        }
        if (targetId === caller.info.userId) {
          reply({ ok: false, error: 'You cannot call your own number.' });
          return;
        }
        const callee = users.getByUserId(targetId);
        if (!callee) {
          const acc = accounts.get(targetId);
          reply({
            ok: false,
            error: acc
              ? `${acc.name} (${targetId}) is currently offline.`
              : `No user found with number ${targetId}.`,
          });
          return;
        }

        const isConference = Boolean(payload.roomId);
        const roomId = payload.roomId ? normalizeId(payload.roomId) : `CALL-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
        if (isConference && rooms.getMembers(roomId).includes(callee.info.userId)) {
          reply({ ok: false, error: `${callee.info.displayName} is already in this call.` });
          return;
        }

        const existingParticipants = isConference
          ? rooms.getPeersInfo(roomId, '', (id) => users.getByUserId(id)?.info)
          : [caller.info];

        const callId = crypto.randomUUID();
        calls.set(callId, {
          callId,
          roomId,
          callerId: caller.info.userId,
          calleeId: callee.info.userId,
          accepted: false,
          isConference,
        });

        emitTo(callee.socketId, SocketEvents.CALL_INCOMING, {
          callId,
          roomId,
          from: caller.info,
          isConference,
          existingParticipants,
        });
        reply({ ok: true, callId, roomId, target: callee.info });
        break;
      }

      case SocketEvents.CALL_ACCEPT: {
        const payload = (msg.d ?? {}) as CallRespondPayload;
        const callee = users.getBySocketId(socketId);
        const call = calls.get(payload.callId);
        if (!callee || !call || call.calleeId !== callee.info.userId) return;

        const caller = users.getByUserId(call.callerId);
        if (!caller) {
          emitTo(socketId, SocketEvents.CALL_ENDED, { callId: call.callId, reason: 'offline' });
          calls.delete(call.callId);
          return;
        }

        call.accepted = true;
        emitTo(caller.socketId, SocketEvents.CALL_ACCEPTED, {
          callId: call.callId,
          roomId: call.roomId,
          peer: callee.info,
          isConference: call.isConference,
        });
        break;
      }

      case SocketEvents.CALL_DECLINE: {
        const payload = (msg.d ?? {}) as CallRespondPayload;
        const callee = users.getBySocketId(socketId);
        const call = calls.get(payload.callId);
        if (!callee || !call) return;

        const caller = users.getByUserId(call.callerId);
        if (caller) {
          emitTo(caller.socketId, SocketEvents.CALL_ENDED, {
            callId: call.callId,
            reason: 'declined',
            byUserId: callee.info.userId,
            byName: callee.info.displayName,
          });
        }
        calls.delete(call.callId);
        break;
      }

      case SocketEvents.CALL_HANGUP: {
        const payload = (msg.d ?? {}) as CallRespondPayload;
        const actor = users.getBySocketId(socketId);
        const call = calls.get(payload.callId);
        if (!actor || !call) return;

        const remainingOthers = rooms.getMembers(call.roomId).filter((id) => id !== actor.info.userId);
        if (call.accepted && remainingOthers.length >= 2) {
          calls.delete(call.callId);
          return;
        }

        const otherId = actor.info.userId === call.callerId ? call.calleeId : call.callerId;
        const other = users.getByUserId(otherId);
        if (other && (!call.accepted || remainingOthers.length <= 1)) {
          emitTo(other.socketId, SocketEvents.CALL_ENDED, {
            callId: call.callId,
            reason: call.accepted ? 'hangup' : 'cancelled',
            byUserId: actor.info.userId,
            byName: actor.info.displayName,
          });
        }
        calls.delete(call.callId);
        break;
      }

      case SocketEvents.ROOM_JOIN: {
        const payload = (msg.d ?? {}) as RoomJoinPayload;
        const user = users.getBySocketId(socketId);
        if (!user) {
          reply({ ok: false, error: 'Not registered yet.' });
          return;
        }
        const roomId = normalizeId(payload.roomId ?? '');
        if (!roomId) {
          reply({ ok: false, error: 'Please enter a valid Room ID.' });
          return;
        }

        const alreadyIn = rooms.getMembers(roomId).includes(user.info.userId);
        rooms.join(roomId, user.info.userId);
        const existingPeers = rooms.getPeersInfo(
          roomId,
          user.info.userId,
          (id) => users.getByUserId(id)?.info,
        );
        if (!alreadyIn) {
          emitToRoom(roomId, SocketEvents.ROOM_PEER_JOINED, { roomId, peer: user.info }, socketId);
        }
        reply({ ok: true, roomId, peers: existingPeers });
        break;
      }

      case SocketEvents.ROOM_LEAVE: {
        const payload = (msg.d ?? {}) as RoomLeavePayload;
        const user = users.getBySocketId(socketId);
        if (!user) return;
        const roomId = normalizeId(payload.roomId ?? '');
        if (!roomId) return;

        rooms.leave(roomId, user.info.userId);
        emitToRoom(roomId, SocketEvents.ROOM_PEER_LEFT, { roomId, userId: user.info.userId });
        break;
      }

      case SocketEvents.PEER_STATE: {
        const payload = (msg.d ?? {}) as PeerStatePayload;
        const updated = users.updateState(socketId, Boolean(payload.muted), Boolean(payload.deafened));
        if (!updated) return;
        const roomId = normalizeId(payload.roomId ?? '');
        if (!roomId) return;

        emitToRoom(
          roomId,
          SocketEvents.PEER_STATE_CHANGED,
          {
            roomId,
            userId: updated.info.userId,
            muted: updated.info.muted,
            deafened: updated.info.deafened,
          },
          socketId,
        );
        break;
      }

      case SocketEvents.RTC_OFFER:
      case SocketEvents.RTC_ANSWER:
      case SocketEvents.RTC_ICE_CANDIDATE: {
        const payload = (msg.d ?? {}) as RtcOfferPayload | RtcAnswerPayload | RtcIceCandidatePayload;
        const from = users.getBySocketId(socketId);
        const to = users.getByUserId(normalizeId(payload.toUserId ?? ''));
        if (!from || !to) return;

        const out: Record<string, unknown> = {
          fromUserId: from.info.userId,
          roomId: normalizeId(payload.roomId),
        };
        if ('sdp' in payload) out.sdp = payload.sdp;
        if ('candidate' in payload) out.candidate = payload.candidate;
        emitTo(to.socketId, msg.e, out);
        break;
      }
    }
  });

  ws.on('close', () => {
    sockets.delete(socketId);
    cleanupSocket(socketId);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[VoiceCall Server] listening on http://localhost:${PORT} (WebSocket at /ws)`);
  console.log(`[VoiceCall Server] TURN configured: ${Boolean(process.env.TURN_URL?.trim())}`);
});
