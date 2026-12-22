import type { PeerInfo } from '@voicecall/protocol';

export class RoomManager {
  // roomId -> Set<userId>
  private rooms = new Map<string, Set<string>>();
  // userId -> Set<roomId>
  private userRooms = new Map<string, Set<string>>();

  join(roomId: string, userId: string): void {
    let members = this.rooms.get(roomId);
    if (!members) {
      members = new Set();
      this.rooms.set(roomId, members);
    }
    members.add(userId);

    let joined = this.userRooms.get(userId);
    if (!joined) {
      joined = new Set();
      this.userRooms.set(userId, joined);
    }
    joined.add(roomId);
  }

  leave(roomId: string, userId: string): void {
    const members = this.rooms.get(roomId);
    if (members) {
      members.delete(userId);
      if (members.size === 0) {
        this.rooms.delete(roomId);
      }
    }

    const joined = this.userRooms.get(userId);
    if (joined) {
      joined.delete(roomId);
      if (joined.size === 0) {
        this.userRooms.delete(userId);
      }
    }
  }

  leaveAll(userId: string): string[] {
    const joined = this.userRooms.get(userId);
    if (!joined) return [];
    const roomIds = Array.from(joined);
    for (const roomId of roomIds) {
      this.leave(roomId, userId);
    }
    return roomIds;
  }

  getMembers(roomId: string): string[] {
    const members = this.rooms.get(roomId);
    return members ? Array.from(members) : [];
  }

  getPeersInfo(
    roomId: string,
    excludeUserId: string,
    resolveUser: (userId: string) => PeerInfo | undefined,
  ): PeerInfo[] {
    const members = this.rooms.get(roomId);
    if (!members) return [];
    const peers: PeerInfo[] = [];
    for (const memberId of members) {
      if (memberId === excludeUserId) continue;
      const info = resolveUser(memberId);
      if (info) peers.push(info);
    }
    return peers;
  }

  countRooms(): number {
    return this.rooms.size;
  }
}
