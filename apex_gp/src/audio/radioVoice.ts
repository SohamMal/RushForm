import type { AudioEngine } from './audioEngine';
import type { ClipPlayer, Playing } from './engineerClips';

/**
 * The race engineer's voice: recorded clips played through a radio-band filter when they are available, otherwise the
 * best speech voice the browser offers; a priority queue so urgent calls cut in and stale chatter is dropped, and
 * team-radio effects around the speech.
 *
 * Recorded clips (see engineerClips.ts) go through Web Audio, so they get the full radio treatment.
 * The rest of this note is about the browser-speech fallback:
 *
 * The browser's speech synthesis cannot be routed through Web Audio, so the voice itself is not
 * filtered. The radio character comes from what surrounds it: a key-up squelch before the words, a
 * quiet static bed underneath, and a click and tail when the engineer releases the button.
 */

/** Higher is better. Neural / natural voices sound far less robotic than the default system voices. */
export function scoreVoice(name: string, lang: string, localService: boolean): number {
  const n = name.toLowerCase();
  let score = 0;
  if (/\bnatural\b|neural|\bonline\b/.test(n)) score += 60;
  if (/google uk english male|daniel|oliver|ryan|george|arthur|james|libby|sonia/.test(n)) score += 25;
  if (/google/.test(n)) score += 12;
  if (/siri|premium|enhanced/.test(n)) score += 20;
  if (/espeak|compact|desktop|zira|david|hazel|mark/.test(n)) score -= 25;
  if (/^en[-_]gb/i.test(lang)) score += 18;
  else if (/^en[-_](au|ie|za|nz)/i.test(lang)) score += 10;
  else if (/^en[-_]us/i.test(lang)) score += 8;
  else if (/^en/i.test(lang)) score += 4;
  else score -= 100;
  if (!localService) score += 4; // cloud voices are usually the better ones
  return score;
}

export function pickVoice<V extends { name: string; lang: string; localService: boolean }>(voices: readonly V[]): V | null {
  let best: V | null = null, bestScore = -Infinity;
  for (const v of voices) {
    const sc = scoreVoice(v.name, v.lang, v.localService);
    if (sc > bestScore) { best = v; bestScore = sc; }
  }
  return best && bestScore > -50 ? best : null;
}

export type RadioPriority = 'urgent' | 'normal' | 'chatter';
interface Line { text: string; priority: RadioPriority; at: number }

/** How long a queued line stays worth saying (ms). */
const STALE: Record<RadioPriority, number> = { urgent: 6000, normal: 8000, chatter: 3000 };
const MAX_QUEUE = 4;
/** The same words are not repeated inside this window (ms). */
const REPEAT = 4000;
/** Pause between two lines, and between the key-up squelch and the first word (ms). */
const GAP = 240, LEAD = 150;

/** Team-radio effects on the game's audio output. Silent when there is no audio context. */
export class RadioFx {
  private noise: AudioBuffer | null = null;
  private bed: { src: AudioBufferSourceNode; gain: GainNode; lfo: OscillatorNode } | null = null;
  constructor(private readonly audio: Pick<AudioEngine, 'context' | 'output'>) {}

  private get ctx(): AudioContext | null { return this.audio.context; }

