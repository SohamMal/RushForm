import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EngineerVoice, pickVoice, scoreVoice, spoken } from '../src/audio/radioVoice';
import { lines, plain, resetLines } from '../src/ui/engineerLines';

const v = (name: string, lang = 'en-GB', localService = true) => ({ name, lang, localService });

describe('voice choice', () => {
  it('prefers neural voices over the default system voices', () => {
    const picked = pickVoice([v('Microsoft Zira Desktop', 'en-US'), v('Microsoft Ryan Online (Natural) - English (United Kingdom)', 'en-GB', false), v('eSpeak English', 'en')]);
    expect(picked?.name).toMatch(/Ryan/);
  });

  it('prefers British English over American when quality is equal', () => {
    expect(scoreVoice('Alpha', 'en-GB', true)).toBeGreaterThan(scoreVoice('Alpha', 'en-US', true));
  });

  it('never picks a non-English voice, and returns null when there is nothing usable', () => {
    expect(pickVoice([v('Hélène', 'fr-FR'), v('Katja', 'de-DE')])).toBeNull();
    expect(pickVoice([])).toBeNull();
  });
});

describe('spoken text', () => {
  it('turns symbols into words', () => {
    expect(spoken('Penalty · +5s')).toBe('Penalty. plus 5 seconds');
    expect(spoken('VSC deployed')).toBe('virtual safety car deployed');
    expect(spoken('Limit 80 km/h')).toBe('Limit 80 kilometres per hour');
  });
});

/** A fake speech synthesiser that finishes an utterance when told to. */
function fakeSynth() {
  const spoken: string[] = [];
  let ends: Array<() => void> = [];
  return {
    spoken,
    finishAll: () => { const e = ends; ends = []; e.forEach((f) => f()); },
    synth: {
      speak: (u: SpeechSynthesisUtterance) => { spoken.push(u.text); ends.push(() => u.onend?.(new Event('end') as SpeechSynthesisEvent)); },
      cancel: vi.fn(() => { ends = []; }),
      getVoices: () => [] as SpeechSynthesisVoice[],
      addEventListener: vi.fn(),
    },
  };
}

