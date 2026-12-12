import type { AudioEngine } from './audioEngine';

/**
 * The engineer's recorded voice. The lines are recorded offline (tools/voice) as short clips: every fixed sentence
 * piece, and every word that can fill a gap (numbers, tyre names, driver surnames, penalty reasons). A line is
 * written with its changing parts in braces, `Box on lap {five} for {hards}`, so it can be said by playing the
 * clips one after another with natural pauses, and any gap (a different lap, tyre or driver) needs no new recording.
 * A line that cannot be built from clips returns null and the caller falls back to the browser's speech synthesis.
 */

/** Text as used for looking a clip up: lower case, letters and digits only, single spaces. */
export const clipKey = (text: string): string => text.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

export interface Step {
  key: string;
  /** Silence (ms) after the clip. */
  gap: number;
  /** A word filling a gap in the sentence, rather than a recorded sentence piece. */
  slot: boolean;
}

/** Pause after a clause by its closing punctuation, in ms. Clips cut mid-sentence join closely. */
const GAP_SENTENCE = 230, GAP_COMMA = 120, GAP_JOIN = 30, GAP_WORD = 55;
const pause = (punct: string): number => /[.!?]/.test(punct) ? GAP_SENTENCE : /[,;:]/.test(punct) ? GAP_COMMA : GAP_JOIN;

/**
 * The clips that say `line`, or null if any piece has no recording. `has` tells which clips exist.
 * An empty line (nothing to say) is an empty list.
 */
export function compose(line: string, has: (key: string) => boolean): Step[] | null {
  const steps: Step[] = [];
  for (const part of line.split(/(\{[^}]*\})/)) {
    if (!part) continue;
    if (part.startsWith('{')) {
      const text = clipKey(part.slice(1, -1));
      if (!text) continue;
      if (has(text)) { steps.push({ key: text, gap: GAP_JOIN, slot: true }); continue; }
      // A number such as "two point three" is several words, each recorded once.
      for (const w of text.split(' ')) {
        if (!has(w)) return null;
        steps.push({ key: w, gap: GAP_WORD, slot: true });
      }
      steps[steps.length - 1].gap = GAP_JOIN;
      continue;
    }
    // Fixed text: one clip per clause, closing punctuation decides the pause after it.
    const re = /([^.,!?;:·]*)([.,!?;:·]*)\s*/g;
    for (let m = re.exec(part); m && m[0] !== ''; m = re.exec(part)) {
      const text = clipKey(m[1]);
      if (!text) { if (m[2] && steps.length) steps[steps.length - 1].gap = pause(m[2]); continue; }
      if (!has(text)) return null;
      steps.push({ key: text, gap: pause(m[2]), slot: false });
    }
  }
  if (steps.length) steps[steps.length - 1].gap = 0;
  return steps;
}

export interface ClipManifest {
  voice: string;
  /** key -> [byte offset, byte length] inside the clip file. */
  clips: Record<string, [number, number]>;
}

/** The recorded clips: one small file of packed Ogg Opus clips, decoded on first use. */
export class ClipLibrary {
  private manifest: ClipManifest | null = null;
  private data: ArrayBuffer | null = null;
  private readonly cache = new Map<string, Promise<AudioBuffer | null>>();

  get ready(): boolean { return this.manifest !== null && this.data !== null; }
  get voice(): string { return this.manifest?.voice ?? ''; }
  get size(): number { return this.manifest ? Object.keys(this.manifest.clips).length : 0; }
  readonly has = (key: string): boolean => !!this.manifest && key in this.manifest.clips;

  /** Fetch the clip file and its index. Resolves false (never throws) when they are not there. */
  async load(base = './voice/', fetchFn: typeof fetch = fetch): Promise<boolean> {
    try {
      const [m, d] = await Promise.all([fetchFn(base + 'engineer.json'), fetchFn(base + 'engineer.bin')]);
      if (!m.ok || !d.ok) return false;
      this.manifest = await m.json() as ClipManifest;
      this.data = await d.arrayBuffer();
      return true;
    } catch { return false; }
  }

