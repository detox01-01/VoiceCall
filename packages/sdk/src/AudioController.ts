export interface SpeakingCallback {
  (userId: string, isSpeaking: boolean, level: number): void;
}

export interface AudioOptions {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
}

interface RemoteAudioEntry {
  stream: MediaStream;
  audioEl: HTMLAudioElement;
  analyser?: AnalyserNode;
  source?: MediaStreamAudioSourceNode;
  data?: Uint8Array<ArrayBuffer>;
  volume: number;
  lastSpeaking: boolean;
}

const SPEAKING_THRESHOLD = 0.045;
const DEFAULT_PEER_VOLUME = 0.6;

export class AudioController {
  private audioCtx: AudioContext | null = null;
  private localStream: MediaStream | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;
  private localData: Uint8Array<ArrayBuffer> | null = null;
  private localLastSpeaking = false;

  private remoteEntries = new Map<string, RemoteAudioEntry>();
  private rafId: number | null = null;
  private muted = false;
  private deafened = false;
  private currentDeviceId: string | undefined;
  private audioOptions: AudioOptions;

  private onLocalSpeaking?: (isSpeaking: boolean, level: number) => void;
  private onRemoteSpeaking?: SpeakingCallback;

  constructor(
    options: Partial<AudioOptions> = {},
    callbacks: {
      onLocalSpeaking?: (isSpeaking: boolean, level: number) => void;
      onRemoteSpeaking?: SpeakingCallback;
    } = {},
  ) {
    this.audioOptions = {
      echoCancellation: options.echoCancellation ?? true,
      noiseSuppression: options.noiseSuppression ?? true,
      autoGainControl: options.autoGainControl ?? true,
    };
    this.onLocalSpeaking = callbacks.onLocalSpeaking;
    this.onRemoteSpeaking = callbacks.onRemoteSpeaking;
  }