  private noiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noise) return this.noise;
    const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.6), ctx.sampleRate);
    const d = buf.getChannelData(0);
    let seed = 0x9e3779b9;
    for (let i = 0; i < d.length; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; d[i] = seed / 2147483648 - 1; }
    return (this.noise = buf);
  }

  /** A short burst of band-passed noise, like a radio opening or closing. */
  private burst(t: number, dur: number, freq: number, q: number, gain: number): void {
    const ctx = this.ctx, out = this.audio.output;
    if (!ctx || !out) return;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer(ctx);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(bp).connect(g).connect(out);
    src.start(t, Math.random() * 0.9); src.stop(t + dur + 0.02);
  }

  private blip(t: number, freq: number, dur: number, gain: number): void {
    const ctx = this.ctx, out = this.audio.output;
    if (!ctx || !out) return;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.02);
  }

  /** The engineer presses the button. */
  keyUp(): void {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime;
    this.burst(t, 0.07, 1900, 1.1, 0.32);
    this.blip(t + 0.012, 1250, 0.04, 0.16);
  }

  /** Quiet static under the speech, wobbling a little like a real channel. */
  startBed(): void {
    const ctx = this.ctx, out = this.audio.output;
    if (!ctx || !out || this.bed) return;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuffer(ctx); src.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 500;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400;
    const gain = ctx.createGain(); gain.gain.value = 0.0001;
    const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 4.7;
    const depth = ctx.createGain(); depth.gain.value = 0.012;
    lfo.connect(depth).connect(gain.gain);
    src.connect(hp).connect(lp).connect(gain).connect(out);
    const t = ctx.currentTime;
    gain.gain.setTargetAtTime(0.045, t, 0.03);
    src.start(t, Math.random()); lfo.start(t);
    this.bed = { src, gain, lfo };
  }

  /** The engineer releases the button: the static drops with a click and a short tail. */
  stopBed(): void {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime;
    const b = this.bed; this.bed = null;
    if (b) {
      b.gain.gain.cancelScheduledValues(t);
      b.gain.gain.setTargetAtTime(0.0001, t, 0.03);
      b.src.stop(t + 0.2); b.lfo.stop(t + 0.2);
    }
    this.burst(t + 0.02, 0.11, 1500, 0.9, 0.2);
    this.blip(t + 0.02, 780, 0.045, 0.09);
  }
}

export interface VoiceOptions {
  synth?: Pick<SpeechSynthesis, 'speak' | 'cancel' | 'getVoices' | 'addEventListener'> | null;
  makeUtterance?: (text: string) => SpeechSynthesisUtterance;
  fx?: Pick<RadioFx, 'keyUp' | 'startBed' | 'stopBed'> | null;
  /** The recorded voice; lines it cannot say fall back to speech synthesis. */
  clips?: ClipPlayer | null;
  now?: () => number;
}

export class EngineerVoice {
  private readonly synth: VoiceOptions['synth'];
  private readonly makeUtterance: (text: string) => SpeechSynthesisUtterance;
  private readonly fx: VoiceOptions['fx'];
  private readonly now: () => number;
  private readonly clips: ClipPlayer | null;
  private playing: Playing | null = null;
  private queue: Line[] = [];
  private current: Line | null = null;
  private voice: SpeechSynthesisVoice | null = null;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private readonly recent = new Map<string, number>();
  /** The words on the air now, for the caption. */
  onLine: ((text: string) => void) | null = null;

  constructor(private readonly audio: Pick<AudioEngine, 'settings' | 'context' | 'output'> & { platformMuted?: boolean }, opts: VoiceOptions = {}) {
    this.synth = 'synth' in opts ? opts.synth : typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
    this.makeUtterance = opts.makeUtterance ?? ((t) => new SpeechSynthesisUtterance(t));
    this.fx = 'fx' in opts ? opts.fx : new RadioFx(audio);
    this.now = opts.now ?? (() => performance.now());
    this.clips = opts.clips ?? null;
    this.synth?.addEventListener?.('voiceschanged', () => { this.voice = null; });
  }

  get voiceName(): string { return (this.voice ?? this.choose())?.name ?? 'none'; }
  get speaking(): boolean { return this.current !== null; }
  get pending(): number { return this.queue.length; }

  private choose(): SpeechSynthesisVoice | null {
    if (!this.synth) return null;
    return (this.voice = pickVoice(this.synth.getVoices()));
  }

