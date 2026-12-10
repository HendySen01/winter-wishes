uniform vec3 uTint;
uniform float uTintMix;
uniform float uIntensity;
varying vec3 vNormal;
varying vec2 vUv;

void main() {
  vec3 normal = normalize(vNormal);
  float facing = max(dot(normal, vec3(-0.27, 0.42, 0.86)), 0.0);
  float glint = smoothstep(0.0, 0.25, vUv.y + vUv.x * 0.38);
  vec3 color = mix(vec3(1.0, 0.62, 0.29), vec3(1.0, 0.90, 0.67), facing * 0.65 + glint * 0.35);
  color = mix(color, mix(uTint * .78, mix(uTint, vec3(1.), .45), facing), uTintMix);
  gl_FragColor = vec4(color, uIntensity * (0.40 + facing * 0.48));
}
