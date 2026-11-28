import { isBull, isInnerBull, isMiss, type Segment } from "@core/board";
import type { Cue } from "@core/match";
import { getPrefs } from "./prefs";

/**
 * The caller. Plays the commentary clips in `public/sounds/commentary/`
 * (see the README there) and falls back to short synthesised tones for
 * anything without a clip, or while clips are still loading.
 */

const BASE = "/sounds/commentary";
// Calls already excited in their normal take. They get a flat take for a dart
// the game didn't count; every other call gets an excited take for the
// winning dart instead.
const ENTHUSIASTIC = new Set(["t17", "t18", "t19", "t20", "d16", "d20", "b50"]);
const TOTAL_PAUSE = 0.7;
const TARGET_PAUSE = 0.5;
const WIN_PAUSE = 0.3;

/** The clip name for a dart, e.g. "t20", "b50", "miss". */
export function callKey(seg: Segment): string | null {
  if (isMiss(seg)) return "miss";
  if (isBull(seg)) return isInnerBull(seg) ? "b50" : "b25";
  if (seg.number === null || seg.number < 1 || seg.number > 20) return null;
  const prefix = seg.bed === "Double" ? "d" : seg.bed === "Triple" ? "t" : "s";
  return `${prefix}${seg.number}`;
}

const isSingleCall = (key: string) => /^s\d+$/.test(key);

type Tone = "hit" | "miss" | "bust" | "win" | "turn" | "advance";

class Caller {
  private context: AudioContext | null = null;
  private manifest: Record<string, number> = {};
  private clips = new Map<string, AudioBuffer | "loading" | "missing">();
  private speechEndsAt = 0;

  /** Browsers only allow sound after a tap; the first one anywhere unlocks it. */
  unlock() {
    if (this.context) {
      void this.context.resume();
      return;
    }
    this.context = new AudioContext();
    void this.context.resume();
    void this.preload();
  }

  private async preload() {
    try {
      this.manifest = (await (await fetch(`${BASE}/manifest.json`)).json()) as Record<string, number>;
    } catch {
      return;
    }
    for (const key of Object.keys(this.manifest)) {
      for (let i = 1; i <= this.manifest[key]; i++) void this.load(`${key}-${i}`);
    }
  }

  private async load(name: string) {
    if (this.clips.has(name) || !this.context) return;
    this.clips.set(name, "loading");
    try {
      const res = await fetch(`${BASE}/${name}.mp3`);
      if (!res.ok) throw new Error();
      this.clips.set(name, await this.context.decodeAudioData(await res.arrayBuffer()));
    } catch {
      this.clips.set(name, "missing");
    }
  }

  /**
   * Queues a clip after whatever is being said; false if it can't be played
   * yet. A random take unless `take` picks one.
   */
  private say(key: string, pause = 0, take?: number): boolean {
    const prefs = getPrefs();
    if (!prefs.sound || !this.context) return false;
    const variants = this.manifest[key];
    if (!variants) return false;
    const buffer = this.clips.get(`${key}-${take ?? 1 + Math.floor(Math.random() * variants)}`) ?? this.clips.get(`${key}-1`);
    if (!(buffer instanceof AudioBuffer)) return false;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.context.destination);
    const start = Math.max(this.context.currentTime, this.speechEndsAt) + pause;
    source.start(start);
    this.speechEndsAt = start + buffer.duration;
    return true;
  }

  play(cues: Cue[]) {
    if (!getPrefs().sound || !this.context) return;
    for (const cue of cues) {
      switch (cue.kind) {
        case "dart": {
          // With each throw's call turned off, a dart is just a tone; totals, busts and wins are still said.
          if (!getPrefs().commentary) {
            this.tone(cue.counted ? "hit" : "miss");
            break;
          }
          const key = callKey(cue.seg);
          // A single is only ever the bare number ("Twenty."), winning dart or not.
          if (key && isSingleCall(key)) {
            if (!this.say(key, 0, 1)) this.tone(cue.counted ? "hit" : "miss");
            break;
          }
          const take = key && (cue.winning ? (ENTHUSIASTIC.has(key) ? key : `${key}-win`) : !cue.counted && ENTHUSIASTIC.has(key) ? `${key}-flat` : key);
          if (!take || !(this.say(take) || (take !== key && key && this.say(key)))) this.tone(cue.counted ? "hit" : "miss");
          break;
        }
        case "total":
          this.say(`visit${Math.round(cue.total)}`, TOTAL_PAUSE);
          break;
        case "bust":
          if (!this.say("bust", WIN_PAUSE)) this.tone("bust");
          break;
        case "win":
          if (!this.say("win", WIN_PAUSE)) this.tone("win");
          break;
        case "target": {
          // The first take of a single is the bare number: "Target: eight."
          const number = cue.number === 25 ? "b25" : `s${cue.number}`;
          if (this.say("target")) this.say(number, TARGET_PAUSE, 1);
          break;
        }
        case "turn":
        case "advance":
          this.tone(cue.kind);
          break;
      }
    }
  }

  private tone(kind: Tone) {
    const ctx = this.context;
    if (!ctx) return;
    const note = (freq: number, at: number, length: number, type: OscillatorType = "triangle", to?: number, volume = 0.14) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime + at;
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (to) osc.frequency.exponentialRampToValueAtTime(to, t + length);
      gain.gain.setValueAtTime(volume, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + length + 0.02);
    };
    switch (kind) {
      case "hit":
        return note(880, 0, 0.09, "triangle", 1320);
      case "miss":
        return note(220, 0, 0.12, "sine", 140, 0.1);
      case "bust":
        return note(260, 0, 0.35, "sawtooth", 70, 0.12);
      case "advance":
        note(660, 0, 0.08);
        return note(990, 0.07, 0.1);
      case "turn":
        note(523, 0, 0.1, "sine");
        return note(784, 0.09, 0.14, "sine");
      case "win":
        return [523, 659, 784, 1047].forEach((f, i) => note(f, i * 0.11, 0.3));
    }
  }
}

export const caller = new Caller();