describe('engineer voice queue', () => {
  let clock = 0;
  const audio = { settings: { volume: 0.7, muted: false }, context: null, output: null };
  const make = () => {
    const s = fakeSynth();
    const fx = { keyUp: vi.fn(), startBed: vi.fn(), stopBed: vi.fn() };
    const voice = new EngineerVoice(audio, {
      synth: s.synth, fx, now: () => clock,
      makeUtterance: (t) => ({ text: t } as SpeechSynthesisUtterance),
    });
    return { s, fx, voice };
  };
  beforeEach(() => { vi.useFakeTimers(); clock = 0; audio.settings.muted = false; });
  afterEach(() => vi.useRealTimers());
  const tick = (ms: number) => { clock += ms; vi.advanceTimersByTime(ms); };

  it('keys the radio, speaks, then drops the carrier', () => {
    const { s, fx, voice } = make();
    voice.say('Radio check.');
    expect(fx.keyUp).toHaveBeenCalledTimes(1);
    expect(fx.startBed).toHaveBeenCalledTimes(1);
    expect(s.spoken).toEqual([]); // a short lead-in before the words
    tick(200);
    expect(s.spoken).toEqual(['Radio check.']);
    s.finishAll();
    expect(fx.stopBed).toHaveBeenCalledTimes(1);
    expect(voice.speaking).toBe(false);
  });

  it('plays queued lines in order, with a gap between them', () => {
    const { s, voice } = make();
    voice.say('One.'); voice.say('Two.');
    tick(200); s.finishAll();
    tick(100);
    expect(s.spoken).toEqual(['One.']);
    tick(500);
    expect(s.spoken).toEqual(['One.', 'Two.']);
  });

  it('an urgent call cuts in and drops the waiting chatter', () => {
    const { s, voice } = make();
    voice.say('Long routine call.'); voice.say('Waiting normal.'); voice.say('Waiting chatter.', 'chatter');
    tick(200);
    voice.say('Safety car, safety car.', 'urgent');
    expect(s.synth.cancel).toHaveBeenCalled();
    tick(200);
    expect(s.spoken).toEqual(['Long routine call.', 'Safety car, safety car.']);
    s.finishAll(); tick(600);
    expect(s.spoken).not.toContain('Waiting normal.');
    expect(s.spoken).not.toContain('Waiting chatter.');
  });

  it('does not repeat the same words inside a few seconds', () => {
    const { voice } = make();
    expect(voice.say('Yellow flag.')).toBe(true);
    expect(voice.say('Yellow flag.')).toBe(false);
    tick(5000);
    expect(voice.say('Yellow flag.')).toBe(true);
  });

  it('drops lines that went stale while waiting', () => {
    const { s, voice } = make();
    voice.say('First.'); voice.say('Old chatter.', 'chatter');
    tick(200);
    tick(4000); // the chatter is now older than it is worth
    s.finishAll(); tick(600);
    expect(s.spoken).toEqual(['First.']);
  });

  it('keeps the queue short', () => {
    const { voice } = make();
    for (let i = 0; i < 12; i++) voice.say('Line ' + i + '.');
    expect(voice.pending).toBeLessThanOrEqual(4);
  });

  it('says nothing while muted, and goes quiet when muted mid-line', () => {
    const { s, fx, voice } = make();
    audio.settings.muted = true;
    expect(voice.say('Hello.')).toBe(false);
    audio.settings.muted = false;
    voice.say('Hello.'); tick(200);
    audio.settings.muted = true;
    voice.update();
    expect(s.synth.cancel).toHaveBeenCalled();
    expect(fx.stopBed).toHaveBeenCalled();
    expect(voice.speaking).toBe(false);
  });

  it('recovers when the browser never reports the end of an utterance', () => {
    const { s, fx, voice } = make();
    voice.say('Stuck.'); voice.say('Next.');
    tick(200);
    expect(s.spoken).toEqual(['Stuck.']);
    for (let i = 0; i < 16; i++) tick(500);
    expect(fx.stopBed).toHaveBeenCalled();
    expect(s.spoken).toContain('Next.');
  });

  it('is silent and harmless without speech support', () => {
    const voice = new EngineerVoice(audio, { synth: null, fx: null });
    expect(voice.say('Anyone there?')).toBe(false);
    expect(() => { voice.update(); voice.cancel(); }).not.toThrow();
  });
});

describe('engineer lines', () => {
  beforeEach(() => resetLines());

  it('rotates phrasings so a repeated call is not worded the same twice in a row', () => {
    expect(lines.flag('yellow')).not.toBe(lines.flag('yellow'));
    expect(lines.flag('safety')).not.toBe(lines.flag('safety'));
  });

  it('is written to be heard: no symbols, digits only where a number is a number', () => {
    const all = [
      lines.start('soft', 8, 'hard'), lines.flag('vsc'), lines.flag('restart'), lines.flag('yellow', 1),
      lines.penalty('time', 5, 'Leaving the track'), lines.penalty('drivethrough', 0, 'Causing a collision'), lines.penalty('stopgo', 0, 'Unsafe release'),
      lines.trackLimits(2), lines.trackLimits(0), lines.boxConfirm(4, 'hard'), lines.release('hard'), lines.pitEntry('tyres'), lines.forecast('wet'),
    ];
    for (const l of all) {
      expect(l, l).not.toMatch(/[·+Δ%→]/);
      expect(l.length, l).toBeLessThan(120);
    }
  });

  it('says the sector for a local yellow and the right tyre names', () => {
    expect(plain(lines.flag('yellow', 2))).toMatch(/sector three/i);
    expect(plain(lines.start('soft', 6, 'hard'))).toMatch(/softs.*lap six.*hards/);
    expect(plain(lines.release('intermediate'))).toMatch(/^intermediates fitted/i);
    // The parts that change are marked for the recorded voice.
    expect(lines.start('soft', 6, 'hard')).toBe('Radio check. Starting on {softs}. Plan is to box on lap {six} for {hards}.');
  });

  it('tells the player what a drive-through and a stop-go mean', () => {
    expect(lines.penalty('drivethrough', 0, 'Speeding')).toMatch(/do not stop/);
    expect(lines.penalty('stopgo', 0, 'Speeding')).toMatch(/ten seconds/);
  });
});
