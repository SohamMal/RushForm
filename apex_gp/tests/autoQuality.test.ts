import { describe, expect, it } from 'vitest';
import { AutoQualityProbe, decidePreset } from '../src/ui/autoQuality';

describe('automatic first-launch preset', () => {
  it('keeps Medium when it holds 60 FPS', () => {
    expect(decidePreset('medium', new Array(150).fill(16.7))).toBe('medium');
  });
  it('drops to Low when Medium runs below ~55 FPS', () => {
    expect(decidePreset('medium', new Array(150).fill(25))).toBe('low');
  });
  it('judges by the median, not a few hitches', () => {
    const t = new Array(150).fill(16.7);
    for (let i = 0; i < 30; i++) t[i] = 80;
    expect(decidePreset('medium', t)).toBe('medium');
  });
  it('needs enough samples before deciding', () => {
    expect(decidePreset('medium', [40, 40, 40])).toBe('medium');
  });
  it('skips warm-up and hidden frames, decides once', () => {
    const got: string[] = [];
    const p = new AutoQualityProbe('medium', (x) => got.push(x));
    for (let i = 0; i < 1000; i++) p.frame(30, false); // hidden tab: ignored
    expect(got).toEqual([]);
    for (let i = 0; i < 1000; i++) p.frame(30, true);
    expect(got).toEqual(['low']);
  });
});
