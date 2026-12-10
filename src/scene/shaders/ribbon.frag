uniform float uReveal;
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vNormal;

void main() {
  float reveal = smoothstep(vUv.x, vUv.x + 0.026, uReveal);
  float flow = pow(0.5 + 0.5 * sin(vUv.x * 73.0 - uTime * 1.8), 8.0);
  float edge = clamp(abs(normalize(vNormal).z), 0.0, 1.0);
  gl_FragColor = vec4(vec3(1.0, 0.65 + flow * 0.17, 0.36 + flow * 0.30),
      reveal * uOpacity * (0.33 + 0.67 * edge) * (0.76 + flow * 0.28));
}
