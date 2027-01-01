// Synth effects ported from the pov-2.5d branch: no audio files to download.
type Sound = 'select' | 'play' | 'boom' | 'shout' | 'win' | 'lose';

let ctx: AudioContext | null = null;
let muted = false;
const KEY = 'barahub-muted';

export function loadMuted(): boolean {
  try {
    muted = localStorage.getItem(KEY) === '1';
  } catch {}
  return muted;
}

export function toggleMuted(): boolean {
  muted = !muted;
  try {
    localStorage.setItem(KEY, muted ? '1' : '0');
  } catch {}
  return muted;
}

function tone(freq: number, end: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
  const ac = ctx!;
  const at = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  osc.frequency.exponentialRampToValueAtTime(end, at + dur);
  gain.gain.setValueAtTime(vol, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

export function playSound(name: Sound): void {
  if (muted) return;
  try {
    ctx ??= new AudioContext();
    // Browsers keep audio suspended until the first tap.
    if (ctx.state === 'suspended') ctx.resume().catch((e) => console.warn('audio resume failed', e));
    if (name === 'select') tone(520, 620, 0.04, 'triangle', 0.04);
    else if (name === 'play') tone(240, 460, 0.07, 'triangle', 0.07);
    else if (name === 'boom') tone(160, 60, 0.25, 'sawtooth', 0.09);
    else if (name === 'shout') {
      tone(587, 880, 0.08, 'square', 0.06);
      tone(880, 1174, 0.14, 'square', 0.06, 0.08);
    } else {
      const notes = name === 'win' ? [523, 659, 784, 1046] : [392, 349, 311, 261];
      notes.forEach((f, i) => tone(f, f * (name === 'win' ? 1.02 : 0.96), 0.18, 'triangle', 0.08, i * 0.11));
    }
  } catch (e) {
    console.warn('audio unavailable', e);
  }
}