  /** Must be called inside a user gesture on mobile browsers (iOS Safari / Chrome). */
  async unlockAudio(): Promise<void> {
    if (!this.audioCtx) {
      const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioContextCtor) {
        this.audioCtx = new AudioContextCtor();
      }
    }
    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      try {
        await this.audioCtx.resume();
      } catch {
        // Ignore resume failure if not in gesture
      }
    }
    for (const entry of this.remoteEntries.values()) {
      entry.audioEl.play().catch(() => {});
    }
  }

  async ensureLocalStream(): Promise<MediaStream> {
    await this.unlockAudio();

    if (this.localStream && this.localStream.getAudioTracks().some((t) => t.readyState === 'live')) {
      return this.localStream;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        'Microphone access is unavailable. Use HTTPS (e.g. ngrok) on phones or localhost on PC.',
      );
    }

    const constraints: MediaStreamConstraints = {
      audio: {
        deviceId: this.currentDeviceId ? { exact: this.currentDeviceId } : undefined,
        echoCancellation: this.audioOptions.echoCancellation,
        noiseSuppression: this.audioOptions.noiseSuppression,
        autoGainControl: this.audioOptions.autoGainControl,
      },
      video: false,
    };

    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    this.localStream = stream;
    this.applyMuteState();
    this.attachLocalAnalyser(stream);
    this.startMeterLoop();
    return stream;
  }

  async setOptions(options: Partial<AudioOptions>): Promise<void> {
    this.audioOptions = { ...this.audioOptions, ...options };
    const track = this.localStream?.getAudioTracks()[0];
    if (track) {
      try {
        await track.applyConstraints({
          echoCancellation: this.audioOptions.echoCancellation,
          noiseSuppression: this.audioOptions.noiseSuppression,
          autoGainControl: this.audioOptions.autoGainControl,
        });
      } catch {
        // Some browsers ignore live applyConstraints; takes effect on next mic restart
      }
    }
  }

  async setInputDevice(deviceId: string | undefined): Promise<MediaStream | null> {
    this.currentDeviceId = deviceId;
    if (!this.localStream) return null;

    this.stopLocalStream();
    return this.ensureLocalStream();
  }

  async listAudioInputs(): Promise<MediaDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'audioinput');
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMuteState();
    if (muted && this.localLastSpeaking) {
      this.localLastSpeaking = false;
      this.onLocalSpeaking?.(false, 0);
    }
  }

  setDeafened(deafened: boolean): void {
    this.deafened = deafened;
    for (const entry of this.remoteEntries.values()) {
      entry.audioEl.muted = deafened;
    }
  }

  setPeerVolume(userId: string, volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume));
    const entry = this.remoteEntries.get(userId);
    if (!entry) return;
    entry.volume = clamped;
    entry.audioEl.volume = clamped;
  }

  getPeerVolume(userId: string): number {
    return this.remoteEntries.get(userId)?.volume ?? DEFAULT_PEER_VOLUME;
  }

  attachRemoteStream(userId: string, stream: MediaStream): void {
    const existing = this.remoteEntries.get(userId);
    if (existing && existing.stream === stream) return;
    if (existing) {
      this.detachRemoteStream(userId);
    }

    const audioEl = document.createElement('audio');
    audioEl.srcObject = stream;
    audioEl.autoplay = true;
    audioEl.setAttribute('playsinline', 'true');
    audioEl.volume = DEFAULT_PEER_VOLUME;
    audioEl.muted = this.deafened;
    audioEl.play().catch(() => {
      // Mobile browser may wait for next user gesture / unlockAudio()
    });

    const entry: RemoteAudioEntry = {
      stream,
      audioEl,
      volume: DEFAULT_PEER_VOLUME,
      lastSpeaking: false,
    };

    if (this.audioCtx) {
      try {
        const source = this.audioCtx.createMediaStreamSource(stream);
        const analyser = this.audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.5;
        source.connect(analyser);
        entry.source = source;
        entry.analyser = analyser;
        entry.data = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      } catch {
        // Fallback: playback still works via audioEl
      }
    }

    this.remoteEntries.set(userId, entry);
    this.startMeterLoop();
  }

  detachRemoteStream(userId: string): void {
    const entry = this.remoteEntries.get(userId);
    if (!entry) return;
    entry.audioEl.pause();
    entry.audioEl.srcObject = null;
    entry.source?.disconnect();
    this.remoteEntries.delete(userId);
    if (entry.lastSpeaking) {
      this.onRemoteSpeaking?.(userId, false, 0);
    }
  }

  stopLocalStream(): void {
    if (this.localSource) {
      this.localSource.disconnect();
      this.localSource = null;
    }
    this.localAnalyser = null;
    this.localData = null;

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }

    if (this.localLastSpeaking) {
      this.localLastSpeaking = false;
      this.onLocalSpeaking?.(false, 0);
    }
  }

  stopAll(): void {
    this.stopLocalStream();
    for (const userId of Array.from(this.remoteEntries.keys())) {
      this.detachRemoteStream(userId);
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  getLocalStream(): MediaStream | null {
    return this.localStream;
  }

  private applyMuteState(): void {
    if (!this.localStream) return;
    for (const track of this.localStream.getAudioTracks()) {
      track.enabled = !this.muted;
    }
  }

  private attachLocalAnalyser(stream: MediaStream): void {
    if (!this.audioCtx) return;
    try {
      if (this.localSource) this.localSource.disconnect();
      const source = this.audioCtx.createMediaStreamSource(stream);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.5;
      source.connect(analyser);
      this.localSource = source;
      this.localAnalyser = analyser;
      this.localData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    } catch {
      // Ignore analyser error
    }
  }

  private startMeterLoop(): void {
    if (this.rafId !== null) return;

    const tick = () => {
      if (this.localAnalyser && this.localData && !this.muted) {
        const level = this.measureRms(this.localAnalyser, this.localData);
        const speaking = level > SPEAKING_THRESHOLD;
        if (speaking !== this.localLastSpeaking || speaking) {
          this.localLastSpeaking = speaking;
          this.onLocalSpeaking?.(speaking, level);
        }
      }

      for (const [userId, entry] of this.remoteEntries.entries()) {
        if (!entry.analyser || !entry.data) continue;
        const level = this.measureRms(entry.analyser, entry.data);
        const speaking = level > SPEAKING_THRESHOLD;
        if (speaking !== entry.lastSpeaking || speaking) {
          entry.lastSpeaking = speaking;
          this.onRemoteSpeaking?.(userId, speaking, level);
        }
      }

      if (this.localStream || this.remoteEntries.size > 0) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.rafId = null;
      }
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private measureRms(analyser: AnalyserNode, data: Uint8Array<ArrayBuffer>): number {
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) {
      const normalized = (data[i] - 128) / 128;
      sum += normalized * normalized;
    }
    const rms = Math.sqrt(sum / data.length);
    return Math.min(1, rms * 2.5);
  }
}
