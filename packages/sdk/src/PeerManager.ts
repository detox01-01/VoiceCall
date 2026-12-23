import type { IceServerConfig } from '@voicecall/protocol';

export interface PeerManagerCallbacks {
  onOffer: (toUserId: string, sdp: RTCSessionDescriptionInit) => void;
  onAnswer: (toUserId: string, sdp: RTCSessionDescriptionInit) => void;
  onIceCandidate: (toUserId: string, candidate: RTCIceCandidateInit) => void;
  onRemoteStream: (userId: string, stream: MediaStream) => void;
  onConnectionStateChange: (userId: string, state: RTCPeerConnectionState) => void;
}

interface PeerConnectionEntry {
  pc: RTCPeerConnection;
  pendingCandidates: RTCIceCandidateInit[];
}

export class PeerManager {
  private peers = new Map<string, PeerConnectionEntry>();
  private iceServers: IceServerConfig[] = [];
  private localStream: MediaStream | null = null;
  private callbacks: PeerManagerCallbacks;

  constructor(callbacks: PeerManagerCallbacks) {
    this.callbacks = callbacks;
  }

  setIceServers(iceServers: IceServerConfig[]): void {
    this.iceServers = iceServers;
  }

  setLocalStream(stream: MediaStream | null): void {
    this.localStream = stream;
    if (!stream) return;

    const newTrack = stream.getAudioTracks()[0];
    if (!newTrack) return;

    for (const { pc } of this.peers.values()) {
      const sender = pc.getSenders().find((s) => s.track?.kind === 'audio');
      if (sender) {
        sender.replaceTrack(newTrack).catch(() => {});
      } else {
        pc.addTrack(newTrack, stream);
      }
    }
  }

  async createOffer(targetUserId: string): Promise<void> {
    const entry = this.getOrCreate(targetUserId);
    const offer = await entry.pc.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: false,
    });
    await entry.pc.setLocalDescription(offer);
    this.callbacks.onOffer(targetUserId, offer);
  }

  async handleOffer(fromUserId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    const entry = this.getOrCreate(fromUserId);
    await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp));
    await this.flushCandidates(entry);

    const answer = await entry.pc.createAnswer();
    await entry.pc.setLocalDescription(answer);
    this.callbacks.onAnswer(fromUserId, answer);
  }

  async handleAnswer(fromUserId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    const entry = this.peers.get(fromUserId);
    if (!entry) return;
    await entry.pc.setRemoteDescription(new RTCSessionDescription(sdp));
    await this.flushCandidates(entry);
  }

  async handleIceCandidate(fromUserId: string, candidate: RTCIceCandidateInit): Promise<void> {
    const entry = this.getOrCreate(fromUserId);
    if (entry.pc.remoteDescription && entry.pc.remoteDescription.type) {
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale candidate errors
      }
    } else {
      entry.pendingCandidates.push(candidate);
    }
  }

  closePeer(userId: string): void {
    const entry = this.peers.get(userId);
    if (!entry) return;
    entry.pc.onicecandidate = null;
    entry.pc.ontrack = null;
    entry.pc.onconnectionstatechange = null;
    entry.pc.close();
    this.peers.delete(userId);
  }

  closeAll(): void {
    for (const userId of Array.from(this.peers.keys())) {
      this.closePeer(userId);
    }
  }

  private getOrCreate(userId: string): PeerConnectionEntry {
    const existing = this.peers.get(userId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({
      iceServers: this.iceServers,
    });

    const entry: PeerConnectionEntry = {
      pc,
      pendingCandidates: [],
    };

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.callbacks.onIceCandidate(userId, event.candidate.toJSON());
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] ?? new MediaStream([event.track]);
      this.callbacks.onRemoteStream(userId, stream);
    };

    pc.onconnectionstatechange = () => {
      this.callbacks.onConnectionStateChange(userId, pc.connectionState);
      if (pc.connectionState === 'failed') {
        try {
          pc.restartIce();
        } catch {
          // Ignore if browser doesn't support restartIce
        }
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === 'failed') {
        try {
          pc.restartIce();
        } catch {
          // Ignore
        }
      }
    };

    this.peers.set(userId, entry);
    return entry;
  }

  private async flushCandidates(entry: PeerConnectionEntry): Promise<void> {
    while (entry.pendingCandidates.length > 0) {
      const candidate = entry.pendingCandidates.shift();
      if (!candidate) continue;
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale candidate
      }
    }
  }
}
