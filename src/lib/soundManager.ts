/**
 * Game Audio Manager powered by Web Audio API + iOS-safe HTMLAudioElement playback.
 * Handles autoplay unlock persistence, iOS hardware silent switch bypass (via AudioSession & <audio>),
 * app-switch interruption recovery, and blocked-state notifications for the UI.
 */

export type SfxName = "pop" | "sacar" | "marcar" | "winner";

const SILENT_WAV_DATA_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

interface PendingVoice {
  cardNumber: number;
  voice: string;
  volume: number;
  timestamp: number;
}

function detectIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function enablePlaybackAudioSession(): void {
  try {
    const nav = navigator as unknown as { audioSession?: { type: string } };
    if (nav.audioSession && nav.audioSession.type !== "playback") {
      nav.audioSession.type = "playback";
    }
  } catch {}
}

class SoundManager {
  private ctx: AudioContext | null = null;
  private bufferCache = new Map<string, AudioBuffer>();
  private warmedUrls = new Set<string>();
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private voiceAudioEl: HTMLAudioElement | null = null;
  private htmlAudioUnlocked = false;
  private sfxPreloaded = false;
  private audioBlocked = false;
  private blockedListeners = new Set<(blocked: boolean) => void>();
  private pendingVoice: PendingVoice | null = null;
  private voicePlayToken = 0;
  private readonly isIOS = detectIOS();

