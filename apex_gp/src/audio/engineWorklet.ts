import { EngineSynth } from './engineSynth';

/**
 * Source of the AudioWorklet module that runs EngineSynth on the audio thread. Built as a string
 * (loaded through a Blob URL) so the worklet needs no separate build entry; EngineSynth is
 * self-contained for exactly this reason.
 */
export function engineWorkletSource(): string {
  return `const EngineSynth = (${EngineSynth.toString()});
class ApexEngineProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 0, minValue: 0, maxValue: 30000, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'cut', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'gain', defaultValue: 0, minValue: 0, maxValue: 4, automationRate: 'k-rate' },
    ];
  }
  constructor() { super(); this.synth = new EngineSynth(sampleRate); }
  process(inputs, outputs, p) {
    const ch = outputs[0];
    if (!ch || !ch[0]) return true;
    this.synth.render(ch[0], p.rpm[0], p.load[0], p.cut[0], p.gain[0]);
    for (let c = 1; c < ch.length; c++) ch[c].set(ch[0]);
    return true;
  }
}
registerProcessor('apex-engine', ApexEngineProcessor);
`;
}
