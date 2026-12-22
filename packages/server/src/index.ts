import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import http from 'node:http';
import crypto from 'node:crypto';
import { Server } from 'socket.io';
import {
  SocketEvents,
  generateShortId,
  normalizeId,
  type IceServerConfig,
  type RegisterPayload,
  type RegisterAck,
  type CallInvitePayload,
  type CallInviteAck,
  type CallRespondPayload,
  type RoomJoinPayload,
  type RoomJoinAck,
  type RoomLeavePayload,
  type PeerStatePayload,
  type RtcOfferPayload,
  type RtcAnswerPayload,
  type RtcIceCandidatePayload,
  type LookupUserAck,
} from '@voicecall/protocol';
import { UserRegistry } from './userRegistry.js';
import { RoomManager } from './roomManager.js';

const PORT = Number(process.env.PORT ?? 3001);
const CORS_ORIGIN = process.env.CORS_ORIGIN ?? '*';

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
    onlineUsers: users.count(),
    activeRooms: rooms.countRooms(),
    turnConfigured: Boolean(process.env.TURN_URL?.trim()),
    timestamp: Date.now(),
  });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: CORS_ORIGIN === '*' ? true : CORS_ORIGIN.split(',').map((s) => s.trim()),
    methods: ['GET', 'POST'],
  },
});

function broadcastOnlineCount() {
  io.emit(SocketEvents.ONLINE_COUNT, { count: users.count() });
}

