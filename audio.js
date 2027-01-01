(function (global) {
  'use strict';

  let ctx = null;
  let muted = false;

  function ensure() {
    if (!ctx && (window.AudioContext || window.webkitAudioContext)) {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function tone(freq, endFreq, dur, type, vol) {
    if (muted) return;
    const ac = ensure();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type || 'square';
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
    gain.gain.setValueAtTime(vol || 0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function play(name) {
    if (muted) return;
    switch (name) {
      case 'select': tone(520, 620, 0.04, 'square', 0.04); break;
      case 'play':
        tone(240, 460, 0.07, 'square', 0.07);
        setTimeout(() => tone(520, 660, 0.06, 'triangle', 0.05), 35);
        break;
      case 'draw': tone(340, 190, 0.08, 'triangle', 0.07); break;
      case 'pass': tone(260, 200, 0.09, 'square', 0.05); break;
      case 'shout':
        tone(587, 880, 0.08, 'square', 0.08);
        setTimeout(() => tone(880, 1174, 0.14, 'square', 0.09), 75);
        break;
      case 'boom':
        tone(160, 60, 0.22, 'sawtooth', 0.1);
        setTimeout(() => tone(240, 80, 0.18, 'square', 0.08), 80);
        break;
      case 'error': tone(160, 120, 0.12, 'square', 0.07); break;
      case 'win':
        [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, f * 1.02, 0.18, 'square', 0.08), i * 100));
        break;
      case 'lose':
        [392, 349, 311, 261].forEach((f, i) => setTimeout(() => tone(f, f * 0.96, 0.2, 'triangle', 0.08), i * 130));
        break;
    }
  }

  global.BH = global.BH || {};
  global.BH.audio = {
    play,
    isMuted: () => muted,
    toggleMute: () => { muted = !muted; return muted; },
  };
})(window);
