// Something to listen to while you work: real rain, and two sounds made here. They
// start only from a tap, end with the session, and remember nothing but the volume.
import rainUrl from '../assets/rain.ogg';

export type Scape = 'off' | 'rain' | 'waves' | 'brown';

/** The recording has this much more than its loop on either side (assets/SOURCES.md). */
const SPARE_S = 0.5;
const KEY = 'foci.volume';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let playing: { out: GainNode; sources: AudioScheduledSourceNode[] } | null = null;
let current: Scape = 'off';
let level = stored();
let rain: Promise<AudioBuffer> | null = null;
const listeners = new Set<(s: Scape) => void>();

function stored(): number {
  const v = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
  return v === null || !Number.isFinite(Number(v)) ? 0.6 : Math.min(1, Math.max(0, Number(v)));
}

export const scape = (): Scape => current;
export const volume = (): number => level;
/** Ears hear loudness, not amplitude: the slider's middle should sound half as loud. */
const gain = () => level * level;

export function onScape(f: (s: Scape) => void): () => void {
  listeners.add(f);
  return () => void listeners.delete(f);
}

export function setVolume(v: number) {
  level = Math.min(1, Math.max(0, v));
  localStorage.setItem(KEY, String(level));
  if (ctx && master) master.gain.setTargetAtTime(gain(), ctx.currentTime, 0.05);
}

/** Noise that goes round without a seam: its end is blended into its start. */
function noise(c: AudioContext, seconds: number, brown: boolean): AudioBuffer {
  const [n, join] = [Math.floor(c.sampleRate * seconds), Math.floor(c.sampleRate * 0.25)];
  const raw = new Float32Array(n + join);
  let last = 0;
  for (let i = 0; i < raw.length; i++) {
    const w = Math.random() * 2 - 1;
    last = brown ? (last + 0.02 * w) / 1.02 : w / 3.5;
    raw[i] = last * 3.5;
  }
  const buf = c.createBuffer(1, n, c.sampleRate);
  const d = buf.getChannelData(0);
  d.set(raw.subarray(0, n));
  for (let i = 0; i < join; i++) {
    const t = (i / join) * (Math.PI / 2);
    d[i] = (raw[i] ?? 0) * Math.sin(t) + (raw[n + i] ?? 0) * Math.cos(t);
  }
  return buf;
}

function loop(c: AudioContext, buffer: AudioBuffer, from = 0): AudioBufferSourceNode {
  const src = c.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.start(0, from);
  return src;
}

function filter(c: AudioContext, type: BiquadFilterType, hz: number): BiquadFilterNode {
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = hz;
  return f;
}

/** A gain that rises and falls on its own: two slow waves out of step, so that no two
 *  swells are alike. */
function swell(c: AudioContext, sources: AudioScheduledSourceNode[], mid: number, depth: number, hz: number): GainNode {
  const g = c.createGain();
  g.gain.value = mid;
  for (const [rate, share] of [[hz, 0.62], [hz * 0.618, 0.38]] as const) {
    const lfo = c.createOscillator();
    const amount = c.createGain();
    lfo.frequency.value = rate;
    amount.gain.value = depth * share;
    lfo.connect(amount).connect(g.gain);
    lfo.start();
    sources.push(lfo);
  }
  return g;
}

async function build(c: AudioContext, kind: Scape, out: GainNode, sources: AudioScheduledSourceNode[]): Promise<void> {
  if (kind === 'rain') {
    rain ??= fetch(rainUrl).then((r) => r.arrayBuffer()).then((b) => c.decodeAudioData(b));
    const buffer = await rain.catch((e: unknown) => ((rain = null), Promise.reject(e instanceof Error ? e : new Error(String(e)))));
    const length = buffer.duration - 2 * SPARE_S;
    // Twice, half a loop apart: one to the left of the window, one to the right.
    for (const [pan, from] of [[-0.7, 0], [0.7, length / 2]] as const) {
      const src = loop(c, buffer, SPARE_S + from);
      src.loopStart = SPARE_S;
      src.loopEnd = SPARE_S + length;
      src.connect(new StereoPannerNode(c, { pan })).connect(out);
      sources.push(src);
    }
  } else if (kind === 'brown') {
    const src = loop(c, noise(c, 12, true));
    src.connect(filter(c, 'lowpass', 500)).connect(out);
    sources.push(src);
  } else if (kind === 'waves') {
    // The weight of the water, and the foam that runs after it.
    const deep = loop(c, noise(c, 13, true));
    deep.connect(filter(c, 'lowpass', 420)).connect(swell(c, sources, 0.6, 0.45, 0.085)).connect(out);
    const foam = loop(c, noise(c, 11, false));
    foam.connect(filter(c, 'bandpass', 1500)).connect(filter(c, 'lowpass', 4200)).connect(swell(c, sources, 0.055, 0.052, 0.085)).connect(out);
    sources.push(deep, foam);
  }
}

function fadeOut() {
  if (!ctx || !playing) return;
  const { out, sources } = playing;
  playing = null;
  out.gain.cancelScheduledValues(ctx.currentTime);
  out.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
  sources.forEach((s) => s.stop((ctx?.currentTime ?? 0) + 0.8));
  window.setTimeout(() => {
    out.disconnect();
    // Nothing plays: let the sound card sleep.
    if (!playing) void ctx?.suspend();
  }, 900);
}

export function play(kind: Scape) {
  if (kind === current) return;
  fadeOut();
  current = kind;
  listeners.forEach((f) => f(kind));
  if (kind === 'off') return;
  ctx ??= new AudioContext();
  const c = ctx;
  if (!master) {
    master = c.createGain();
    master.connect(c.destination);
  }
  master.gain.value = gain();
  void c.resume();
  const out = c.createGain();
  out.gain.value = 0;
  out.connect(master);
  const mine = { out, sources: [] as AudioScheduledSourceNode[] };
  playing = mine;
  void build(c, kind, out, mine.sources).then(
    () => {
      // Somebody chose something else while the recording was loading.
      if (playing !== mine) mine.sources.forEach((s) => s.stop());
      else out.gain.setTargetAtTime(0.9, c.currentTime, 0.6);
    },
    () => current === kind && play('off'),
  );
}