io.on('connection', (socket) => {
  socket.on(SocketEvents.REGISTER, (payload: RegisterPayload, ack?: (res: RegisterAck) => void) => {
    const requestedId = payload?.userId ? normalizeId(payload.userId) : '';
    const userId = requestedId || generateShortId();

    const existing = users.getByUserId(userId);
    if (existing && existing.socketId !== socket.id) {
      ack?.({
        ok: false,
        error: `User ID "${userId}" is already connected. Try another ID.`,
      });
      return;
    }

    const displayName = (payload?.displayName ?? '').trim().slice(0, 32) || userId;
    const gameId = (payload?.gameId ?? 'standalone').trim().slice(0, 48) || 'standalone';

    const record = users.register(socket.id, {
      userId,
      displayName,
      gameId,
      muted: false,
      deafened: false,
    });

    broadcastOnlineCount();

    ack?.({
      ok: true,
      user: record.info,
      iceServers: buildIceServers(),
    });
  });

  socket.on(SocketEvents.USER_LOOKUP, (rawId: string, ack?: (res: LookupUserAck) => void) => {
    const userId = normalizeId(String(rawId ?? ''));
    const target = users.getByUserId(userId);
    ack?.({
      ok: true,
      online: Boolean(target),
      user: target?.info,
    });
  });

  // 1-on-1 Call Signaling
  socket.on(SocketEvents.CALL_INVITE, (payload: CallInvitePayload, ack?: (res: CallInviteAck) => void) => {
    const caller = users.getBySocketId(socket.id);
    if (!caller) {
      ack?.({ ok: false, error: 'Not registered yet.' });
      return;
    }

    const targetId = normalizeId(payload?.targetUserId ?? '');
    if (!targetId) {
      ack?.({ ok: false, error: 'Please enter a valid User ID.' });
      return;
    }
    if (targetId === caller.info.userId) {
      ack?.({ ok: false, error: 'You cannot call yourself.' });
      return;
    }

    const callee = users.getByUserId(targetId);
    if (!callee) {
      ack?.({ ok: false, error: `User "${targetId}" is offline or not found.` });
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

    io.to(callee.socketId).emit(SocketEvents.CALL_INCOMING, {
      callId,
      roomId,
      from: caller.info,
    });

    ack?.({ ok: true, callId, roomId });
  });

  socket.on(SocketEvents.CALL_ACCEPT, (payload: CallRespondPayload) => {
    const callee = users.getBySocketId(socket.id);
    const call = calls.get(payload?.callId);
    if (!callee || !call || call.calleeId !== callee.info.userId) return;

    const caller = users.getByUserId(call.callerId);
    if (!caller) {
      io.to(socket.id).emit(SocketEvents.CALL_ENDED, {
        callId: call.callId,
        reason: 'offline',
      });
      calls.delete(call.callId);
      return;
    }

    call.accepted = true;

    io.to(caller.socketId).emit(SocketEvents.CALL_ACCEPTED, {
      callId: call.callId,
      roomId: call.roomId,
      peer: callee.info,
    });
  });

  socket.on(SocketEvents.CALL_DECLINE, (payload: CallRespondPayload) => {
    const callee = users.getBySocketId(socket.id);
    const call = calls.get(payload?.callId);
    if (!callee || !call) return;

    const caller = users.getByUserId(call.callerId);
    if (caller) {
      io.to(caller.socketId).emit(SocketEvents.CALL_ENDED, {
        callId: call.callId,
        reason: 'declined',
        byUserId: callee.info.userId,
      });
    }
    calls.delete(call.callId);
  });

  socket.on(SocketEvents.CALL_HANGUP, (payload: CallRespondPayload) => {
    const actor = users.getBySocketId(socket.id);
    const call = calls.get(payload?.callId);
    if (!actor || !call) return;

    const otherId = actor.info.userId === call.callerId ? call.calleeId : call.callerId;
    const other = users.getByUserId(otherId);
    if (other) {
      io.to(other.socketId).emit(SocketEvents.CALL_ENDED, {
        callId: call.callId,
        reason: call.accepted ? 'hangup' : 'cancelled',
        byUserId: actor.info.userId,
      });
    }
    calls.delete(call.callId);
  });

  // Squad / Conference Rooms
  socket.on(SocketEvents.ROOM_JOIN, (payload: RoomJoinPayload, ack?: (res: RoomJoinAck) => void) => {
    const user = users.getBySocketId(socket.id);
    if (!user) {
      ack?.({ ok: false, error: 'Not registered yet.' });
      return;
    }

    const roomId = normalizeId(payload?.roomId ?? '');
    if (!roomId) {
      ack?.({ ok: false, error: 'Please enter a valid Room ID.' });
      return;
    }

    rooms.join(roomId, user.info.userId);
    socket.join(roomId);

    const existingPeers = rooms.getPeersInfo(
      roomId,
      user.info.userId,
      (id) => users.getByUserId(id)?.info,
    );

    socket.to(roomId).emit(SocketEvents.ROOM_PEER_JOINED, {
      roomId,
      peer: user.info,
    });

    ack?.({ ok: true, roomId, peers: existingPeers });
  });

  socket.on(SocketEvents.ROOM_LEAVE, (payload: RoomLeavePayload) => {
    const user = users.getBySocketId(socket.id);
    if (!user) return;
    const roomId = normalizeId(payload?.roomId ?? '');
    if (!roomId) return;

    rooms.leave(roomId, user.info.userId);
    socket.leave(roomId);
    socket.to(roomId).emit(SocketEvents.ROOM_PEER_LEFT, {
      roomId,
      userId: user.info.userId,
    });
  });

  socket.on(SocketEvents.PEER_STATE, (payload: PeerStatePayload) => {
    const updated = users.updateState(socket.id, Boolean(payload?.muted), Boolean(payload?.deafened));
    if (!updated) return;
    const roomId = normalizeId(payload?.roomId ?? '');
    if (!roomId) return;

    socket.to(roomId).emit(SocketEvents.PEER_STATE_CHANGED, {
      roomId,
      userId: updated.info.userId,
      muted: updated.info.muted,
      deafened: updated.info.deafened,
    });
  });

  // WebRTC Signaling Relay
  socket.on(SocketEvents.RTC_OFFER, (payload: RtcOfferPayload) => {
    const from = users.getBySocketId(socket.id);
    const to = users.getByUserId(normalizeId(payload?.toUserId ?? ''));
    if (!from || !to) return;

    io.to(to.socketId).emit(SocketEvents.RTC_OFFER, {
      fromUserId: from.info.userId,
      roomId: normalizeId(payload.roomId),
      sdp: payload.sdp,
    });
  });

  socket.on(SocketEvents.RTC_ANSWER, (payload: RtcAnswerPayload) => {
    const from = users.getBySocketId(socket.id);
    const to = users.getByUserId(normalizeId(payload?.toUserId ?? ''));
    if (!from || !to) return;

    io.to(to.socketId).emit(SocketEvents.RTC_ANSWER, {
      fromUserId: from.info.userId,
      roomId: normalizeId(payload.roomId),
      sdp: payload.sdp,
    });
  });

  socket.on(SocketEvents.RTC_ICE_CANDIDATE, (payload: RtcIceCandidatePayload) => {
    const from = users.getBySocketId(socket.id);
    const to = users.getByUserId(normalizeId(payload?.toUserId ?? ''));
    if (!from || !to) return;

    io.to(to.socketId).emit(SocketEvents.RTC_ICE_CANDIDATE, {
      fromUserId: from.info.userId,
      roomId: normalizeId(payload.roomId),
      candidate: payload.candidate,
    });
  });

  // Cleanup on disconnect
  socket.on('disconnect', () => {
    const user = users.unregisterBySocketId(socket.id);
    if (!user) return;

    // Leave all rooms
    const leftRooms = rooms.leaveAll(user.info.userId);
    for (const roomId of leftRooms) {
      io.to(roomId).emit(SocketEvents.ROOM_PEER_LEFT, {
        roomId,
        userId: user.info.userId,
      });
    }

    // End any active/pending calls involving this user
    for (const [callId, call] of calls.entries()) {
      if (call.callerId === user.info.userId || call.calleeId === user.info.userId) {
        const otherId = call.callerId === user.info.userId ? call.calleeId : call.callerId;
        const other = users.getByUserId(otherId);
        if (other) {
          io.to(other.socketId).emit(SocketEvents.CALL_ENDED, {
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
  console.log(`[VoiceCall Server] listening on http://localhost:${PORT}`);
  console.log(`[VoiceCall Server] TURN configured: ${Boolean(process.env.TURN_URL?.trim())}`);
});
