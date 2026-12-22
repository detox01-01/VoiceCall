import type { PeerInfo } from '@voicecall/protocol';

export interface RegisteredUser {
  socketId: string;
  info: PeerInfo;
}

export class UserRegistry {
  private byUserId = new Map<string, RegisteredUser>();
  private bySocketId = new Map<string, string>();

  register(socketId: string, info: PeerInfo): RegisteredUser {
    // If this socket was previously registered under another userId, clean it up
    const previousId = this.bySocketId.get(socketId);
    if (previousId && previousId !== info.userId) {
      const prev = this.byUserId.get(previousId);
      if (prev && prev.socketId === socketId) {
        this.byUserId.delete(previousId);
      }
    }

    const record: RegisteredUser = { socketId, info };
    this.byUserId.set(info.userId, record);
    this.bySocketId.set(socketId, info.userId);
    return record;
  }

  getByUserId(userId: string): RegisteredUser | undefined {
    return this.byUserId.get(userId);
  }

  getBySocketId(socketId: string): RegisteredUser | undefined {
    const userId = this.bySocketId.get(socketId);
    if (!userId) return undefined;
    return this.byUserId.get(userId);
  }

  updateState(socketId: string, muted: boolean, deafened: boolean): RegisteredUser | undefined {
    const user = this.getBySocketId(socketId);
    if (!user) return undefined;
    user.info.muted = muted;
    user.info.deafened = deafened;
    return user;
  }

  unregisterBySocketId(socketId: string): RegisteredUser | undefined {
    const userId = this.bySocketId.get(socketId);
    if (!userId) return undefined;
    this.bySocketId.delete(socketId);
    const record = this.byUserId.get(userId);
    if (record && record.socketId === socketId) {
      this.byUserId.delete(userId);
      return record;
    }
    return undefined;
  }

  count(): number {
    return this.byUserId.size;
  }
}
