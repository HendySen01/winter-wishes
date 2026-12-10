uniform vec3 uTint;
uniform float uTintMix;
varying vec3 vNormal;
varying vec3 vPigment;

void main() {
  vec3 n = normalize(vNormal);
  vec3 key = normalize(vec3(-0.4, 0.52, 1.0));
  float light = max(dot(n, key), 0.0);
  float highlight = pow(light, 33.0);
  float rim = pow(1.0 - max(n.z, 0.0), 2.1);
  vec3 themed = mix(uTint * .70, mix(uTint, vec3(1.), .20), vPigment.r);
  vec3 color = mix(vPigment, themed, uTintMix) * (0.25 + 0.62 * light + rim * 0.35);
  color += mix(vec3(1.0, 0.78, 0.55), mix(uTint, vec3(1.), .55), uTintMix) * highlight * 0.72;
  color += vec3(0.38, 0.14, 0.1) * pow(max(dot(n, normalize(vec3(0.8, -0.4, 0.6))), 0.0), 9.0);
  gl_FragColor = vec4(color, 1.0);
}
