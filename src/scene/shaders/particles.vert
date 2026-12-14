uniform float spread, rhythm, driftTime;
uniform float uTime;
uniform float uFormation;
uniform float uReveal;
uniform float uPixelRatio;
uniform float uMotion;
uniform float uMode;
uniform float uBrightness;
uniform float uSize;
uniform float uTintMix;
uniform vec3 uPrimary;
uniform vec3 uSecondary;

attribute vec3 aStart;
attribute vec3 aColor;
attribute vec4 aDetail;
varying vec3 vColor;
varying float vAlpha;

vec2 spin(vec2 p, float angle) {
  float s = sin(angle), c = cos(angle);
  return mat2(c, s, -s, c) * p;
}

void main() {
  vec3 p = position;
  float size = aDetail.x;
  float phase = aDetail.y;
  float alpha = aDetail.z;
  float offset = aDetail.w;
  float t = uTime * uMotion;
  float twinkle = pow(0.5 + 0.5 * sin(t * (1.15 + offset * 2.2) + phase), 5.0);
  if (uMode < 0.5) {
    float lead = 1.0 - smoothstep(0.055, 0.09, offset);
    float delay = mix(0.054 + position.y * 0.039 + offset * 0.27, 0.027, lead);
    float gather = smoothstep(delay, min(delay + 0.49, 0.98), uFormation);
    float drift = smoothstep(0.017, 0.33, uFormation);
    float ignition = smoothstep(0.010, 0.055, uFormation) * lead * (1.0 - gather);
    vec3 incoming = aStart;
    incoming.xz = spin(incoming.xz, drift * 1.05 + gather * 2.2);
    incoming.xz *= 1.0 - 0.24 * drift;
    p = mix(incoming, position, gather);
    p.y += sin(gather * 3.14159) * (0.32 + offset * 0.71);
    float scatter = smoothstep(offset * 0.17 + 0.035, offset * 0.2 + 0.2, uFormation);
    float branchLight = smoothstep(0.55, 0.9, length(position.xz) / max(0.44, 2.3 - position.y * 0.42));
    float brightTip = branchLight * smoothstep(0.82, 0.99, offset);
    alpha *= 0.022 + scatter * 0.18 + gather * (0.58 + branchLight * 0.12)
      + twinkle * gather * (0.16 + brightTip * 0.30) + ignition * 0.64;
    size *= 0.74 + 0.25 * gather + 0.14 * twinkle
      + brightTip * (0.14 + twinkle * 0.27) + ignition * 0.78;
    if(spread>0.){
      float s = spread * (1. + (1. - spread) * (offset - .5));
      float lane = .5 + .5 * cos(phase * 3. + p.y * 4.);
      float az = phase + .12 * driftTime + .8 * s;
      float r = (.4 + 1.92 * sqrt(offset)) * (.47 + .53 * sin(.3 + position.y * .6));
      r *= .68 + .32 * lane;
      vec3 veil = vec3(cos(az)*r, .46 + .84 * p.y + .21*sin(phase + driftTime*.72), sin(az)*r);
      p.xz = spin(p.xz, s * 1.45);
      p = mix(p, veil, s);
      size *= 1. + s * (.3 + .36 * lane);
      alpha *= 1. + s * (.51 * lane - .17);
    }
    alpha *= 1. + rhythm * (.06 + .16 * brightTip);
  } else if (uMode < 1.5) {
    float near = smoothstep(1.9, 7.6, position.z);
    p.y = mod(position.y + 3.0 - t * (0.15 + offset * 0.27 + near * 0.19), 13.0) - 3.0;
    p.x += sin(t * (0.18 + near * 0.19) + phase) * (0.26 + near * 0.33) + t * 0.025;
    p.x = mod(p.x + 12.5, 25.0) - 12.5;
    p.z += cos(t * 0.18 + phase) * 0.15;
    alpha *= smoothstep(-3.0, -1.6, p.y) * (1.0 - smoothstep(8.0, 10.0, p.y));
    alpha *= 1.0 - smoothstep(11.0, 12.5, abs(p.x));
  } else if (uMode < 2.5) {
    p.xz = spin(p.xz, t * (0.047 + offset * 0.04));
    p.xz *= 1.0 + 0.035 * sin(phase + t * 0.36);
    p.y += 0.028 * sin(t * 1.2 + phase);
    alpha *= (0.44 + 0.56 * smoothstep(0.02, 0.46, uFormation)) * (0.72 + twinkle * 0.45);
  } else {
    float flow = pow(0.5 + 0.5 * cos(offset * 88.0 - t * 2.0), 9.0);
    alpha *= smoothstep(offset - 0.035, offset + 0.015, uReveal) * (0.54 + flow * 0.93);
    alpha *= (1. - spread) * (1. + rhythm * .26);
    size *= 0.77 + 0.45 * flow;
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  if (uMode > 1.5 && uMode < 2.5) {
    alpha *= mix(1.0, 0.42, smoothstep(9.0, 23.0, -mv.z));
  }
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(size * uPixelRatio * 9.5 / max(1.0, -mv.z), 0.65, 40.0) * uSize;
  float accent = smoothstep(0.48, 0.98, offset);
  vec3 tint = mix(uPrimary, uSecondary, accent);
  vColor = mix(aColor, tint, uTintMix) * (0.9 + 0.23 * twinkle);
  vAlpha = alpha * uBrightness;
}