  /** Put a line on the radio. Returns false when it was dropped (muted, repeated, or no speech). */
  say(text: string, priority: RadioPriority = 'normal'): boolean {
    if ((!this.synth && !this.clips) || this.audio.settings.muted || this.audio.platformMuted) return false;
    const t = this.now();
    const last = this.recent.get(text);
    if (last !== undefined && t - last < REPEAT) return false;
    this.recent.set(text, t);
    if (this.recent.size > 40) for (const [k, v] of this.recent) if (t - v > REPEAT) this.recent.delete(k);
    if (priority === 'urgent') {
      // An urgent call cuts the current line off and goes ahead of everything that is waiting.
      this.queue = this.queue.filter((l) => l.priority === 'urgent');
      this.queue.push({ text, priority, at: t });
      if (this.current) this.interrupt(); else this.next();
      return true;
    }
    if (this.queue.length >= MAX_QUEUE) {
      const i = this.queue.findIndex((l) => l.priority === 'chatter');
      if (i >= 0) this.queue.splice(i, 1);
      else if (priority === 'chatter') return false;
      else this.queue.shift();
    }
    this.queue.push({ text, priority, at: t });
    if (!this.current) this.next();
    return true;
  }

  /** Stop talking and forget what was waiting (pause, mute, race over). */
  cancel(): void {
    this.queue = [];
    if (this.current) this.interrupt(false);
  }

  /** Call every frame: follows the mute key. */
  update(): void {
    if ((this.audio.settings.muted || this.audio.platformMuted) && (this.current || this.queue.length)) this.cancel();
  }

  private interrupt(continueQueue = true): void {
    const line = this.current;
    this.current = null;
    this.clearTimers();
    this.synth?.cancel();
    this.playing?.stop(); this.playing = null;
    this.clips?.stopAll();
    if (line) this.fx?.stopBed();
    if (continueQueue) this.next();
  }

  private clearTimers(): void { for (const t of this.timers) clearTimeout(t); this.timers = []; }

  private next(): void {
    if (this.current || (!this.synth && !this.clips)) return;
    const t = this.now();
    let line: Line | undefined;
    while ((line = this.queue.shift())) if (t - line.at <= STALE[line.priority]) break; else line = undefined;
    if (!line) return;
    this.current = line;
    this.onLine?.(line.text.replace(/[{}]/g, ''));
    this.fx?.keyUp(); this.fx?.startBed();
    const steps = this.clips?.ready ? this.clips.plan(line.text) : null;
    if (steps && this.clips) {
      const clips = this.clips;
      this.timers.push(setTimeout(() => {
        if (this.current !== line) return;
        void clips.play(steps).then((handle) => {
          if (this.current !== line) { handle?.stop(); return; }
          if (!handle) { this.speakSynth(line!); return; } // the browser could not decode a clip
          this.playing = handle;
          this.timers.push(setTimeout(() => this.finish(line!), handle.duration * 1000 + 150));
        });
      }, LEAD));
      // Decoding or playback that never completes must not stall the radio.
      this.timers.push(setTimeout(() => this.finish(line!), LEAD + 15000));
      return;
    }
    if (!this.synth) { this.finish(line); return; }
    this.timers.push(setTimeout(() => { if (this.current === line) this.speakSynth(line); }, LEAD));
    // Some browsers never report the end of an utterance.
    this.timers.push(setTimeout(() => this.finish(line!), LEAD + 2500 + line.text.split(/\s+/).length * 480));
  }

  /** Say the line with the browser's speech synthesis. */
  private speakSynth(line: Line): void {
    if (!this.synth) { this.finish(line); return; }
    const voice = this.voice ?? this.choose();
    const u = this.makeUtterance(spoken(line.text));
    if (voice) { u.voice = voice; u.lang = voice.lang; }
    u.rate = 1.08; u.pitch = 0.9; u.volume = 1;
    u.onend = u.onerror = () => this.finish(line);
    this.synth.speak(u);
  }

  private finish(line: Line): void {
    if (this.current !== line) return;
    this.current = null;
    this.playing = null;
    this.clearTimers();
    this.fx?.stopBed();
    this.timers.push(setTimeout(() => this.next(), GAP));
  }
}

/** Make written text sound right when spoken. */
export function spoken(text: string): string {
  return text
    .replace(/[{}]/g, '')
    .replace(/Δ\s*\+?(-?[\d.]+)s?/g, 'delta $1 seconds')
    .replace(/\+(\d+)\s?s\b/g, 'plus $1 seconds')
    .replace(/(\d+)\s?km\/h/gi, '$1 kilometres per hour')
    .replace(/\bVSC\b/g, 'virtual safety car')
    .replace(/\s*·\s*/g, '. ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
