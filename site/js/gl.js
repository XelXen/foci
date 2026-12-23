// A small WebGL2 toolbox: programs, meshes, render targets and matrices. No library.

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const smoother = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
export const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => mul(a, 1 / (len(a) || 1));

// ── 4×4 matrices, column by column ────────────────────────────────────────────
export const mat = () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
export function times(a, b, out = new Float32Array(16)) {
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return out;
}
export const chain = (...ms) => ms.reduce((a, b) => times(a, b));
export const move = (x, y, z) => { const m = mat(); m[12] = x; m[13] = y; m[14] = z; return m; };
export const scale = (x, y = x, z = x) => { const m = mat(); m[0] = x; m[5] = y; m[10] = z; return m; };
export function turn(axis, a) {
  const m = mat(), c = Math.cos(a), s = Math.sin(a), i = (axis + 1) % 3, j = (axis + 2) % 3;
  m[i * 4 + i] = c; m[j * 4 + j] = c; m[i * 4 + j] = s; m[j * 4 + i] = -s;
  return m;
}
/** A frame from its three axes (columns) and its place. */
export const frame = (x, y, z, p = [0, 0, 0]) => new Float32Array([...x, 0, ...y, 0, ...z, 0, ...p, 1]);
/** Nose along `dir`, up near `up`; the nose is +Z. */
export function facing(dir, p, up = [0, 1, 0]) {
  const z = unit(dir), x = unit(cross(up, z));
  return frame(x, cross(z, x), z, p);
}
export const point = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
export const vector = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2]];
/** The turned part of a rigid matrix, upside down: world directions into its own. */
export const unturn = (m) => {
  const k = 1 / (Math.hypot(m[0], m[1], m[2]) || 1);
  return new Float32Array([m[0] * k, m[4] * k, m[8] * k, m[1] * k, m[5] * k, m[9] * k, m[2] * k, m[6] * k, m[10] * k]);
};

/** A camera. `shift` moves the middle of the picture (in half screens) without turning the lens. */
export function camera({ eye, at, fov, roll = 0, shift = [0, 0], aspect, near = 0.1, far = 400 }) {
  const back = unit(sub(eye, at));
  let right = unit(cross([0, 1, 0], back)), up = cross(back, right);
  if (roll) {
    const c = Math.cos(roll), s = Math.sin(roll), r = right;
    right = add(mul(r, c), mul(up, s)); up = add(mul(up, c), mul(r, -s));
  }
  const view = new Float32Array([right[0], up[0], back[0], 0, right[1], up[1], back[1], 0, right[2], up[2], back[2], 0, -dot(right, eye), -dot(up, eye), -dot(back, eye), 1]);
  const h = Math.tan(fov / 2), p = new Float32Array(16);
  p[0] = 1 / (h * aspect); p[5] = 1 / h; p[8] = -shift[0]; p[9] = -shift[1];
  p[10] = (far + near) / (near - far); p[11] = -1; p[14] = (2 * far * near) / (near - far);
  return { eye, right, up, back, view, proj: p, both: times(p, view), h, aspect, shift };
}
/** Where a screen point (-1..1) lies, `d` in front of the camera. */
export function onScreen(c, x, y, d) {
  const u = (x - c.shift[0]) * c.h * c.aspect * d, v = (y - c.shift[1]) * c.h * d;
  return add(add(c.eye, mul(c.right, u)), add(mul(c.up, v), mul(c.back, -d)));
}
/** And back: a place in the world on the screen (-1..1), with its distance. */
export function toScreen(c, p) {
  const v = sub(p, c.eye), d = -dot(v, c.back);
  return [dot(v, c.right) / (c.h * c.aspect * d) + c.shift[0], dot(v, c.up) / (c.h * d) + c.shift[1], d];
}

// ── programs ──────────────────────────────────────────────────────────────────
const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
export function program(gl, name, vs, fs, defs = '') {
  const p = gl.createProgram();
  const shaders = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, HEAD + defs + src); gl.compileShader(s); gl.attachShader(p, s);
    return s;
  });
  gl.linkProgram(p);
  // Errors are read when the program is first used, so that the driver can compile several at once.
  let u = null;
  const ready = () => {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      if (gl.isContextLost()) return (u = {});
      throw new Error(`${name}: ${gl.getProgramInfoLog(p)} ${shaders.map((s) => gl.getShaderInfoLog(s) || '').join(' ')}`);
    }
    u = {};
    const F = gl.FLOAT;
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const a = gl.getActiveUniform(p, i), at = gl.getUniformLocation(p, a.name), key = a.name.replace('[0]', '');
      u[key] = a.type === F ? (v) => (a.size > 1 ? gl.uniform1fv(at, v) : gl.uniform1f(at, v))
        : a.type === gl.FLOAT_VEC2 ? (v) => gl.uniform2fv(at, v)
          : a.type === gl.FLOAT_VEC3 ? (v) => gl.uniform3fv(at, v)
            : a.type === gl.FLOAT_VEC4 ? (v) => gl.uniform4fv(at, v)
              : a.type === gl.FLOAT_MAT3 ? (v) => gl.uniformMatrix3fv(at, false, v)
                : a.type === gl.FLOAT_MAT4 ? (v) => gl.uniformMatrix4fv(at, false, v)
                  : (v) => gl.uniform1i(at, v);
    }
    return u;
  };
  return {
    use(...sets) {
      const at = u ?? ready();
      gl.useProgram(p);
      for (const set of sets) for (const k in set) if (at[k]) at[k](set[k]);
    },
    done: () => u !== null || (ready(), true),
  };
}

