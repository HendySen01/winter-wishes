uniform float uWidth;
attribute vec3 aTubeCenter;
varying vec2 vUv;
varying vec3 vNormal;

void main() {
  vUv = uv;
  vNormal = normalize(normalMatrix * normal);
  float width = 0.88 + 0.17 * sin(uv.x * 97.0) + 0.12 * sin(uv.x * 32.0 + 1.3);
  width *= mix(1.025, 0.66, uv.x);
  vec3 shaped = mix(aTubeCenter, position, width * uWidth);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(shaped, 1.0);
}