  constructor() {
    if (typeof window !== "undefined") {
      const handleUserGesture = () => {
        if (
          this.ctx?.state === "running" &&
          this.htmlAudioUnlocked &&
          !this.audioBlocked &&
          !this.pendingVoice
        ) {
          return;
        }
        this.unlock();
      };

      window.addEventListener("click", handleUserGesture, { passive: true, capture: true });
      window.addEventListener("touchend", handleUserGesture, { passive: true, capture: true });
      window.addEventListener("pointerdown", handleUserGesture, { passive: true, capture: true });
      window.addEventListener("keydown", handleUserGesture, { passive: true, capture: true });

      if (typeof document !== "undefined") {
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible" && this.ctx && this.ctx.state !== "running") {
            this.ctx.resume().catch(() => {});
          }
        });
      }
    }
  }

  private setAudioBlocked(blocked: boolean) {
    if (this.audioBlocked === blocked) return;
    this.audioBlocked = blocked;
    this.blockedListeners.forEach((cb) => {
      try {
        cb(blocked);
      } catch {}
    });
  }

  isBlocked(): boolean {
    return this.audioBlocked;
  }

  subscribeBlocked(cb: (blocked: boolean) => void): () => void {
    this.blockedListeners.add(cb);
    return () => {
      this.blockedListeners.delete(cb);
    };
  }

  private getContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          ctx.onstatechange = () => {
            if (ctx.state === "running") {
              this.setAudioBlocked(false);
              this.flushPendingVoice();
            }
          };
          this.ctx = ctx;
        }
      } catch {
        return null;
      }
    }
    if (this.ctx && this.ctx.state !== "running") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getOrCreateVoiceAudioEl(): HTMLAudioElement | null {
    if (typeof window === "undefined") return null;
    if (!this.voiceAudioEl) {
      const el = new Audio();
      el.preload = "auto";
      el.setAttribute("playsinline", "true");
      el.setAttribute("webkit-playsinline", "true");
      this.voiceAudioEl = el;
    }
    return this.voiceAudioEl;
  }

  /**
   * Synchronously unlocks Web Audio API and shared HTMLAudioElement inside a user gesture.
   * Safe to call repeatedly across navigation/buttons.
   */
  unlock(): void {
    if (typeof window === "undefined") return;
    enablePlaybackAudioSession();

    const ctx = this.getContext();
    if (ctx) {
      try {
        // Play a 1-sample silent buffer to wake iOS WebKit AudioContext
        const silentBuf = ctx.createBuffer(1, 1, ctx.sampleRate || 22050);
        const src = ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(ctx.destination);
        src.start(0);
      } catch {}

      if (ctx.state !== "running") {
        ctx
          .resume()
          .then(() => {
            if (ctx.state === "running") {
              this.setAudioBlocked(false);
              this.flushPendingVoice();
            }
          })
          .catch(() => {});
      }
    }

    const el = this.getOrCreateVoiceAudioEl();
    if (el && !this.htmlAudioUnlocked && el.paused) {
      try {
        const tokenBefore = this.voicePlayToken;
        el.muted = true;
        el.src = SILENT_WAV_DATA_URI;
        const p = el.play();
        if (p && typeof p.then === "function") {
          p.then(() => {
            try {
              if (this.voicePlayToken === tokenBefore && el.src === SILENT_WAV_DATA_URI) {
                el.pause();
                el.currentTime = 0;
              }
              el.muted = false;
            } catch {}
            this.htmlAudioUnlocked = true;
            this.setAudioBlocked(false);
            this.flushPendingVoice();
          }).catch(() => {
            try {
              el.muted = false;
            } catch {}
          });
        } else {
          this.htmlAudioUnlocked = true;
          el.muted = false;
        }
      } catch {
        try {
          el.muted = false;
        } catch {}
      }
    } else if (this.htmlAudioUnlocked && (this.audioBlocked || this.pendingVoice)) {
      this.setAudioBlocked(false);
      this.flushPendingVoice();
    }

    if (!this.sfxPreloaded) {
      this.sfxPreloaded = true;
      this.preloadCommonSfx().catch(() => {});
    }
  }

  private flushPendingVoice() {
    const pending = this.pendingVoice;
    if (!pending) return;
    this.pendingVoice = null;
    if (Date.now() - pending.timestamp < 8000) {
      this.playCardVoice(pending.cardNumber, pending.voice, pending.volume).catch(() => {});
    }
  }

  stopVoice(): void {
    this.voicePlayToken++;
    this.pendingVoice = null;
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.stop();
        this.activeVoiceSource.disconnect();
      } catch {}
      this.activeVoiceSource = null;
    }
    if (this.voiceAudioEl) {
      try {
        this.voiceAudioEl.pause();
      } catch {}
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
      if (this.bufferCache.size >= 70) {
        const oldestKey = this.bufferCache.keys().next().value;
        if (oldestKey) this.bufferCache.delete(oldestKey);
      }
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
    await Promise.all(sfxList.map((name) => this.loadBuffer(`/audio/effects/${name}.mp3`)));
  }

  /**
   * Preload upcoming card voice callouts in memory (or HTTP cache on iOS)
   */
  preloadCardVoices(cardNumbers: number[], voice: string = "default") {
    const resolvedVoice = voice === "default" ? "1" : voice;
    const basePath = `/audio/cards/${resolvedVoice}`;
    for (const c of cardNumbers) {
      const url = `${basePath}/b${c}.mp3`;
      if (this.isIOS || !this.ctx) {
        if (!this.warmedUrls.has(url)) {
          this.warmedUrls.add(url);
          fetch(url).catch(() => {});
        }
      } else if (!this.bufferCache.has(url)) {
        this.loadBuffer(url).catch(() => {});
      }
    }
  }

  private async playViaHtmlAudio(
    url: string,
    volume: number,
    token: number
  ): Promise<"ok" | "blocked" | "error"> {
    const el = this.getOrCreateVoiceAudioEl();
    if (!el) return "error";
    try {
      el.pause();
      el.muted = false;
      el.volume = Math.max(0, Math.min(1, volume));
      el.src = url;
      el.currentTime = 0;
      await el.play();
      if (token !== this.voicePlayToken) {
        el.pause();
        return "ok";
      }
      this.htmlAudioUnlocked = true;
      this.setAudioBlocked(false);
      this.pendingVoice = null;
      return "ok";
    } catch (err: unknown) {
      const name = (err as { name?: string })?.name;
      if (name === "NotAllowedError") return "blocked";
      if (name === "AbortError") return "ok";
      return "error";
    }
  }

  /**
   * Plays a sound effect with zero latency using Web Audio API buffer.
   * Only uses BufferSource when AudioContext is actually running; otherwise falls back to HTMLAudio.
   */
  async playSfx(name: SfxName, volume: number = 0.6) {
    enablePlaybackAudioSession();
    const url = `/audio/effects/${name}.mp3`;
    const ctx = this.getContext();

    if (ctx) {
      if (ctx.state !== "running") {
        await ctx.resume().catch(() => {});
      }
      if (ctx.state === "running") {
        try {
          let buffer = this.bufferCache.get(url);
          if (!buffer) {
            buffer = (await this.loadBuffer(url)) ?? undefined;
          }
          if (buffer && ctx.state === "running") {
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
    }

    try {
      const fallback = new Audio(url);
      fallback.volume = Math.max(0, Math.min(1, volume));
      fallback.play().catch(() => {});
    } catch {}
  }

  /**
   * Plays a card voice callout, stopping any prior card voice so they don't overlap.
   * On iOS prefers HTMLAudioElement (audible even with hardware silent switch ON).
   */
  async playCardVoice(cardNumber: number, voice: string = "default", volume: number = 1.0) {
    enablePlaybackAudioSession();
    const token = ++this.voicePlayToken;
    const resolvedVoice = voice === "default" ? "1" : voice;
    const basePath = `/audio/cards/${resolvedVoice}`;
    const url = `${basePath}/b${cardNumber}.mp3`;

    // Stop currently running voice if any
    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.stop();
        this.activeVoiceSource.disconnect();
      } catch {}
      this.activeVoiceSource = null;
    }
    if (this.voiceAudioEl) {
      try {
        this.voiceAudioEl.pause();
      } catch {}
    }

    if (this.isIOS) {
      const res = await this.playViaHtmlAudio(url, volume, token);
      if (token !== this.voicePlayToken) return;
      if (res === "ok") return;
      if (res === "blocked") {
        this.pendingVoice = { cardNumber, voice, volume, timestamp: Date.now() };
        this.setAudioBlocked(true);
        return;
      }
    }

    const ctx = this.getContext();
    if (ctx) {
      if (ctx.state !== "running") {
        await ctx.resume().catch(() => {});
      }
      if (token !== this.voicePlayToken) return;
      if (ctx.state === "running") {
        try {
          let buffer = this.bufferCache.get(url);
          if (!buffer) {
            buffer = (await this.loadBuffer(url)) ?? undefined;
          }
          if (token !== this.voicePlayToken) return;
          if (buffer && ctx.state === "running") {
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
            this.setAudioBlocked(false);
            this.pendingVoice = null;
            return;
          }
        } catch {}
      }
    }

    if (token !== this.voicePlayToken) return;
    const htmlRes = await this.playViaHtmlAudio(url, volume, token);
    if (token !== this.voicePlayToken) return;
    if (htmlRes === "blocked") {
      this.pendingVoice = { cardNumber, voice, volume, timestamp: Date.now() };
      this.setAudioBlocked(true);
    }
  }

  /**
   * Plays the "¡Corre y se va corriendo!" intro callout (b0.mp3) and awaits completion
   * so the first drawn card does not cut it off.
   */
  async playIntroCallout(
    voice: string = "default",
    volume: number = 1.0,
    maxWaitMs: number = 3500
  ): Promise<void> {
    enablePlaybackAudioSession();
    const token = ++this.voicePlayToken;
    const resolvedVoice = voice === "default" ? "1" : voice;
    const primaryUrl = `/audio/cards/${resolvedVoice}/b0.mp3`;
    const fallbackUrl = "/audio/cards/1/b0.mp3";

    if (this.activeVoiceSource) {
      try {
        this.activeVoiceSource.stop();
        this.activeVoiceSource.disconnect();
      } catch {}
      this.activeVoiceSource = null;
    }
    if (this.voiceAudioEl) {
      try {
        this.voiceAudioEl.pause();
      } catch {}
    }

    const waitWithGuard = (promise: Promise<void>) =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, maxWaitMs);
        promise.finally(() => {
          clearTimeout(timer);
          resolve();
        });
      });

    const playHtmlAndWait = async (url: string): Promise<"ok" | "blocked" | "error"> => {
      const el = this.getOrCreateVoiceAudioEl();
      if (!el) return "error";
      const res = await this.playViaHtmlAudio(url, volume, token);
      if (res !== "ok" || token !== this.voicePlayToken) return res;

      await waitWithGuard(
        new Promise<void>((resolve) => {
          const done = () => {
            el.removeEventListener("ended", done);
            el.removeEventListener("error", done);
            el.removeEventListener("pause", done);
            resolve();
          };
          el.addEventListener("ended", done, { once: true });
          el.addEventListener("error", done, { once: true });
          el.addEventListener("pause", done, { once: true });
        })
      );
      return "ok";
    };

    if (this.isIOS) {
      let finalRes = await playHtmlAndWait(primaryUrl);
      if (finalRes === "ok" || token !== this.voicePlayToken) return;
      if (finalRes === "error" && primaryUrl !== fallbackUrl) {
        finalRes = await playHtmlAndWait(fallbackUrl);
        if (finalRes === "ok" || token !== this.voicePlayToken) return;
      }
      if (finalRes === "blocked") {
        this.pendingVoice = { cardNumber: 0, voice, volume, timestamp: Date.now() };
        this.setAudioBlocked(true);
        return;
      }
    }

    const ctx = this.getContext();
    if (ctx) {
      if (ctx.state !== "running") {
        await ctx.resume().catch(() => {});
      }
      if (token !== this.voicePlayToken) return;
      if (ctx.state === "running") {
        try {
          let buffer = this.bufferCache.get(primaryUrl) ?? (await this.loadBuffer(primaryUrl));
          if (!buffer && primaryUrl !== fallbackUrl) {
            buffer = this.bufferCache.get(fallbackUrl) ?? (await this.loadBuffer(fallbackUrl));
          }
          if (token !== this.voicePlayToken) return;
          if (buffer && ctx.state === "running") {
            const source = ctx.createBufferSource();
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(volume, ctx.currentTime);
            source.buffer = buffer;
            source.connect(gain);
            gain.connect(ctx.destination);
            this.activeVoiceSource = source;

            await waitWithGuard(
              new Promise<void>((resolve) => {
                source.onended = () => {
                  if (this.activeVoiceSource === source) {
                    this.activeVoiceSource = null;
                  }
                  resolve();
                };
                source.start(0);
              })
            );
            this.setAudioBlocked(false);
            this.pendingVoice = null;
            return;
          }
        } catch {}
      }
    }

    if (token !== this.voicePlayToken) return;
    let finalHtmlRes = await playHtmlAndWait(primaryUrl);
    if (finalHtmlRes === "ok" || token !== this.voicePlayToken) return;
    if (finalHtmlRes === "error" && primaryUrl !== fallbackUrl) {
      finalHtmlRes = await playHtmlAndWait(fallbackUrl);
      if (finalHtmlRes === "ok" || token !== this.voicePlayToken) return;
    }
    if (finalHtmlRes === "blocked") {
      this.pendingVoice = { cardNumber: 0, voice, volume, timestamp: Date.now() };
      this.setAudioBlocked(true);
      return;
    }

    // Last-resort Web Speech API fallback if audio files failed to load
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      await waitWithGuard(
        new Promise<void>((resolve) => {
          try {
            const utter = new SpeechSynthesisUtterance("¡Corre y se va corriendo!");
            utter.lang = "es-MX";
            utter.rate = 1.05;
            utter.onend = () => resolve();
            utter.onerror = () => resolve();
            window.speechSynthesis.speak(utter);
          } catch {
            resolve();
          }
        })
      );
    }
  }

  /**
   * Synthesized crisp wooden/casino wheel peg clack synchronized with wheel rotation.
   */
  playWheelTick(velocity01: number = 1) {
    enablePlaybackAudioSession();
    const ctx = this.getContext();
    if (!ctx) return;
    if (ctx.state !== "running") {
      ctx.resume().catch(() => {});
    }
    try {
      const v = Math.max(0.15, Math.min(1, velocity01));
      const now = ctx.currentTime;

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
    enablePlaybackAudioSession();
    const ctx = this.getContext();
    if (!ctx) return;
    if (ctx.state !== "running") {
      ctx.resume().catch(() => {});
    }
    try {
      const now = ctx.currentTime;
      const notes = [
        { freq: 1046.5, delay: 0, gain: 0.18 },
        { freq: 1567.98, delay: 0.095, gain: 0.2 },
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
