uniform float uIntensity;
varying vec3 vNormal;

void main() {
  vec3 normal = normalize(vNormal);
  float facing = max(dot(normal, vec3(-0.27, 0.42, 0.86)), 0.0);
  gl_FragColor = vec4(mix(vec3(1.0, 0.53, 0.18), vec3(1.0, 0.93, 0.71), facing), uIntensity);
}
