// The sea behind the page, drawn live. `World` knows how to draw it; what happens in it is
// decided in story.js, which hands over one plain object a frame.
import * as G from './gl.js';
import * as S from './shaders.js';
import { Life } from './life.js';

const { move, scale, turn, chain, frame, facing, unturn, point, vector } = G;
const RAD = Math.PI / 180;

// ── the submarine's joints ────────────────────────────────────────────────────
/** All twelve moving parts of the submarine as world matrices. */
export function pose(rig, p) {
  const P = (k) => rig.pivot[k];
  const root = chain(p.frame, scale(p.size ?? 1), scale(1 + p.squash * 0.5, 1 + p.squash * 0.5, 1 - p.squash));
  const at = (k, ...ms) => chain(root, move(...P(k)), ...ms);
  const fin = (k) => at(k, turn(0, -p.fin * RAD));
  const f2 = fin('2'), f3 = fin('3');
  const stalk = at('8', turn(1, p.lampYaw * RAD * 0.3), turn(2, -(p.swayX ?? 0)), turn(0, p.swayZ ?? 0));
  const dock = chain(root, new Float32Array([...[0, 1, 2].flatMap((c) => [...[0, 1, 2].map((r) => rig.dock.turn[r][c] * rig.dock.scale), 0]), ...rig.dock.at, 1]));
  const h = rig.hinge;
  const lid = chain(dock, move(...h), turn(2, -p.capLid), move(-h[0], -h[1], -h[2]));
  return [
    root,
    at('1', turn(2, p.spun)),
    f2, f3,
    chain(f2, move(...P('4')), turn(2, p.spun * 1.3)), chain(f3, move(...P('5')), turn(2, -p.spun * 1.3)),
    at('6', turn(2, p.tilt ?? 0), turn(0, -p.lidUp * RAD)), at('6', turn(2, p.tilt ?? 0), turn(0, -p.lidLow * RAD)),
    stalk,
    chain(stalk, move(...P('9')), turn(1, p.lampYaw * RAD * 0.7), turn(0, -p.lampPitch * RAD)),
    dock, lid,
  ];
}

