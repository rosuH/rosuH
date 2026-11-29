import * as T from 'three';
import { randomSource } from './palms.js';

const ease = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

// A light onshore breeze with occasional gusts. Each gust swells over about a
// second, holds briefly, then dies away slowly. Calm spells last 6–18 s.
export function createBreeze(seed = 7, first = 3.5) {
  const rand = randomSource(seed), gusts = [];
  let next = first;
  function extend(t) {
    while (next < t + 30) {
      const gust = { start: next, rise: 1 + rand() * .8, hold: .8 + rand() * 2.2, fall: 2.6 + rand() * 2.4, peak: .6 + rand() * .4 };
      gusts.push(gust);
      next += gust.rise + gust.hold + gust.fall + 6 + rand() * 12;
    }
  }
  function gustAt(t) {
    extend(t);
    let level = 0;
    for (const { start, rise, hold, fall, peak } of gusts) {
      if (t < start) break;
      const e = t - start;
      const shape = e < rise ? ease(e / rise) : 1 - ease((e - rise - hold) / fall);
      level = Math.max(level, shape * peak);
    }
    return level * (.86 + .14 * Math.sin(t * 2.1) * Math.sin(t * .73 + 1));
  }
  // Onshore and slanting along the beach, so the default camera sees the
  // fronds stream sideways. The angle drifts a little over minutes.
  const directionAt = t => { const a = .72 + .16 * Math.sin(t * .043); return [Math.sin(a), Math.cos(a)]; };
  return { gustAt, directionAt, gusts };
}

export const windUniforms = {
  windTime: { value: 0 },
  windGust: { value: 0 },
  windDir: { value: new T.Vector3(0, 0, 1) },
};

export function updateWind(breeze, t) {
  const [x, z] = breeze.directionAt(t);
  windUniforms.windTime.value = t;
  windUniforms.windGust.value = breeze.gustAt(t);
  windUniforms.windDir.value.set(x, 0, z);
}

const header = 'uniform float windTime, windGust; uniform vec3 windDir;\n';

// Fronds hang from the crown origin. Bend grows towards the tips; fronds facing
// the wind are lifted, the rest stream downwind, and leaflets shiver in gusts.
const frondGLSL = `
  vec3 breeze(vec3 q) {
    vec3 w = transpose(mat3(modelMatrix)) * windDir;
    w = normalize(vec3(w.x, 0., w.z) + 1e-5);
    float r = length(q.xz);
    float reach = smoothstep(.15, 3.8, r);
    reach *= reach;
    float facing = dot(q.xz / max(r, .001), w.xz);
    vec3 seat = modelMatrix[3].xyz;
    float ph = atan(q.z, q.x) * 2. + seat.x * .7 + seat.z * 1.3;
    float sway = .6 * sin(windTime * 1.1 + ph) + .4 * sin(windTime * 1.9 + ph * 1.7);
    float push = windGust * (.8 + .2 * sin(windTime * 2.7 + ph));
    vec3 d = w * reach * (.05 * sway + .34 * push);
    d.y += reach * (.035 * sin(windTime * .9 + ph) + push * (.24 * max(0., -facing) - .09 * max(0., facing)));
    d.y += reach * (.006 + .05 * push) * sin(dot(q, vec3(5.3, 7.1, 4.7)) + windTime * 7.3);
    return q + d;
  }
`;

// Grass is built in world space. Its height above the dune drives the bend,
// and a band of stronger wind rolls across the meadow during each gust.
const grassGLSL = `
  float windShore(vec2 p) {
    float offset = -.20 * p.x + 1.65 * sin(p.x * .096) + .60 * sin(p.x * .251);
    return 19. * (1. - length(vec2(p.x / 55., (p.y - 20. - offset) / 19.)));
  }
  float windGround(vec2 p) {
    float d = windShore(p);
    return d * .145 + .20 * sin(p.x * .89 + p.y * .53) * smoothstep(1., 8., d)
      + .38 * sin(p.x * .23 - p.y * .4) * smoothstep(3., 12., d);
  }
  vec3 breeze(vec3 q) {
    float h = max(0., q.y - windGround(q.xz) + .035);
    float band = .5 + .5 * sin(dot(q.xz, windDir.xz) * .55 - windTime * 2.4);
    float push = windGust * (.35 + .65 * band) + .1 * (.5 + .5 * sin(windTime * 1.3 + q.x * .7 + q.z * .4));
    float bend = h * h * 1.7 * push;
    return q + vec3(windDir.x * bend, -.45 * bend * h / max(h, .05), windDir.z * bend);
  }
`;

// Chain onto a material's own shader edits. Painted materials keep sampling
// pigment at the rest position, so the wash stays on the leaf as it moves.
export function addBreeze(material, kind) {
  const glsl = kind === 'grass' ? grassGLSL : frondGLSL;
  const previous = material.onBeforeCompile, key = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, windUniforms);
    shader.vertexShader = header + glsl + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 rest = transformed;\ntransformed = breeze(transformed);')
      .replace('paperPosition=(modelMatrix*vec4(transformed,1.)).xyz;brushLocal=transformed;', 'paperPosition=(modelMatrix*vec4(rest,1.)).xyz;brushLocal=rest;');
  };
  material.customProgramCacheKey = () => key.call(material) + '|breeze-' + kind;
  return material;
}

// Shadows must bend with the fronds, or the sand keeps a still silhouette.
export function breezyDepth(kind) {
  return addBreeze(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), kind);
}