// ── meshes ────────────────────────────────────────────────────────────────────
/** The files launch-film/tools/site_export.py writes: a header, then points and triangles. */
export async function models(gl, url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const raw = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new DataView(raw).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n))), base = 4 + n;
  const points = gl.createBuffer(), faces = gl.createBuffer();
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, points);
  gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(raw, base), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, faces);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(raw, base), gl.STATIC_DRAW);
  const out = {};
  for (const [name, m] of Object.entries(head.meshes)) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, points);
    const at = (i, size, type, off) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, type, true, 16, m.v + off); };
    at(0, 4, gl.SHORT, 0); at(1, 2, gl.BYTE, 8); at(2, 2, gl.UNSIGNED_BYTE, 10); at(3, 4, gl.UNSIGNED_BYTE, 12);
    if (m.sh !== undefined) [0, 4, 8].forEach((o, i) => { gl.enableVertexAttribArray(4 + i); gl.vertexAttribPointer(4 + i, i < 2 ? 4 : 3, gl.BYTE, true, 12, m.sh + o); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, faces);
    out[name] = { vao, count: m.i, first: m.f, type: gl.UNSIGNED_SHORT, mode: gl.TRIANGLES, fit: [...m.mid, m.half] };
  }
  gl.bindVertexArray(null);
  return { ...head, meshes: out };
}

/** A mesh made here: `points` holds `size` numbers a point. */
export function mesh(gl, points, sizes, faces = null, mode = gl.TRIANGLES) {
  const vao = gl.createVertexArray(), stride = sizes.reduce((a, b) => a + b, 0);
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
  let off = 0;
  sizes.forEach((s, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, s, gl.FLOAT, false, stride * 4, off * 4); off += s; });
  if (faces) {
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(faces), gl.STATIC_DRAW);
  }
  gl.bindVertexArray(null);
  return { vao, count: faces ? faces.length : points.length / stride, first: 0, type: faces ? gl.UNSIGNED_SHORT : 0, mode };
}
/** nu × nv points of a sheet, as triangles; `f(u, v)` gives a point's numbers. */
export function sheet(gl, nu, nv, f, sizes) {
  const p = [], t = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) p.push(...f(i / (nu - 1), j / (nv - 1)));
  for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) { const a = i * nv + j, b = a + nv; t.push(a, b, a + 1, a + 1, b, b + 1); }
  return mesh(gl, p, sizes, t);
}
/** Per-copy numbers beside a mesh's own. */
export function copies(gl, m, data, sizes, from) {
  const b = gl.createBuffer(), stride = sizes.reduce((a, c) => a + c, 0);
  gl.bindVertexArray(m.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  let off = 0;
  sizes.forEach((s, i) => { const k = from + i; gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, s, gl.FLOAT, false, stride * 4, off * 4); gl.vertexAttribDivisor(k, 1); off += s; });
  gl.bindVertexArray(null);
  return { ...m, many: data.length / stride };
}
export function draw(gl, m, many = m.many) {
  gl.bindVertexArray(m.vao);
  if (many !== undefined) {
    if (m.type) gl.drawElementsInstanced(m.mode, m.count, m.type, m.first, many); else gl.drawArraysInstanced(m.mode, 0, m.count, many);
  } else if (m.type) gl.drawElements(m.mode, m.count, m.type, m.first); else gl.drawArrays(m.mode, 0, m.count);
}

/** Only how near things are, a hair behind where they'll be: then what is hidden by something else costs nothing. */
export function nearness(gl, things) {
  gl.colorMask(false, false, false, false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 2);
  things();
  gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true);
}

// ── places to draw into ───────────────────────────────────────────────────────
export function texture(gl, w, h, format, { filter = gl.LINEAR, wrap = gl.CLAMP_TO_EDGE, levels = 1 } = {}) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, levels, format, w, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  return t;
}
/** The shaders' noise at its corners, so that one look at a texture is enough: `n` × `n` × `n`, and then again. */
export function clouds(gl, n = 32) {
  const t = gl.createTexture(), d = new Uint8Array(n ** 3), f = (x) => x - Math.floor(x); let o = 0;
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let [a, b, c] = [x, y, z].map((v) => f((v - n / 2) * 0.1031)); const k = a * (c + 31.32) + b * (b + 31.32) + c * (a + 31.32);
    a += k; b += k; c += k; d[o++] = Math.round(f((a + b) * c) * 255);
  }
  gl.bindTexture(gl.TEXTURE_3D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texStorage3D(gl.TEXTURE_3D, 1, gl.R8, n, n, n); gl.texSubImage3D(gl.TEXTURE_3D, 0, 0, 0, 0, n, n, n, gl.RED, gl.UNSIGNED_BYTE, d);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return t;
}
export function target(gl, w, h, format, { depth = false, samples = 0, ...rest } = {}) {
  const tex = texture(gl, w, h, format, rest), fbo = gl.createFramebuffer(), bin = [];
  const buffer = (kind, at, fb) => {
    const r = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, r);
    if (samples) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, kind, w, h); else gl.renderbufferStorage(gl.RENDERBUFFER, kind, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r);
    bin.push(r);
  };
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  let into = fbo;
  if (samples) {
    into = gl.createFramebuffer();
    buffer(format, gl.COLOR_ATTACHMENT0, into);
  }
  if (depth) buffer(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT, into);
  gl.bindFramebuffer(gl.FRAMEBUFFER, into);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  return {
    tex, w, h, ok,
    begin() { gl.bindFramebuffer(gl.FRAMEBUFFER, into); gl.viewport(0, 0, w, h); },
    end() {
      if (into === fbo) return;
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, into);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbo);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, into);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, depth ? [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT] : [gl.COLOR_ATTACHMENT0]);
    },
    free() { gl.deleteTexture(tex); gl.deleteFramebuffer(fbo); if (into !== fbo) gl.deleteFramebuffer(into); bin.forEach((r) => gl.deleteRenderbuffer(r)); },
  };
}
