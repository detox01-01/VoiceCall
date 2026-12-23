export interface SpeakingCallback {
  (userId: string, isSpeaking: boolean, level: number): void;
}

export interface AudioOptions {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
  /** Extra Web Audio voice-isolation filter + soft noise gate (fan/AC/rumble/hiss reduction). */
  enhancedNoiseCancellation: boolean;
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
// Noise gate thresholds (RMS normalized 0..1)
const GATE_OPEN_THRESHOLD = 0.032;
const GATE_CLOSE_THRESHOLD = 0.022;
const GATE_FLOOR_GAIN = 0.08; // Gentle attenuation so audio never sounds unnaturally dead
const GATE_HOLD_MS = 220; // Keeps word endings smooth without clipping

export class AudioController {
  private audioCtx: AudioContext | null = null;
  private rawLocalStream: MediaStream | null = null;
  private processedStream: MediaStream | null = null;
  private localAnalyser: AnalyserNode | null = null;
  private localSource: MediaStreamAudioSourceNode | null = null;
  private localHighPass: BiquadFilterNode | null = null;
  private localLowPass: BiquadFilterNode | null = null;
  private localCompressor: DynamicsCompressorNode | null = null;
  private localGateGain: GainNode | null = null;
  private localDestination: MediaStreamAudioDestinationNode | null = null;
  private localData: Uint8Array<ArrayBuffer> | null = null;
  private localLastSpeaking = false;
  private lastVoiceAt = 0;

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
      enhancedNoiseCancellation: options.enhancedNoiseCancellation ?? true,
    };
    this.onLocalSpeaking = callbacks.onLocalSpeaking;
    this.onRemoteSpeaking = callbacks.onRemoteSpeaking;
  }

  /** Must be called inside a user gesture on mobile browsers (iOS Safari / Chrome). */
  async unlockAudio(): Promise<void> {
    if (!this.audioCtx) {
      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

    const activeOut = this.processedStream ?? this.rawLocalStream;
    if (activeOut && activeOut.getAudioTracks().some((t) => t.readyState === 'live')) {
      return activeOut;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error(
        'Microphone access is unavailable. Use HTTPS (e.g. ngrok) on phones or localhost on PC.',
      );
    }

    let rawStream: MediaStream;
    try {
      const constraints: MediaStreamConstraints = {
        audio: {
          deviceId: this.currentDeviceId ? { exact: this.currentDeviceId } : undefined,
          echoCancellation: this.audioOptions.echoCancellation,
          noiseSuppression: this.audioOptions.noiseSuppression,
          autoGainControl: this.audioOptions.autoGainControl,
          channelCount: { ideal: 1 },
          sampleRate: { ideal: 48000 },
        },
        video: false,
      };
      rawStream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch (firstErr) {
      // Fallback for older Android Chrome / WebViews that reject strict constraints
      try {
        rawStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: this.audioOptions.echoCancellation,
            noiseSuppression: this.audioOptions.noiseSuppression,
            autoGainControl: this.audioOptions.autoGainControl,
          },
          video: false,
        });
      } catch {
        try {
          rawStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        } catch {
          throw firstErr;
        }
      }
    }
    this.rawLocalStream = rawStream;

    const outgoing = this.buildLocalProcessingGraph(rawStream);
    this.processedStream = outgoing;
    this.applyMuteState();
    this.startMeterLoop();
    return outgoing;
  }

  async setOptions(options: Partial<AudioOptions>): Promise<MediaStream | null> {
    const prevEnhanced = this.audioOptions.enhancedNoiseCancellation;
    this.audioOptions = { ...this.audioOptions, ...options };

    const rawTrack = this.rawLocalStream?.getAudioTracks()[0];
    if (rawTrack) {
      try {
        await rawTrack.applyConstraints({
          echoCancellation: this.audioOptions.echoCancellation,
          noiseSuppression: this.audioOptions.noiseSuppression,
          autoGainControl: this.audioOptions.autoGainControl,
        });
      } catch {
        // Some browsers ignore live applyConstraints; takes effect on next mic restart
      }
    }

    // If enhanced voice isolation was toggled mid-call, rebuild the processing graph cleanly
    if (
      this.rawLocalStream &&
      options.enhancedNoiseCancellation !== undefined &&
      options.enhancedNoiseCancellation !== prevEnhanced
    ) {
      this.disconnectLocalGraph();
      this.processedStream = this.buildLocalProcessingGraph(this.rawLocalStream);
      this.applyMuteState();
      return this.processedStream;
    }

    return null;
  }

  async setInputDevice(deviceId: string | undefined): Promise<MediaStream | null> {
    this.currentDeviceId = deviceId;
    if (!this.rawLocalStream) return null;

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
    this.disconnectLocalGraph();
    this.processedStream = null;

    if (this.rawLocalStream) {
      for (const track of this.rawLocalStream.getTracks()) {
        track.stop();
      }
      this.rawLocalStream = null;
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
    return this.processedStream ?? this.rawLocalStream;
  }

  private applyMuteState(): void {
    if (this.rawLocalStream) {
      for (const track of this.rawLocalStream.getAudioTracks()) {
        track.enabled = !this.muted;
      }
    }
    if (this.processedStream && this.processedStream !== this.rawLocalStream) {
      for (const track of this.processedStream.getAudioTracks()) {
        track.enabled = !this.muted;
      }
    }
  }

  private disconnectLocalGraph(): void {
    try {
      this.localSource?.disconnect();
      this.localHighPass?.disconnect();
      this.localLowPass?.disconnect();
      this.localCompressor?.disconnect();
      this.localGateGain?.disconnect();
      this.localAnalyser?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    this.localSource = null;
    this.localHighPass = null;
    this.localLowPass = null;
    this.localCompressor = null;
    this.localGateGain = null;
    this.localDestination = null;
    this.localAnalyser = null;
    this.localData = null;
  }

  /**
   * Builds a low-latency Web Audio voice-isolation chain:
   *   raw mic -> HighPass(110Hz) -> LowPass(6.5kHz) -> Compressor -> Soft Noise Gate -> Destination
   * Falls back cleanly to raw stream if Web Audio is unavailable or enhanced mode is off.
   */
  private buildLocalProcessingGraph(rawStream: MediaStream): MediaStream {
    if (!this.audioCtx) return rawStream;
    try {
      this.disconnectLocalGraph();
      const ctx = this.audioCtx;
      const source = ctx.createMediaStreamSource(rawStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.5;

      this.localSource = source;
      this.localAnalyser = analyser;
      this.localData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

      if (!this.audioOptions.enhancedNoiseCancellation) {
        source.connect(analyser);
        return rawStream;
      }

      // 1. Cut low-frequency rumble (fans, AC, wind, desk bumps)
      const highPass = ctx.createBiquadFilter();
      highPass.type = 'highpass';
      highPass.frequency.value = 110;
      highPass.Q.value = 0.7;

      // 2. Cut high-frequency hiss & harsh background clatter
      const lowPass = ctx.createBiquadFilter();
      lowPass.type = 'lowpass';
      lowPass.frequency.value = 6500;
      lowPass.Q.value = 0.7;

      // 3. Smooth dynamics so voice stays clear without boosting silent noise floor
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -24;
      compressor.knee.value = 18;
      compressor.ratio.value = 3;
      compressor.attack.value = 0.006;
      compressor.release.value = 0.16;

      // 4. Soft RMS noise gate controlled inside meter loop
      const gateGain = ctx.createGain();
      gateGain.gain.value = 1;

      const dest = ctx.createMediaStreamDestination();

      source.connect(highPass);
      highPass.connect(lowPass);
      lowPass.connect(analyser);
      lowPass.connect(gateGain);
      gateGain.connect(compressor);
      compressor.connect(dest);

      this.localHighPass = highPass;
      this.localLowPass = lowPass;
      this.localCompressor = compressor;
      this.localGateGain = gateGain;
      this.localDestination = dest;

      return dest.stream;
    } catch {
      return rawStream;
    }
  }

  private startMeterLoop(): void {
    if (this.rafId !== null) return;

    const tick = () => {
      if (this.localAnalyser && this.localData && !this.muted) {
        const level = this.measureRms(this.localAnalyser, this.localData);

        // Apply smooth soft noise gate when enhanced noise cancellation is active
        if (this.localGateGain && this.audioCtx && this.audioOptions.enhancedNoiseCancellation) {
          const now = performance.now();
          if (level >= GATE_OPEN_THRESHOLD) {
            this.lastVoiceAt = now;
            this.localGateGain.gain.setTargetAtTime(1.0, this.audioCtx.currentTime, 0.015);
          } else if (level < GATE_CLOSE_THRESHOLD && now - this.lastVoiceAt > GATE_HOLD_MS) {
            this.localGateGain.gain.setTargetAtTime(GATE_FLOOR_GAIN, this.audioCtx.currentTime, 0.06);
          }
        }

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

      if (this.rawLocalStream || this.remoteEntries.size > 0) {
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
