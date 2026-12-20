import {
  computeAudioBandsFromSpectrum,
  createSilentAudioEnergy,
  type AudioEnergySample,
} from './stage3dStudioPro';

/**
 * Lightweight Web Audio API analyser that computes Bass/Mid/Treble energy
 * inside the render loop without triggering 60Hz React state updates.
 */
export class StageAudioAnalyzer {
  private audioEl: HTMLAudioElement | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private bins: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(128));
  private objectUrl: string | null = null;
  private prevBass = 0;
  private lastBeatTime = 0;

  public current: AudioEnergySample = createSilentAudioEnergy();
  public fileName: string | null = null;

  public loadFile(file: File): string {
    this.disposeAudioUrl();
    const url = URL.createObjectURL(file);
    this.objectUrl = url;
    this.fileName = file.name;

    if (!this.audioEl) {
      this.audioEl = new Audio();
      this.audioEl.crossOrigin = 'anonymous';
      this.audioEl.loop = true;
      this.audioEl.volume = 0.85;
    }
    this.audioEl.src = url;
    this.audioEl.load();
    this.current = { ...createSilentAudioEnergy(), playing: false };
    return file.name;
  }

  private ensureContext(): void {
    if (!this.audioEl) return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.72;
      this.bins = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
      this.sourceNode = this.ctx.createMediaElementSource(this.audioEl);
      this.sourceNode.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public async play(): Promise<boolean> {
    if (!this.audioEl || !this.objectUrl) return false;
    this.ensureContext();
    try {
      await this.audioEl.play();
      this.current.playing = true;
      return true;
    } catch {
      this.current.playing = false;
      return false;
    }
  }

  public pause(): void {
    this.audioEl?.pause();
    this.current.playing = false;
  }

  public setVolume(vol: number): void {
    if (this.audioEl) {
      this.audioEl.volume = Math.max(0, Math.min(1, vol));
    }
  }

  public isPlaying(): boolean {
    return Boolean(this.audioEl && !this.audioEl.paused && !this.audioEl.ended);
  }

  public getProgress(): { currentSec: number; durationSec: number } {
    if (!this.audioEl) return { currentSec: 0, durationSec: 0 };
    return {
      currentSec: Number.isFinite(this.audioEl.currentTime) ? this.audioEl.currentTime : 0,
      durationSec: Number.isFinite(this.audioEl.duration) ? this.audioEl.duration : 0,
    };
  }

  public sampleBins(): Uint8Array<ArrayBuffer> {
    if (this.analyser && this.isPlaying()) {
      this.analyser.getByteFrequencyData(this.bins);
    } else {
      this.bins.fill(0);
    }
    return this.bins;
  }

  public sampleEnergy(): AudioEnergySample {
    const playing = this.isPlaying();
    if (!playing || !this.analyser) {
      this.current = createSilentAudioEnergy();
      return this.current;
    }

    this.analyser.getByteFrequencyData(this.bins);
    const bands = computeAudioBandsFromSpectrum(
      this.bins,
      this.ctx?.sampleRate ?? 44100,
      this.analyser.fftSize
    );

    const now = performance.now();
    const bassJump = bands.bass - this.prevBass;
    const beatHit = bands.bass > 0.52 && bassJump > 0.08 && now - this.lastBeatTime > 210;
    if (beatHit) {
      this.lastBeatTime = now;
    }
    this.prevBass = bands.bass * 0.6 + this.prevBass * 0.4;

    this.current = {
      ...bands,
      beatHit,
      playing: true,
    };
    return this.current;
  }

  private disposeAudioUrl(): void {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.removeAttribute('src');
    }
    if (this.objectUrl) {
      URL.revokeObjectURL(this.objectUrl);
      this.objectUrl = null;
    }
    this.fileName = null;
    this.current = createSilentAudioEnergy();
  }

  public dispose(): void {
    this.disposeAudioUrl();
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // noop
      }
      this.sourceNode = null;
    }
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch {
        // noop
      }
      this.analyser = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.audioEl = null;
  }
}
