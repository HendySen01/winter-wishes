uniform float uMode;
varying vec3 vColor;
varying float vAlpha;

void main() {
  vec2 p = gl_PointCoord - 0.5;
  float distanceToCenter = length(p) * 2.0;
  float halo = exp(-distanceToCenter * distanceToCenter * 4.2) * (1.0 - smoothstep(0.65, 1.0, distanceToCenter));
  float core = exp(-distanceToCenter * distanceToCenter * 19.0);
  float light = halo * 0.50 + core * 0.82;
  if (uMode > 0.5 && uMode < 1.5) light = halo * 0.75 + core * 0.17;
  gl_FragColor = vec4(vColor, light * vAlpha);
}
