import { describe, expect, it } from 'vitest';
import { AutoQualityProbe, decidePreset, isIntegratedGpu } from '../src/ui/autoQuality';

describe('automatic first-launch preset', () => {
  it('keeps Medium when it holds 60 FPS', () => {
    expect(decidePreset('medium', new Array(150).fill(16.7))).toBe('medium');
  });
  it('drops to Low when Medium runs below ~55 FPS', () => {
    expect(decidePreset('medium', new Array(150).fill(25))).toBe('low');
  });
  it('ignores a few hitches', () => {
    const t = new Array(150).fill(16.7);
    for (let i = 0; i < 5; i++) t[i] = 80;
    expect(decidePreset('medium', t)).toBe('medium');
  });
  it('drops to Low when many frames are late, though the median is on time', () => {
    const t = new Array(150).fill(16.7);
    for (let i = 0; i < 27; i++) t[i] = 33.3;
    expect(decidePreset('medium', t)).toBe('low');
  });
  it('tells built-in graphics from separate cards', () => {
    for (const s of ['ANGLE (AMD, AMD Radeon(TM) 860M Graphics (0x00001114) Direct3D11)', 'ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)',
      'AMD Radeon(TM) Graphics', 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11)', 'Google SwiftShader']) expect(isIntegratedGpu(s), s).toBe(true);
    for (const s of ['ANGLE (NVIDIA, NVIDIA GeForce RTX 5050 Laptop GPU Direct3D11)', 'AMD Radeon RX 7600M XT', 'AMD Radeon RX 6700 XT',
      'Intel(R) Arc(TM) A770 Graphics', 'Apple M2', '']) expect(isIntegratedGpu(s), s).toBe(false);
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
