varying vec3 vNormal;
varying vec3 vPigment;
varying float vHeight;
uniform float uReveal;

void main() {
  vNormal = normalize(normalMatrix * mat3(instanceMatrix) * normal);
  vPigment = instanceColor;
  vHeight = instanceMatrix[3].y;
  float delay = vHeight * 0.13;
  float scale = smoothstep(delay, delay + 0.38, uReveal);
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position * scale, 1.0);
}
