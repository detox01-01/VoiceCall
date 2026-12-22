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
  type IceServerConfig,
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

interface PendingCall {
  callId: string;
  roomId: string;
  callerId: string;
  calleeId: string;
  accepted: boolean;
}

const users = new UserRegistry();
const rooms = new RoomManager();
const calls = new Map<string, PendingCall>();
const sockets = new Map<string, WebSocket>();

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
      case SocketEvents.REGISTER: {
        const payload = (msg.d ?? {}) as RegisterPayload;
        const requestedId = payload.userId ? normalizeId(payload.userId) : '';
        const userId = requestedId || generateShortId();

        const existing = users.getByUserId(userId);
        if (existing && existing.socketId !== socketId) {
          reply({
            ok: false,
            error: `User ID "${userId}" is already connected. Try another ID.`,
          });
          return;
        }

        const displayName = (payload.displayName ?? '').trim().slice(0, 32) || userId;
        const gameId = (payload.gameId ?? 'standalone').trim().slice(0, 48) || 'standalone';

        const record = users.register(socketId, {
          userId,
          displayName,
          gameId,
          muted: false,
          deafened: false,
        });

        broadcastOnlineCount();
        reply({ ok: true, user: record.info, iceServers: buildIceServers() });
        break;
      }

      case SocketEvents.USER_LOOKUP: {
        const target = users.getByUserId(normalizeId(String(msg.d ?? '')));
        reply({ ok: true, online: Boolean(target), user: target?.info });
        break;
      }

      case SocketEvents.CALL_INVITE: {
        const caller = users.getBySocketId(socketId);
        if (!caller) {
          reply({ ok: false, error: 'Not registered yet.' });
          return;
        }
        const payload = (msg.d ?? {}) as CallInvitePayload;
        const targetId = normalizeId(payload.targetUserId ?? '');
        if (!targetId) {
          reply({ ok: false, error: 'Please enter a valid User ID.' });
          return;
        }
        if (targetId === caller.info.userId) {
          reply({ ok: false, error: 'You cannot call yourself.' });
          return;
        }
        const callee = users.getByUserId(targetId);
        if (!callee) {
          reply({ ok: false, error: `User "${targetId}" is offline or not found.` });
          return;
        }

        const callId = crypto.randomUUID();
        const roomId = `CALL-${callId.slice(0, 8).toUpperCase()}`;
        calls.set(callId, {
          callId,
          roomId,
          callerId: caller.info.userId,
          calleeId: callee.info.userId,
          accepted: false,
        });

        emitTo(callee.socketId, SocketEvents.CALL_INCOMING, {
          callId,
          roomId,
          from: caller.info,
        });
        reply({ ok: true, callId, roomId });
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

        const otherId = actor.info.userId === call.callerId ? call.calleeId : call.callerId;
        const other = users.getByUserId(otherId);
        if (other) {
          emitTo(other.socketId, SocketEvents.CALL_ENDED, {
            callId: call.callId,
            reason: call.accepted ? 'hangup' : 'cancelled',
            byUserId: actor.info.userId,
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

        rooms.join(roomId, user.info.userId);
        const existingPeers = rooms.getPeersInfo(
          roomId,
          user.info.userId,
          (id) => users.getByUserId(id)?.info,
        );
        emitToRoom(roomId, SocketEvents.ROOM_PEER_JOINED, { roomId, peer: user.info }, socketId);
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
    const user = users.unregisterBySocketId(socketId);
    if (!user) return;

    const leftRooms = rooms.leaveAll(user.info.userId);
    for (const roomId of leftRooms) {
      emitToRoom(roomId, SocketEvents.ROOM_PEER_LEFT, { roomId, userId: user.info.userId });
    }

    for (const [callId, call] of calls.entries()) {
      if (call.callerId === user.info.userId || call.calleeId === user.info.userId) {
        const otherId = call.callerId === user.info.userId ? call.calleeId : call.callerId;
        const other = users.getByUserId(otherId);
        if (other) {
          emitTo(other.socketId, SocketEvents.CALL_ENDED, {
            callId,
            reason: 'offline',
            byUserId: user.info.userId,
          });
        }
        calls.delete(callId);
      }
    }

    broadcastOnlineCount();
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[VoiceCall Server] listening on http://localhost:${PORT} (WebSocket at /ws)`);
  console.log(`[VoiceCall Server] TURN configured: ${Boolean(process.env.TURN_URL?.trim())}`);
});
