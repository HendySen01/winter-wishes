uniform float spread, rhythm;
uniform vec3 uTint;
uniform float uTintMix;
uniform float uBrightness;
uniform float uReveal;
uniform float uTime;
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vNormal;

void main() {
  float reveal = smoothstep(vUv.x, vUv.x + 0.026, uReveal);
  float stream = pow(0.5 + 0.5 * sin(vUv.x * 73.0 - uTime * 1.65), 8.0);
  float segment = 0.5 + 0.5 * sin(vUv.x * 53.0 + sin(vUv.x * 26.0) * 1.2);
  float facing = abs(normalize(vNormal).z);
  vec3 light = mix(vec3(0.98, 0.52, 0.46), vec3(1.0, 0.80, 0.67), segment * 0.65 + stream * 0.34);
  light = mix(light, mix(uTint * .75, mix(uTint, vec3(1.0), .42), segment), uTintMix);
  float core = smoothstep(0.22, 1.0, facing);
  gl_FragColor = vec4(light, reveal * uBrightness * uOpacity * (1. - spread) * (1. + rhythm * .26)
    * (0.18 + 0.82 * core) * (0.58 + segment * 0.25 + stream * 0.46));
}
