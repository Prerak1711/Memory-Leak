export interface AudioSettings {
  master: number;
  music: number;
  effects: number;
  voice: number;
}

const DEFAULT_AUDIO: AudioSettings = {
  master: 0.65,
  music: 0.4,
  effects: 0.7,
  voice: 0.8,
};

const STORAGE_KEY = 'ml_audio_settings';

export function loadAudioSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_AUDIO;
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      master: typeof parsed.master === 'number' ? Math.max(0, Math.min(1, parsed.master)) : DEFAULT_AUDIO.master,
      music: typeof parsed.music === 'number' ? Math.max(0, Math.min(1, parsed.music)) : DEFAULT_AUDIO.music,
      effects: typeof parsed.effects === 'number' ? Math.max(0, Math.min(1, parsed.effects)) : DEFAULT_AUDIO.effects,
      voice: typeof parsed.voice === 'number' ? Math.max(0, Math.min(1, parsed.voice)) : DEFAULT_AUDIO.voice,
    };
  } catch {
    return DEFAULT_AUDIO;
  }
}

class ArchiveAudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private effectsGain: GainNode | null = null;
  private droneOscs: OscillatorNode[] = [];
  private settings: AudioSettings = DEFAULT_AUDIO;
  private ambienceStarted = false;

  constructor() {
    if (typeof window !== 'undefined') {
      this.settings = loadAudioSettings();
    }
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.effectsGain = this.ctx.createGain();
      this.musicGain.connect(this.masterGain);
      this.effectsGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applyGains();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private applyGains(): void {
    if (!this.ctx || !this.masterGain || !this.musicGain || !this.effectsGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.settings.master, now, 0.05);
    this.musicGain.gain.setTargetAtTime(this.settings.music * 0.25, now, 0.1);
    this.effectsGain.gain.setTargetAtTime(this.settings.effects * 0.45, now, 0.05);
  }

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  updateSettings(next: Partial<AudioSettings>): AudioSettings {
    this.settings = { ...this.settings, ...next };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // ignore storage errors
    }
    this.applyGains();
    return this.getSettings();
  }

  startAmbience(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.musicGain || this.ambienceStarted) return;
    this.ambienceStarted = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    filter.connect(this.musicGain);

    const freqs = [46.25, 69.3, 92.5]; // Deep dark F#1 / C#2 / F#2 archive drone
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sawtooth' : 'sine';
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 0.12 : 0.08;
      osc.connect(g);
      g.connect(filter);
      osc.start();
      this.droneOscs.push(osc);
    });
  }

  playTone(freq: number, duration: number, type: OscillatorType = 'sine', endFreq?: number, gainAmt = 0.2): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    const now = ctx.currentTime;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainAmt, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.effectsGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick(): void {
    this.playTone(620, 0.055, 'triangle', 420, 0.15);
  }

  playInspect(): void {
    this.playTone(440, 0.18, 'sine', 660, 0.18);
    setTimeout(() => this.playTone(880, 0.22, 'sine', 990, 0.12), 60);
  }

  playJoin(): void {
    this.playTone(320, 0.12, 'triangle', 520, 0.18);
  }

  playDistortion(): void {
    this.playTone(140, 0.85, 'sawtooth', 52, 0.35);
    setTimeout(() => this.playTone(920, 0.18, 'square', 190, 0.18), 110);
    setTimeout(() => this.playTone(680, 0.28, 'sawtooth', 120, 0.22), 290);
  }

  playVerify(): void {
    this.playTone(523.25, 0.14, 'sine', 659.25, 0.18);
    setTimeout(() => this.playTone(783.99, 0.26, 'sine', 1046.5, 0.18), 90);
  }

  playVictory(): void {
    [261.63, 329.63, 392, 523.25].forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.55, 'triangle', undefined, 0.2), i * 110);
    });
  }

  playDefeat(): void {
    [220, 196, 174.61, 146.83].forEach((f, i) => {
      setTimeout(() => this.playTone(f, 0.5, 'sawtooth', undefined, 0.14), i * 120);
    });
  }

  playDoorSlide(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.42);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 240;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.effectsGain);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  playConsoleBeep(): void {
    this.playTone(760, 0.08, 'sine', 920, 0.14);
    setTimeout(() => this.playTone(1080, 0.09, 'sine', undefined, 0.1), 70);
  }

  /**
   * Plays a synthesized forensic audio representation (ambient room hum, splice artifacts,
   * toggle clicks, or radio cadence) so audio fragments are genuinely playable in-browser.
   * Returns a stop cleanup function.
   */
  startEvidenceAudio(mediaKey: string | undefined, durationSec: number, startOffsetSec = 0): () => void {
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsGain) return () => {};
    const now = ctx.currentTime;
    const remaining = Math.max(0.5, durationSec - startOffsetSec);
    const nodes: AudioNode[] = [];
    const stops: Array<() => void> = [];

    // Baseline hum: MZ-09 deliberately plays anomalous 60 Hz hum vs native 42 Hz!
    const baseHum = mediaKey === 'mz-09' ? 60 : 42;
    const humOsc = ctx.createOscillator();
    const humGain = ctx.createGain();
    humOsc.type = mediaKey === 'mz-09' ? 'sawtooth' : 'sine';
    humOsc.frequency.setValueAtTime(baseHum, now);
    humGain.gain.value = 0.08;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 210;
    humOsc.connect(lp);
    lp.connect(humGain);
    humGain.connect(this.effectsGain);
    humOsc.start(now);
    humOsc.stop(now + remaining);
    nodes.push(humOsc, humGain, lp);
    stops.push(() => {
      try {
        humOsc.stop();
      } catch {
        // already stopped
      }
    });

    // Subtle filtered noise bed (ventilation / tape hiss)
    const bufferLen = Math.floor(ctx.sampleRate * Math.min(remaining, 12));
    const noiseBuf = ctx.createBuffer(1, bufferLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferLen; i++) data[i] = (Math.random() * 2 - 1) * 0.25;
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = mediaKey === 'mz-09' ? 880 : 620;
    bp.Q.value = 1.4;
    const nGain = ctx.createGain();
    nGain.gain.value = 0.045;
    noiseSrc.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.effectsGain);
    noiseSrc.start(now);
    noiseSrc.stop(now + remaining);
    stops.push(() => {
      try {
        noiseSrc.stop();
      } catch {
        // already stopped
      }
    });

    // Key acoustic cues synchronized to timestamps
    const timers: number[] = [];
    const scheduleTone = (atSec: number, freq: number, dur: number, type: OscillatorType, gain = 0.14) => {
      const rel = atSec - startOffsetSec;
      if (rel < 0 || rel >= remaining) return;
      const t = window.setTimeout(() => this.playTone(freq, dur, type, undefined, gain), rel * 1000);
      timers.push(t);
    };

    if (mediaKey === 'mz-09') {
      scheduleTone(2.0, 150, 0.35, 'sawtooth', 0.22);
      scheduleTone(4.2, 1650, 0.09, 'square', 0.2); // hard splice click
      scheduleTone(7.0, 740, 0.45, 'square', 0.13); // alarm beep
    } else if (mediaKey === 'mz-15') {
      scheduleTone(1.0, 1280, 0.06, 'triangle', 0.18);
      scheduleTone(1.3, 1320, 0.06, 'triangle', 0.18);
      scheduleTone(4.0, 523.25, 0.32, 'sine', 0.16);
      scheduleTone(4.35, 659.25, 0.32, 'sine', 0.14);
      scheduleTone(4.7, 392.0, 0.45, 'sine', 0.14);
    } else {
      scheduleTone(2.0, 310, 0.16, 'triangle', 0.08);
      scheduleTone(5.0, 360, 0.18, 'sine', 0.09);
      scheduleTone(7.5, 290, 0.16, 'triangle', 0.08);
    }

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      stops.forEach((fn) => fn());
      nodes.forEach((n) => {
        try {
          n.disconnect();
        } catch {
          // ignore
        }
      });
    };
  }
}

export const audioManager = new ArchiveAudioManager();
