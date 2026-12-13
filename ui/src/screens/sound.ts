// Opt-in soundscapes, synthesized with WebAudio (no audio files). They start
// only from the user's tap and stop when the user turns them off or the session
// ends (ADR 0008). Never autoplayed.
export type Scape = 'off' | 'rain' | 'waves' | 'brown';

let ctx: AudioContext | null = null;
let nodes: AudioNode[] = [];
let timers: number[] = [];
let current: Scape = 'off';
const listeners = new Set<(s: Scape) => void>();

function noise(c: AudioContext, brown: boolean): AudioBufferSourceNode {
  const len = c.sampleRate * 4;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = w;
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  return src;
}

function stopAll() {
  timers.forEach((t) => window.clearInterval(t));
  timers = [];
  for (const n of nodes) {
    try {
      if (n instanceof AudioScheduledSourceNode) n.stop();
      n.disconnect();
    } catch {
      /* already stopped */
    }
  }
  nodes = [];
}

export function scape(): Scape {
  return current;
}

export function onScape(f: (s: Scape) => void): () => void {
  listeners.add(f);
  return () => void listeners.delete(f);
}

export function play(kind: Scape) {
  stopAll();
  current = kind;
  listeners.forEach((f) => f(kind));
  if (kind === 'off') return;
  ctx ??= new AudioContext();
  const c = ctx;
  void c.resume();
  const out = c.createGain();
  out.gain.setValueAtTime(0, c.currentTime);
  out.gain.linearRampToValueAtTime(0.5, c.currentTime + 1.5);
  out.connect(c.destination);
  nodes.push(out);
  if (kind === 'brown') {
    const n = noise(c, true);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 500;
    n.connect(lp).connect(out);
    n.start();
    nodes.push(n, lp);
  } else if (kind === 'rain') {
    const n = noise(c, false);
    const bp = c.createBiquadFilter();
    bp.type = 'highpass';
    bp.frequency.value = 900;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 7000;
    const g = c.createGain();
    g.gain.value = 0.22;
    n.connect(bp).connect(lp).connect(g).connect(out);
    n.start();
    nodes.push(n, bp, lp, g);
    // occasional heavier drops
    timers.push(
      window.setInterval(() => {
        const o = c.createOscillator();
        const e = c.createGain();
        o.frequency.value = 1800 + Math.random() * 2400;
        e.gain.setValueAtTime(0.025, c.currentTime);
        e.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.05);
        o.connect(e).connect(out);
        o.start();
        o.stop(c.currentTime + 0.06);
      }, 140),
    );
  } else if (kind === 'waves') {
    const n = noise(c, true);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 900;
    const swell = c.createGain();
    swell.gain.value = 0.5;
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.09;
    const depth = c.createGain();
    depth.gain.value = 0.42;
    lfo.connect(depth).connect(swell.gain);
    n.connect(lp).connect(swell).connect(out);
    n.start();
    lfo.start();
    nodes.push(n, lp, swell, lfo, depth);
  }
}