  /** Make the library from data already in memory (tests). */
  set(manifest: ClipManifest, data: ArrayBuffer): void { this.manifest = manifest; this.data = data; }

  /** Decode a clip (once). null when it is missing or the browser cannot decode it. */
  buffer(ctx: BaseAudioContext, key: string): Promise<AudioBuffer | null> {
    let p = this.cache.get(key);
    if (!p) {
      const e = this.manifest?.clips[key];
      if (!e || !this.data) return Promise.resolve(null);
      const bytes = this.data.slice(e[0], e[0] + e[1]);
      p = ctx.decodeAudioData(bytes).catch(() => null);
      this.cache.set(key, p);
    }
    return p;
  }

  /** Decode everything in the background so the first call does not wait. */
  async preload(ctx: BaseAudioContext): Promise<void> {
    if (!this.manifest) return;
    for (const key of Object.keys(this.manifest.clips)) { await this.buffer(ctx, key); await new Promise((r) => setTimeout(r, 0)); }
  }
}

export interface Playing { duration: number; stop(): void }

/** Plays clips back to back through a radio-band filter chain on the game's audio output. */
export class ClipPlayer {
  private chain: { input: AudioNode } | null = null;
  private live: AudioBufferSourceNode[] = [];
  constructor(private readonly audio: Pick<AudioEngine, 'context' | 'output'>, readonly library: ClipLibrary) {}

  get ready(): boolean { return this.library.ready && !!this.audio.context; }

  /** The clips for a line, or null if it cannot be said from recordings. */
  plan(line: string): Step[] | null { return this.library.ready ? compose(line, this.library.has) : null; }

  /** Narrow-band radio sound: the voice is band-limited, lightly driven and squashed, like a real team radio. */
  private radioChain(ctx: AudioContext, out: AudioNode): AudioNode {
    if (this.chain) return this.chain.input;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 330; hp.Q.value = 0.7;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3300; lp.Q.value = 0.8;
    const presence = ctx.createBiquadFilter(); presence.type = 'peaking'; presence.frequency.value = 1700; presence.gain.value = 3.5; presence.Q.value = 0.9;
    const drive = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) { const x = (i / (curve.length - 1)) * 2 - 1; curve[i] = Math.tanh(1.8 * x) / Math.tanh(1.8); }
    drive.curve = curve;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -26; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.12;
    const gain = ctx.createGain(); gain.gain.value = 0.95;
    hp.connect(lp).connect(presence).connect(drive).connect(comp).connect(gain).connect(out);
    this.chain = { input: hp };
    return hp;
  }

  /** Start the clips now. Resolves with a handle once they are decoded; null if the audio is not available. */
  async play(steps: readonly Step[]): Promise<Playing | null> {
    const ctx = this.audio.context, out = this.audio.output;
    if (!ctx || !out) return null;
    const buffers = await Promise.all(steps.map((s) => this.library.buffer(ctx, s.key)));
    if (buffers.some((b) => !b)) return null;
    const input = this.radioChain(ctx, out);
    let t = ctx.currentTime + 0.03;
    const sources: AudioBufferSourceNode[] = [];
    steps.forEach((s, i) => {
      const b = buffers[i] as AudioBuffer;
      const src = ctx.createBufferSource(); src.buffer = b; src.connect(input); src.start(t);
      sources.push(src);
      t += b.duration + s.gap / 1000;
    });
    this.live.push(...sources);
    const started = ctx.currentTime;
    return {
      duration: t - started,
      stop: () => { for (const s of sources) { try { s.stop(); } catch { /* already finished */ } } this.live = this.live.filter((x) => !sources.includes(x)); },
    };
  }

  stopAll(): void { for (const s of this.live) { try { s.stop(); } catch { /* already finished */ } } this.live = []; }
}
