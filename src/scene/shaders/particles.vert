uniform float uTime;
uniform float uFormation;
uniform float uReveal;
uniform float uPixelRatio;
uniform float uMotion;
uniform float uMode;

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
    float delay = 0.06 + position.y * 0.041 + offset * 0.27;
    float gather = smoothstep(delay, min(delay + 0.49, 0.98), uFormation);
    vec3 incoming = aStart;
    incoming.xz = spin(incoming.xz, gather * 2.75);
    p = mix(incoming, position, gather);
    p.y += sin(gather * 3.14159) * (0.26 + offset * 0.74);
    alpha *= 0.23 + gather * 0.68 + twinkle * 0.28;
    alpha *= 0.13 + 0.87 * smoothstep(offset * 0.28, offset * 0.28 + 0.22, uFormation);
    size *= 0.78 + 0.22 * gather + 0.16 * twinkle;
  } else if (uMode < 1.5) {
    p.y = mod(position.y + 2.0 - t * (0.15 + offset * 0.23), 10.0) - 2.0;
    p.x += sin(t * 0.27 + phase) * 0.31 + t * 0.025;
    p.x = mod(p.x + 9.0, 18.0) - 9.0;
    p.z += cos(t * 0.18 + phase) * 0.15;
    alpha *= smoothstep(-2.0, -0.5, p.y) * (1.0 - smoothstep(6.5, 8.0, p.y));
  } else if (uMode < 2.5) {
    p.xz = spin(p.xz, t * (0.047 + offset * 0.04));
    p.y += 0.028 * sin(t * 1.2 + phase);
    alpha *= (0.44 + 0.56 * smoothstep(0.02, 0.46, uFormation)) * (0.72 + twinkle * 0.45);
  } else {
    float flow = pow(0.5 + 0.5 * cos(offset * 88.0 - t * 2.0), 9.0);
    alpha *= smoothstep(offset - 0.035, offset + 0.015, uReveal) * (0.66 + flow * 0.72);
    size *= 0.86 + 0.42 * flow;
  }
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(size * uPixelRatio * 9.5 / max(1.0, -mv.z), 0.65, 40.0);
  vColor = aColor * (0.9 + 0.23 * twinkle);
  vAlpha = alpha;
}
