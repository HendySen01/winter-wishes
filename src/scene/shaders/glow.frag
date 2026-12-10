uniform float uIntensity;
varying vec2 vUv;

void main() {
  vec2 p = vUv - 0.5;
  float r = length(p);
  float halo = exp(-r * 10.0) * (1.0 - smoothstep(0.26, 0.5, r));
  vec2 diamond = abs(p);
  float rays = exp(-diamond.x * 97.0 - diamond.y * 9.6) +
      exp(-diamond.y * 112.0 - diamond.x * 12.0);
  vec2 diagonal = vec2(p.x + p.y, p.x - p.y) * 0.7071;
  rays += 0.22 * exp(-abs(diagonal.x) * 113.0 - abs(diagonal.y) * 12.0);
  rays += 0.22 * exp(-abs(diagonal.y) * 113.0 - abs(diagonal.x) * 12.0);
  rays *= 1.0 - smoothstep(0.31, 0.5, r);
  gl_FragColor = vec4(1.0, 0.63 + 0.28 * rays, 0.26 + 0.39 * rays,
      uIntensity * (halo * 0.49 + rays * 0.51 + exp(-r * r * 520.0) * 0.27));
}
