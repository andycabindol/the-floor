"use client";

import type { SoundName } from "@/engine/types";

/**
 * Mostly synthesised Web Audio SFX/music. Sampled assets:
 * /audio/duel.mp3 (duel bed), /audio/correct.mp3 (correct ding). TV only.
 */
type Voice = { type: OscillatorType; freq: number; to?: number; start?: number; dur: number; gain?: number; detune?: number };

const MUTE_KEY = "floor:muted";
const DUEL_BED = "/audio/duel.mp3";
const CORRECT_SFX = "/audio/correct.mp3";

class SoundEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private music: GainNode | null = null;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicStep = 0;
  private musicNext = 0;
  private musicMode: "calm" | "tense" | null = null;
  private samples = new Map<string, AudioBuffer>();
  private sampleLoads = new Map<string, Promise<AudioBuffer | null>>();
  private duelSource: AudioBufferSourceNode | null = null;
  muted = typeof window !== "undefined" && localStorage.getItem(MUTE_KEY) === "1";
  sfxLevel = 0.9;
  musicLevel = 0.35;
  enabled = true;

  get unlocked() {
    return !!this.ctx && this.ctx.state === "running";
  }

  async unlock() {
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      const comp = this.ctx.createDynamicsCompressor();
      comp.connect(this.master);
      this.sfx = this.ctx.createGain();
      this.sfx.connect(comp);
      this.music = this.ctx.createGain();
      this.music.gain.value = 0;
      this.music.connect(comp);
      this.applyLevels();
      void this.loadSample(DUEL_BED);
      void this.loadSample(CORRECT_SFX);
    }
    if (this.ctx.state !== "running") await this.ctx.resume();
  }

  private loadSample(url: string) {
    if (!this.ctx) return Promise.resolve(null);
    const hit = this.samples.get(url);
    if (hit) return Promise.resolve(hit);
    const pending = this.sampleLoads.get(url);
    if (pending) return pending;
    const ctx = this.ctx;
    const load = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`sample ${url} ${r.status}`);
        return r.arrayBuffer();
      })
      .then((buf) => ctx.decodeAudioData(buf))
      .then((decoded) => {
        this.samples.set(url, decoded);
        return decoded;
      })
      .catch(() => {
        this.sampleLoads.delete(url);
        return null;
      });
    this.sampleLoads.set(url, load);
    return load;
  }

  private playSample(url: string, out: AudioNode, at: number, gain = 1) {
    const buf = this.samples.get(url);
    if (!buf || !this.ctx) {
      void this.loadSample(url);
      return false;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(out);
    src.start(at);
    return true;
  }

  private stopDuelBed() {
    if (!this.duelSource) return;
    try {
      this.duelSource.stop();
    } catch {
      /* already stopped */
    }
    try {
      this.duelSource.disconnect();
    } catch {
      /* already disconnected */
    }
    this.duelSource = null;
  }

  private async startDuelBed() {
    const buf = await this.loadSample(DUEL_BED);
    if (!buf || !this.ctx || !this.music || this.musicMode !== "tense") return;
    this.stopDuelBed();
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(this.music);
    src.start();
    this.duelSource = src;
  }

  setMuted(m: boolean) {
    this.muted = m;
    localStorage.setItem(MUTE_KEY, m ? "1" : "0");
    this.applyLevels();
  }

  setLevels(enabled: boolean, sfx: number, music: number) {
    this.enabled = enabled;
    this.sfxLevel = sfx;
    this.musicLevel = music;
    this.applyLevels();
  }

  private applyLevels() {
    if (!this.ctx || !this.master || !this.sfx || !this.music) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted || !this.enabled ? 0 : 1, t, 0.05);
    this.sfx.gain.setTargetAtTime(this.sfxLevel, t, 0.05);
    if (this.musicMode) this.music.gain.setTargetAtTime(this.musicLevel * 0.6, t, 0.15);
  }

  private tone(v: Voice, out: AudioNode, at: number) {
    const ctx = this.ctx!;
    const t0 = at + (v.start ?? 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = v.type;
    osc.frequency.setValueAtTime(v.freq, t0);
    if (v.to) osc.frequency.exponentialRampToValueAtTime(v.to, t0 + v.dur);
    if (v.detune) osc.detune.value = v.detune;
    const peak = v.gain ?? 0.3;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + v.dur);
    osc.connect(g).connect(out);
    osc.start(t0);
    osc.stop(t0 + v.dur + 0.05);
  }

  private noise(dur: number, at: number, opts: { gain?: number; from?: number; to?: number; type?: BiquadFilterType } = {}) {
    const ctx = this.ctx!;
    const len = Math.ceil(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = opts.type ?? "bandpass";
    filter.frequency.setValueAtTime(opts.from ?? 800, at);
    filter.frequency.exponentialRampToValueAtTime(opts.to ?? 4000, at + dur);
    filter.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.25, at + dur * 0.4);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(filter).connect(g).connect(this.sfx!);
    src.start(at);
    src.stop(at + dur);
  }

  play(name: SoundName | "tick" | "categoryTick" | "beep" | "go", delaySec = 0) {
    if (!this.ctx || !this.sfx || this.ctx.state !== "running") return;
    const at = this.ctx.currentTime + Math.max(0, delaySec);
    const out = this.sfx;
    const T = (v: Voice) => this.tone(v, out, at);
    switch (name) {
      case "playerAdded":
        T({ type: "sine", freq: 420, to: 980, dur: 0.18, gain: 0.35 });
        T({ type: "triangle", freq: 1300, start: 0.09, dur: 0.16, gain: 0.15 });
        break;
      case "startGame":
        this.noise(1.1, at, { from: 300, to: 6000, gain: 0.18 });
        [262, 330, 392, 523].forEach((f, i) => T({ type: "sawtooth", freq: f, start: 0.9 + i * 0.015, dur: 1.2, gain: 0.09 }));
        T({ type: "sine", freq: 65, start: 0.9, dur: 1.0, gain: 0.5 });
        break;
      case "randomizerSpin":
        this.noise(0.6, at, { from: 200, to: 3000, gain: 0.12 });
        T({ type: "sine", freq: 55, to: 110, dur: 0.6, gain: 0.35 });
        break;
      case "categoryTick":
        T({ type: "triangle", freq: 520, dur: 0.07, gain: 0.26 });
        T({ type: "square", freq: 1040, dur: 0.03, gain: 0.1 });
        break;
      case "tick":
        T({ type: "square", freq: 1800, dur: 0.035, gain: 0.08 });
        T({ type: "sine", freq: 900, dur: 0.05, gain: 0.12 });
        break;
      case "randomizerSelect":
        T({ type: "sine", freq: 50, to: 38, dur: 0.9, gain: 0.7 });
        [523, 659, 784, 1047].forEach((f) => T({ type: "sawtooth", freq: f, dur: 0.9, gain: 0.07 }));
        this.noise(0.5, at, { from: 3000, to: 9000, gain: 0.12, type: "highpass" });
        break;
      case "opponentSelected":
        T({ type: "square", freq: 392, dur: 0.14, gain: 0.12 });
        T({ type: "square", freq: 587, start: 0.14, dur: 0.3, gain: 0.12 });
        T({ type: "sine", freq: 73, start: 0.14, dur: 0.5, gain: 0.45 });
        break;
      case "whoosh":
        this.noise(0.55, at, { from: 400, to: 5000, gain: 0.2 });
        break;
      case "countdown":
        [0, 1, 2].forEach((i) => this.play("beep", delaySec + i));
        break;
      case "beep":
        T({ type: "square", freq: 660, dur: 0.16, gain: 0.14 });
        T({ type: "sine", freq: 82, dur: 0.25, gain: 0.4 });
        break;
      case "duelStart":
      case "go":
        T({ type: "square", freq: 1320, dur: 0.5, gain: 0.13 });
        T({ type: "sawtooth", freq: 660, dur: 0.5, gain: 0.08 });
        T({ type: "sine", freq: 55, dur: 0.7, gain: 0.6 });
        this.noise(0.4, at, { from: 2000, to: 8000, gain: 0.12, type: "highpass" });
        break;
      case "correct":
        if (!this.playSample(CORRECT_SFX, out, at, 0.9)) {
          T({ type: "sine", freq: 988, dur: 0.5, gain: 0.32 });
          T({ type: "sine", freq: 1319, start: 0.07, dur: 0.6, gain: 0.26 });
        }
        break;
      case "wrong":
        T({ type: "square", freq: 150, dur: 0.28, gain: 0.16 });
        T({ type: "square", freq: 157, dur: 0.28, gain: 0.16 });
        break;
      case "pass":
        T({ type: "triangle", freq: 700, to: 260, dur: 0.35, gain: 0.25 });
        this.noise(0.3, at, { from: 3000, to: 500, gain: 0.08 });
        break;
      case "lowTime":
        T({ type: "square", freq: 1100, dur: 0.05, gain: 0.1 });
        T({ type: "sine", freq: 220, dur: 0.08, gain: 0.25 });
        break;
      case "timeExpired":
        T({ type: "sawtooth", freq: 98, dur: 1.1, gain: 0.22 });
        T({ type: "sawtooth", freq: 104, dur: 1.1, gain: 0.22 });
        T({ type: "square", freq: 49, dur: 1.1, gain: 0.12 });
        break;
      case "capture":
        [392, 494, 587, 784, 988].forEach((f, i) => T({ type: "triangle", freq: f, start: i * 0.09, dur: 0.35, gain: 0.16 }));
        this.noise(0.9, at + 0.2, { from: 500, to: 7000, gain: 0.1 });
        break;
      case "victory":
        [523, 659, 784, 1047].forEach((f, i) => T({ type: "sawtooth", freq: f, start: i * 0.14, dur: 0.5, gain: 0.08 }));
        [523, 659, 784, 1047, 1319].forEach((f) => T({ type: "triangle", freq: f, start: 0.62, dur: 2.2, gain: 0.08 }));
        T({ type: "sine", freq: 65, start: 0.62, dur: 2.0, gain: 0.5 });
        this.noise(2.4, at + 0.62, { from: 6000, to: 9000, gain: 0.08, type: "highpass" });
        break;
    }
  }

  /** Calm floor = generated pulse. Tense duel = looping /audio/duel.mp3 bed. */
  setMusic(mode: "calm" | "tense" | null) {
    if (!this.ctx || !this.music) return;
    if (mode === this.musicMode) return;
    const t = this.ctx.currentTime;
    this.music.gain.cancelScheduledValues(t);
    if (!mode) {
      this.music.gain.setTargetAtTime(0, t, 1 / 3);
      this.musicMode = null;
      this.stopDuelBed();
      return;
    }
    this.musicMode = mode;
    this.music.gain.setTargetAtTime(this.musicLevel * 0.6, t, 0.4 / 3);
    if (mode === "tense") {
      void this.startDuelBed();
      return;
    }
    this.stopDuelBed();
    if (!this.musicTimer) {
      this.musicNext = t + 0.1;
      this.musicTimer = setInterval(() => this.scheduleMusic(), 100);
    }
  }

  private scheduleMusic() {
    if (!this.ctx || !this.music || this.musicMode !== "calm") return;
    const step = 60 / 96 / 2;
    const roots = [55, 65.41, 49, 58.27];
    while (this.musicNext < this.ctx.currentTime + 0.3) {
      const s = this.musicStep++;
      const root = roots[Math.floor(s / 16) % roots.length];
      const at = this.musicNext;
      if (s % 4 === 0) this.tone({ type: "sine", freq: root, dur: step * 3, gain: 0.35 }, this.music, at);
      if (s % 2 === 1) this.tone({ type: "triangle", freq: root * 4 * (s % 8 === 3 ? 1.5 : s % 8 === 7 ? 1.335 : 1), dur: step * 0.9, gain: 0.05 }, this.music, at);
      this.musicNext += step;
    }
  }
}

export const sound = new SoundEngine();