export class World {
  constructor(canvas, light = false) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'default' });
    if (!gl) throw new Error('no WebGL2');
    const wide = gl.getExtension('EXT_color_buffer_float');
    if (!wide && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('no float targets');
    this.gl = gl; this.canvas = canvas;
    this.format = gl.RGBA16F; this.small = wide ? gl.R11F_G11F_B10F : gl.RGBA16F;
    this.samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
    this.t = {}; this.kept = new Map(); this.p = {};
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.asked = []; this.timed = []; this.heard = this.waited = 0; this.count = 0;
    const make = (name, vs, fs) => { this.p[name] = G.program(gl, name, vs, fs); };
    make('sub', S.SUB_VS, S.SUB_FS); make('subNear', S.SUB_VS, S.NEAR_FS); make('irisNear', S.BALL_VS, S.NEAR_FS); make('iris', S.BALL_VS, S.IRIS_FS); make('dome', S.BALL_VS, S.DOME_FS); make('vial', S.BALL_VS, S.VIAL_FS);
    make('far', S.FULL_VS, S.FAR_FS); make('sky', S.FULL_VS, S.SKY_FS); make('wave', S.FULL_VS, S.WAVE_FS); make('sea', S.SEA_VS, S.SEA_FS);
    make('half', S.FULL_VS, S.HALF_FS); make('soft', S.FULL_VS, S.SOFT_FS); make('down', S.FULL_VS, S.DOWN_FS); make('up', S.FULL_VS, S.UP_FS); make('lab', S.FULL_VS, S.LAB_FS);
    this.full = { vao: gl.createVertexArray(), count: 3, mode: gl.TRIANGLES, type: 0 };
    const round = (u, v) => { const a = v * Math.PI * 2, b = u * Math.PI; return [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)]; };
    this.ball = G.sheet(gl, 40, 64, round, [3]);
    this.tube = G.sheet(gl, 24, 40, (u, v) => { const a = v * Math.PI * 2, y = u * 2 - 1, r = Math.pow(1 - Math.pow(Math.abs(y), 14), 0.5); return [r * Math.sin(a), y, r * Math.cos(a)]; }, [3]);
    this.disc = G.sheet(gl, 60, 96, (u, v) => [u, v * Math.PI * 2], [2]);
    this.ripples(); this.clouds = G.clouds(gl);
    this.life = new Life(this, light);
  }

  async load(base = 'assets/') {
    this.rig = await G.models(this.gl, base + 'sub.bin');
    this.more = this.life.load(base);                 // the rest of the sea can come later
  }

  ripples() {
    const { gl } = this, n = 256;
    this.wave = G.texture(gl, n, n, gl.RGBA16F, { wrap: gl.REPEAT, levels: 9 });
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.wave, 0);
    gl.viewport(0, 0, n, n); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    this.p.wave.use({}); G.draw(gl, this.full);
    gl.bindTexture(gl.TEXTURE_2D, this.wave); gl.generateMipmap(gl.TEXTURE_2D);
    gl.deleteFramebuffer(f);
  }

  /** `w`, `h`: the window in the screen's own pixels; `share`: how much of them, across, the sea itself is drawn with; `looks`: how often it looks at an edge. */
  resize(w, h, share = 1, looks = 4) {
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h; this.keep(null);
    }
    const W = Math.max(2, Math.round(w * share)), H = Math.max(2, Math.round(h * share)), samples = Math.min(this.samples, W * H > 4.6e6 ? 2 : looks), key = `${W} ${H} ${samples}`;
    if (!this.kept.has(key)) { this.keep(this.t); this.kept.set(key, this.targets(W, H, samples)); }          // two sizes at most: one to move with, one to look at
    this.t = this.kept.get(key); this.W = W; this.H = H; this.looks = samples;
  }
  keep(only) { for (const [key, t] of this.kept) if (t !== only) { for (const n in t) t[n].free(); this.kept.delete(key); } }
  targets(W, H, samples) {
    const t = {}, far = Math.min(1, Math.sqrt(2.1e5 / (W * H)));
    const add = (name, w, h, format, more) => { t[name] = G.target(this.gl, Math.max(2, Math.round(w)), Math.max(2, Math.round(h)), format, more); if (!t[name].ok) throw new Error('render target refused'); };
    add('scene', W, H, this.format, { depth: true, samples });
    add('night', W * far, H * far, this.format); add('water', W * far, H * far, this.format);
    add('double', W / 2, H / 2, this.small, { depth: true });
    add('half', W / 2, H / 2, this.format); add('soft', W / 2, H / 2, this.format);
    if (H > 1170) add('less', W / 4, H / 4, this.small);
    // the glow always has the same size: made from what is there, it would be wider on a coarser picture
    this.levels = 0;
    for (let h = 225, w = 225 * W / H; this.levels < 5 && (!this.levels || Math.min(w, h) > 8); w /= 2, h /= 2) add('b' + this.levels++, w, h, this.small);
    return t;
  }

  /** What the last pictures cost the graphics chip, each as [milliseconds, pixels, looks at an edge]. */
  costs() {
    const { gl, asked } = this, out = this.timed.splice(0);
    while (asked.length && gl.getQueryParameter(asked[0][0], gl.QUERY_RESULT_AVAILABLE)) {
      const [q, ...size] = asked.shift(), ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; this.heard = this.count;
      if (ms > 0 && !gl.getParameter(this.timer.GPU_DISJOINT_EXT)) out.push([ms, ...size]);
      gl.deleteQuery(q);
    }
    return out;
  }

  draw(s) {
    const { gl, t, p } = this;
    if (!this.rig || !t.scene || gl.isContextLost()) return;
    // Not every browser says what a picture costs. Then one is waited for now and then, more often at first.
    if (this.timer && this.count++ - this.heard > 120) { this.timer = null; this.asked.length = this.count = 0; }
    const q = this.timer && this.asked.length < 4 ? gl.createQuery() : null, begun = performance.now(); this.since ??= begun;
    const wait = !this.timer && (this.count < 8 || begun - this.waited > (begun - this.since < 6000 ? 400 : 4000));
    if (q) { gl.beginQuery(this.timer.TIME_ELAPSED_EXT, q); this.asked.push([q, this.W * this.H, this.looks]); }
    const cam = G.camera({ ...s.cam, aspect: this.W / this.H });
    this.cam = cam;
    // the edge light stands just outside the right of the picture, beside the submarine
    const deep = Math.max(1.5, -G.dot(G.sub(s.sub.at, cam.eye), cam.back) - s.edge.near);
    const side = G.onScreen(cam, 1, 0, deep), out = G.add(side, G.mul(cam.right, s.edge.out));
    const common = {
      uEye: cam.eye, uRes: [this.W, this.H], uAspect: cam.aspect, uTime: s.time,
      uEdgeCol: s.edge.col, uEdgeAt: out, uEdgeUp: cam.up, uEdgeLen: s.edge.len, uEdgeReach: s.edge.reach,
      uDip: s.dip, uAir: s.air.col, uAirExt: s.air.ext, uSea: s.sea.mid, uSeaHigh: s.sea.high, uSeaLow: s.sea.low, uSeaExt: s.sea.ext, uHaze: s.haze,
      uShaft: s.shaft, uLens: s.lens, uWave: 2, uCaust: s.caustics, uOpen: 5, uNoise: 6,
    };
    [[2, this.wave], [4, t.night.tex], [5, t.water.tex]].forEach(([i, x]) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); });
    gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_3D, this.clouds); gl.activeTexture(gl.TEXTURE0);
    const parts = pose(this.rig, s.sub), root = parts[0];
    const light = {
      uInv: unturn(root), uTop: s.amb.top, uSide: s.amb.side, uFloor: s.amb.floor, uKeyDir: G.unit(s.key.dir), uKeyCol: s.key.col,
      uRingAt: point(root, [0, 0, 1.02]), uRingCol: G.mul(s.eye.cast, s.eye.on), uRingDir: G.unit(vector(root, [0, 0, 1])),
      uPt: s.points.flatMap((q) => [...q.at, q.on]), uPtCol: s.points.flatMap((q) => q.col),
    };
    this.common = common; this.light = light;
    const flat = new Float32Array(12 * 16); parts.forEach((m, i) => flat.set(m, i * 16));
    const boat = { ...common, ...light, uCam: cam.both, uPart: flat, uFit: this.rig.meshes.sub.fit, uBulb: s.sub.bulb, uLevel: s.cap.level, uCharge: s.cap.on, uCap: s.cap.col, uMirror: 0 };
    const c = Math.cos, n = Math.sin, gy = s.sub.gaze[0] * RAD, gp = s.sub.gaze[1] * RAD;
    const iris = {
      ...common, ...light, uCam: cam.both, uModel: chain(root, move(0, 0, 0.42), scale(0.56)), uMirror: 0,
      uGaze: [n(gy) * c(gp), n(gp), c(gy) * c(gp)], uGazeUp: [-n(gy) * n(gp), c(gp), -c(gy) * n(gp)],
      uIris: [s.eye.on, s.eye.wide, s.eye.full, 0], uTint: s.eye.tint, uDeep: s.eye.deep,
    };
    const drawBoat = (mirror) => {
      p.sub.use(boat, { uMirror: mirror }); G.draw(gl, this.rig.meshes.sub);
      p.iris.use(iris, { uMirror: mirror }); G.draw(gl, this.ball);
    };

    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
    // what's behind everything first, and small: nothing in it is sharp
    const ray = (x, y) => G.sub(G.onScreen(cam, x, y, 1), cam.eye), mid = ray(0, 0), rays = { uRayX: G.sub(ray(1, 0), mid), uRayY: G.sub(ray(0, 1), mid), uRayZ: mid, uStars: s.stars };
    for (const [to, under, seen] of [[t.night, 0, s.dip <= 1.5], [t.water, 1, s.dip >= -0.5]]) if (seen) { to.begin(); p.far.use(common, rays, { uUnder: under }); G.draw(gl, this.full); }
    gl.enable(gl.DEPTH_TEST);
    const above = s.surface;
    if (above) {                                    // the submarine as the water shows it
      t.double.begin();
      gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      common.uRes = boat.uRes = iris.uRes = [this.W >> 1, this.H >> 1];
      drawBoat(cam.eye[1] > 0 ? 1 : -1);
      common.uRes = boat.uRes = iris.uRes = [this.W, this.H];
    }

    t.scene.begin();
    gl.clear(gl.DEPTH_BUFFER_BIT);
    G.nearness(gl, () => { p.subNear.use(boat); G.draw(gl, this.rig.meshes.sub); p.irisNear.use(iris); G.draw(gl, this.ball); });
    drawBoat(0);
    if (s.surface) {
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t.double.tex);
      p.sea.use(common, { uCam: cam.both, uDouble: 1, uCalm: s.calm, uShade: s.shade, uStars: s.stars, uKeyDir: light.uKeyDir, uKeyCol: light.uKeyCol, uTop: light.uTop });
      G.draw(gl, this.disc);
      gl.activeTexture(gl.TEXTURE0);
    }
    this.life.solid(s, common, light, cam);
    p.sky.use(common, rays, { uNight: 4 }); G.draw(gl, this.full);                                            // where nothing is
    // glass, last: it only adds light
    gl.enable(gl.BLEND); gl.depthMask(false); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
    if (s.cap.shown) {
      const dock = parts[10];
      p.vial.use(common, light, { uCam: cam.both, uModel: chain(dock, scale(0.236, 0.60, 0.236)), uCap: s.cap.col, uCharge: s.cap.on, uInside: 1, uMirror: 0 });
      G.draw(gl, this.tube);
      p.vial.use({ uModel: chain(dock, scale(0.30, 0.70, 0.30)), uInside: 0 });
      G.draw(gl, this.tube);
    }
    p.dome.use(common, light, { uCam: cam.both, uModel: chain(root, move(0, 0, 0.42), scale(0.642)), uMirror: 0 });
    G.draw(gl, this.ball);
    this.life.thin(s, common, light, cam);
    gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.DEPTH_TEST);
    t.scene.end();
    this.develop(s, cam);
    if (q) gl.endQuery(this.timer.TIME_ELAPSED_EXT);
    if (wait) { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); this.waited = performance.now(); if (this.count++ > 1) this.timed.push([this.waited - begun, this.W * this.H, this.looks]); }
  }

  develop(s, cam) {
    const { gl, t, p } = this;
    const pass = (to, from, prog, set) => { to.begin(); gl.bindTexture(gl.TEXTURE_2D, from.tex); prog.use({ uMap: 0, uPx: [1 / from.w, 1 / from.h], ...set }); G.draw(gl, this.full); };
    pass(t.half, t.scene, p.half);
    pass(t.soft, t.half, p.soft, { uWide: this.H * 0.008 });
    let from = t.half; if (t.less) { pass(t.less, from, p.down); from = t.less; }
    for (let i = 0; i < this.levels; i++) { const to = t['b' + i], r = from.h / to.h / 2; pass(to, from, p.down, { uPx: [r / from.w, r / from.h] }); from = to; }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = this.levels - 1; i > 0; i--) pass(t['b' + (i - 1)], t['b' + i], p.up);
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, t.soft.tex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t.b0.tex);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.scene.tex);
    p.lab.use({ uMap: 0, uBloom: 1, uSoft: 3, uPx: [1 / this.W, 1 / this.H], uLook: [s.look.exposure, s.look.bloom / this.levels * 1.6, s.look.vignette, s.look.sharp], uSeed: Math.floor(s.time * 24) % 97, uFade: s.look.fade, uText: s.look.text, uDip: s.dip, uAspect: cam.aspect, uTime: s.time });
    G.draw(gl, this.full);
  }
}

export { frame, facing };
