import { describe, expect, it } from 'vitest';
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
import { compose, clipKey, ClipLibrary, ClipPlayer } from '../src/audio/engineerClips';
import { lines, strategyLines, resetLines, plain } from '../src/ui/engineerLines';
import { inventory, sampleLines } from '../src/ui/engineerInventory';
import { EngineerVoice } from '../src/audio/radioVoice';

const has = (...keys: string[]) => (k: string) => keys.includes(k);

describe('composing a line from clips', () => {
  it('looks clips up by their words, ignoring case and punctuation', () => {
    expect(clipKey('Box, box!  Now.')).toBe('box box now');
    expect(clipKey("Don't stop")).toBe("don't stop");
  });

  it('plays fixed pieces and the words that fill the gaps, with pauses that follow the punctuation', () => {
    const steps = compose('Copy. Box on lap {five}, for {hards}.', has('copy', 'box on lap', 'five', 'for', 'hards'))!;
    expect(steps.map((s) => s.key)).toEqual(['copy', 'box on lap', 'five', 'for', 'hards']);
    expect(steps.map((s) => s.slot)).toEqual([false, false, true, false, true]);
    const gap = (i: number) => steps[i].gap;
    expect(gap(0)).toBeGreaterThan(gap(2));  // a sentence end waits longer than a join
    expect(gap(1)).toBeLessThan(gap(0));     // "box on lap" runs into the number
    expect(gap(2)).toBeGreaterThan(0);       // the comma after the number
    expect(steps.at(-1)!.gap).toBe(0);
  });

  it('says a number made of several words one word at a time', () => {
    const steps = compose('Gap ahead {two point three}.', has('gap ahead', 'two', 'point', 'three'))!;
    expect(steps.map((s) => s.key)).toEqual(['gap ahead', 'two', 'point', 'three']);
  });

  it('a surname or penalty reason that is recorded whole is played whole', () => {
    expect(compose('{Causing a collision}. Drive-through penalty.', has('causing a collision', 'drive through penalty'))!.map((s) => s.key))
      .toEqual(['causing a collision', 'drive through penalty']);
  });

  it('returns null when any piece has no recording, so the line falls back to speech synthesis', () => {
    expect(compose('Box on lap {five}.', has('box on lap'))).toBeNull();
    expect(compose('Something new.', has('copy'))).toBeNull();
  });

  it('an empty line has nothing to play', () => { expect(compose('', has())).toEqual([]); });
});

describe('the engineer\'s recordings', () => {
  const clips = inventory();
  const keys = new Set(clips.map((c) => c.key));

  it('the inventory covers every line the catalogue can say', () => {
    resetLines();
    for (const line of sampleLines()) {
      expect(compose(line, (k) => keys.has(k)), plain(line)).not.toBeNull();
    }
    expect(clips.length).toBeGreaterThan(100);
    expect(clips.length).toBeLessThan(500);
  });

  it('any lap number, gap and tyre combination can be said from the same clips', () => {
    resetLines();
    for (let lap = 1; lap <= 20; lap++) for (const c of ['soft', 'medium', 'hard', 'intermediate', 'wet'] as const) {
      expect(compose(lines.boxConfirm(lap, c), (k) => keys.has(k))).not.toBeNull();
      expect(compose(strategyLines.tyresHalf(lap, c), (k) => keys.has(k))).not.toBeNull();
    }
    for (let i = 0; i < 40; i++) expect(compose(strategyLines.gaps(i / 10, (39 - i) / 10), (k) => keys.has(k))).not.toBeNull();
  });

  it('every penalty reason the simulation gives has a recording', async () => {
    const { readFileSync: read } = await import('node:fs');
    const src = read('src/sim/race/raceControl.ts', 'utf8') + read('src/sim/race/stewards.ts', 'utf8');
    const reasons = [...src.matchAll(/(?:penalty\(r,c,|issue\(c, |investigate\(\w+, )'([A-Z][A-Za-z ]+)'/g)].map((m) => m[1]);
    expect(reasons.length).toBeGreaterThan(3);
    for (const r of reasons) expect(keys.has(clipKey(r)), r).toBe(true);
  });

  it('writes the inventory for the recording script when asked', () => {
    if (!process.env.VOICE_EXPORT) return;
    writeFileSync('tools/voice/inventory.json', JSON.stringify(clips, null, 1));
  });

  it('the shipped recordings match the inventory (when they have been made)', () => {
    if (!existsSync('public/voice/engineer.json')) return;
    const m = JSON.parse(readFileSync('public/voice/engineer.json', 'utf8')) as { clips: Record<string, [number, number]> };
    const missing = [...keys].filter((k) => !(k in m.clips));
    expect(missing, 'clips missing from public/voice: re-run tools/voice/generate.py').toEqual([]);
  });
});

describe('the engineer speaks from recordings and falls back to speech', () => {
  const audioStub = { settings: { muted: false }, context: null, output: null } as never;

  it('uses the clips when the line can be built from them and speech otherwise', async () => {
    const lib = new ClipLibrary();
    lib.set({ voice: 'test', clips: { 'lights out and away we go': [0, 1] } }, new ArrayBuffer(8));
    const played: string[][] = [];
    const player = { ready: true, plan: (l: string) => (l.startsWith('Lights') ? [{ key: 'x', gap: 0, slot: false }] : null),
      play: async (steps: { key: string }[]) => { played.push(steps.map((s) => s.key)); return { duration: 0.01, stop: () => undefined }; }, stopAll: () => undefined } as unknown as ClipPlayer;
    const spoken: string[] = [];
    const synth = { speak: (u: { text: string; onend?: () => void }) => { spoken.push(u.text); u.onend?.(); }, cancel: () => undefined, getVoices: () => [], addEventListener: () => undefined };
    let t = 0;
    const v = new EngineerVoice(audioStub, { synth: synth as never, makeUtterance: (text) => ({ text }) as never, fx: null, clips: player, now: () => t });
    v.say('Lights out and away we go.');
    await new Promise((r) => setTimeout(r, 400));
    expect(played).toEqual([['x']]);
    t += 10_000;
    v.say('Something with no recording {five}.');
    await new Promise((r) => setTimeout(r, 600));
    expect(spoken).toEqual(['Something with no recording five.']);
  });
});
