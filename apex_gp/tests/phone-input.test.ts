import { afterEach, expect, it, vi } from 'vitest';
import { InputController } from '../src/input/input';
import { createCommand } from '../src/sim/commands';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('samples wireless pedals and steering, then clears expired input', () => {
  let deliver: (value: object) => void = () => { throw Error('No listener'); };
  class Stream {
    onmessage?: (e: {data: string}) => void;
    constructor() { deliver = value => this.onmessage?.({data:JSON.stringify(value)}); }
  }
  const node = () => ({ style:{}, append:vi.fn() });
  vi.stubGlobal('window',{addEventListener:vi.fn()});
  vi.stubGlobal('document',{createElement:node,body:node()});
  vi.stubGlobal('navigator',{getGamepads:()=>[]});
  vi.stubGlobal('location',{hostname:'127.0.0.1',hash:'#phone='+'a'.repeat(48)});
  vi.stubGlobal('EventSource',Stream);
  const clock = vi.spyOn(Date,'now').mockReturnValue(1000);
  const input = new InputController(0.5,3.6);
  const command = createCommand();
  for (const [steer,throttle,brake] of [[-0.4,1,0],[0.6,0,1],[0.23,0.45,0.3]]) {
    deliver({steer,throttle,brake,at:1000});
    input.beginFrame(); input.sample(0.002,20,command);
    expect(input.source).toBe('phone');
    expect(command).toMatchObject({steer,throttle,brake});
  }
  for (const steer of [-0.33,0.30,0.33]) {
    deliver({steer,throttle:0.45,brake:0,at:1000,assistedSteering:true});
    input.beginFrame(); input.sample(0.002,4,command);
    expect(command.steer).toBe(steer);
    input.sample(0.002,60,command);
    expect(Math.sign(command.steer)).toBe(Math.sign(steer));
    expect(Math.abs(command.steer)).toBeLessThan(Math.abs(steer)*0.5);
    expect(command.throttle).toBe(0.45);
    input.settings.steering = 'off';
    input.sample(0.002,60,command);
    expect(command.steer).toBe(steer);
    input.settings.steering = 'high';
  }
  deliver({steer:0,throttle:0,brake:0,at:1000,actions:['camera','pause']});
  expect(input.takeActions()).toMatchObject({camera:true,pause:true});
  expect(input.takeActions()).toMatchObject({camera:false,pause:false});
  clock.mockReturnValue(1301);
  deliver({steer:0,throttle:1,brake:0,at:1000,actions:['pause']});
  expect(input.takeActions().pause).toBe(false);
  input.beginFrame(); input.sample(0.002,20,command);
  expect(input.source).toBe('keyboard');
  expect(command).toMatchObject({steer:0,throttle:0,brake:0});
});
