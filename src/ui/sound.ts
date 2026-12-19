/** Optional interface sounds, synthesised so nothing has to be downloaded. Off by default. */
import { useApp } from '@/store/app';

let ac: AudioContext | null = null;
function tone(f: number, ms: number, gain: number, type: OscillatorType = 'sine', at = 0): void {
  if (!useApp.getState().prefs.sound) return;
  try {
    ac ??= new AudioContext();
    if (ac.state === 'suspended') void ac.resume();
    const o = ac.createOscillator();
    const g = ac.createGain();
    const s = ac.currentTime + at;
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(gain, s);
    g.gain.exponentialRampToValueAtTime(0.0001, s + ms / 1000);
    o.connect(g).connect(ac.destination);
    o.start(s);
    o.stop(s + ms / 1000);
  } catch { /* sound is optional */ }
}
export const tap = (): void => tone(520, 40, 0.03, 'triangle');
export const cheer = (): void => [392, 494, 587, 784].forEach((f, i) => tone(f, 260, 0.06, 'triangle', i * 0.09));
export const whistle = (): void => [0, 0.14].forEach((x) => tone(2100, 110, 0.03, 'square', x));
export const groan = (): void => [220, 174].forEach((f, i) => tone(f, 240, 0.05, 'sawtooth', i * 0.14));
