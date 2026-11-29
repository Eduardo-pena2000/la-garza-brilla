/**
 * Game Audio Manager powered by Web Audio API
 * Provides ultra-low latency (< 1ms) in-memory buffered sound playback for mobile & web.
 */

export type SfxName = "pop" | "sacar" | "marcar" | "winner";

class SoundManager {
  private ctx: AudioContext | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private unlocked = false;

  constructor() {
    if (typeof window !== "undefined") {
      const unlock = () => {
        this.unlockContext();
        window.removeEventListener("pointerdown", unlock);
        window.removeEventListener("touchstart", unlock);
        window.removeEventListener("keydown", unlock);
      };
      window.addEventListener("pointerdown", unlock, { passive: true, once: true });
      window.addEventListener("touchstart", unlock, { passive: true, once: true });
      window.addEventListener("keydown", unlock, { passive: true, once: true });
    }
  }

  private getContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      } catch {
        return null;
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private unlockContext() {
    const ctx = this.getContext();
    if (ctx && !this.unlocked) {
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      this.unlocked = true;
      // Preload core sound effects as soon as user interacts
      this.preloadCommonSfx();
    }
  }

  /**
   * Fetches and decodes an audio file into an AudioBuffer stored in RAM
   */
  async loadBuffer(url: string): Promise<AudioBuffer | null> {
    if (this.bufferCache.has(url)) {
      return this.bufferCache.get(url)!;
    }

    const ctx = this.getContext();
    if (!ctx) return null;

    try {
      const response = await fetch(url);
      if (!response.ok) return null;
      const arrayBuffer = await response.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuffer);
      this.bufferCache.set(url, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  /**
   * Preload the core sound effects for zero-latency gameplay
   */
  async preloadCommonSfx() {
    const sfxList: SfxName[] = ["pop", "sacar", "marcar", "winner"];
    await Promise.all(
      sfxList.map((name) => this.loadBuffer(`/audio/effects/${name}.mp3`))
    );
  }

  /**
   * Preload upcoming card voice callouts in memory
   */
  preloadCardVoices(cardNumbers: number[], voice: string = "default") {
    const basePath = voice === "default" ? "/audio/cards" : `/audio/cards/${voice}`;
    for (const c of cardNumbers) {
      const url = `${basePath}/b${c}.mp3`;
      if (!this.bufferCache.has(url)) {
        this.loadBuffer(url).catch(() => {});
      }
    }
  }

  /**
   * Plays a sound effect with zero latency using Web Audio API buffer.
   * If Web Audio API is unavailable, gracefully falls back to HTMLAudioElement.
   */
  async playSfx(name: SfxName, volume: number = 0.6) {
    const url = `/audio/effects/${name}.mp3`;
    const ctx = this.getContext();

    if (ctx) {
      try {
        let buffer = this.bufferCache.get(url);
        if (!buffer) {
          buffer = (await this.loadBuffer(url)) ?? undefined;
        }

        if (buffer) {
          const source = ctx.createBufferSource();
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(volume, ctx.currentTime);
          source.buffer = buffer;
          source.connect(gain);
          gain.connect(ctx.destination);
          source.start(0);
          return;
        }
      } catch {}
    }

    // Fallback for edge cases
    try {
      const fallback = new Audio(url);
      fallback.volume = volume;
      fallback.play().catch(() => {});
    } catch {}
  }

  /**
   * Plays a card voice callout, stopping any prior card voice so they don't overlap.
   */
  async playCardVoice(cardNumber: number, voice: string = "default", volume: number = 1.0) {
    const basePath = voice === "default" ? "/audio/cards" : `/audio/cards/${voice}`;
    const url = `${basePath}/b${cardNumber}.mp3`;
    const ctx = this.getContext();

    // Stop currently running voice if any
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.stop();
        this.activeVoiceSource.disconnect();
      } catch {}
      this.activeVoiceSource = null;
    }

    if (ctx) {
      try {
        let buffer = this.bufferCache.get(url);
        if (!buffer) {
          buffer = (await this.loadBuffer(url)) ?? undefined;
        }

        if (buffer) {
          const source = ctx.createBufferSource();
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(volume, ctx.currentTime);
          source.buffer = buffer;
          source.connect(gain);
          gain.connect(ctx.destination);

          this.activeVoiceSource = source;
          source.onended = () => {
            if (this.activeVoiceSource === source) {
              this.activeVoiceSource = null;
            }
          };

          source.start(0);
          return;
        }
      } catch {}
    }

    // Fallback for edge cases
    try {
      const fallback = new Audio(url);
      fallback.volume = volume;
      fallback.play().catch(() => {});
    } catch {}
  }

  /**
   * Synthesized crisp wooden/casino wheel peg clack synchronized with wheel rotation.
   */
  playWheelTick(velocity01: number = 1) {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const v = Math.max(0.15, Math.min(1, velocity01));
      const now = ctx.currentTime;

      // 1. Crisp wooden peg tap (triangle sweep)
      const osc = ctx.createOscillator();
      const oscGain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(750 + v * 250, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.022);
      oscGain.gain.setValueAtTime(0.12 + v * 0.12, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.026);
      osc.connect(oscGain);
      oscGain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.028);

      // 2. Short bandpass noise transient for realistic mechanical clack
      const sampleRate = ctx.sampleRate;
      const len = Math.max(1, Math.floor(sampleRate * 0.014));
      const buffer = ctx.createBuffer(1, len, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
      const noise = ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1800 + v * 700, now);
      filter.Q.setValueAtTime(2.5, now);
      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.08 + v * 0.08, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.014);
      noise.connect(filter);
      filter.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noise.start(now);
    } catch {}
  }

  /**
   * Warm, clean two-note golden chime for roulette reward reveal (no confetti sound).
   */
  playRewardChime() {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      const notes = [
        { freq: 1046.5, delay: 0, gain: 0.18 }, // C6
        { freq: 1567.98, delay: 0.095, gain: 0.2 }, // G6
      ];
      notes.forEach(({ freq, delay, gain }) => {
        const start = now + delay;
        const osc = ctx.createOscillator();
        const overtone = ctx.createOscillator();
        const g = ctx.createGain();

        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, start);

        overtone.type = "triangle";
        overtone.frequency.setValueAtTime(freq * 2, start);
        const overtoneGain = ctx.createGain();
        overtoneGain.gain.setValueAtTime(0.18, start);

        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(gain, start + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0008, start + 0.42);

        osc.connect(g);
        overtone.connect(overtoneGain);
        overtoneGain.connect(g);
        g.connect(ctx.destination);

        osc.start(start);
        overtone.start(start);
        osc.stop(start + 0.44);
        overtone.stop(start + 0.44);
      });
    } catch {}
  }
}

export const soundManager = new SoundManager();
export const playSfx = (name: SfxName, volume?: number) => soundManager.playSfx(name, volume);
export const playWheelTick = (velocity01?: number) => soundManager.playWheelTick(velocity01);
export const playRewardChime = () => soundManager.playRewardChime();
