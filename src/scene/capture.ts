import {
  Color,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderer,
} from 'three'
import { themes } from '../draft/model'
import type { TreeRenderer } from './treeRenderer'

export function dimensions(
  w: number,
  h: number,
  edge: number,
  limit: number,
  compact: boolean,
) {
  if (!(w > 0 && h > 0 && edge > 0 && limit > 0))
    throw new Error('Invalid capture dimensions')
  const scale = Math.min(
    Math.min(edge, limit, compact ? 1920 : 2560) / Math.max(w, h),
    Math.sqrt((compact ? 2100000 : 4200000) / (w * h)),
  )
  return {
    width: Math.max(1, Math.floor(w * scale)),
    height: Math.max(1, Math.floor(h * scale)),
  }
}

// Match .experience's four CSS ellipses in display RGB.
function background(ambient: string) {
  const mesh = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: {
        ambient: { value: new Color(ambient).convertLinearToSRGB() },
      },
      vertexShader: `varying vec2 p;
     void main(){p=vec2(uv.x,1.-uv.y);gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `varying vec2 p;
     uniform vec3 ambient;
     float ellipse(vec2 center,vec2 radius){return length((p-center)/radius);}
     void main(){
       float r=ellipse(vec2(.50,.61),vec2(.65,.69));
       vec3 night=mix(ambient,vec3(11.,8.,13.)/255.,min(1.,r/.62));
       night=mix(night,vec3(8.,6.,9.)/255.,clamp((r-.62)/.38,0.,1.));
       night=mix(night,vec3(105.,55.,34.)/255.,.15*max(0.,1.-ellipse(vec2(.5,.8),vec2(.39,.19))));
       night=mix(night,vec3(122.,70.,51.)/255.,.1*max(0.,1.-ellipse(vec2(.5,.86),vec2(.55,.14))));
       night=mix(night,vec3(102.,77.,105.)/255.,.09*max(0.,1.-ellipse(vec2(.51,.46),vec2(.22,.39))/.85));
       gl_FragColor=vec4(night,1.);
     }`,
    }),
  )
  mesh.renderOrder = -1000
  mesh.frustumCulled = false
  return mesh
}

export async function captureScene(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: PerspectiveCamera,
  tree: TreeRenderer,
  w: number,
  h: number,
  edge: number,
  limit: number,
) {
  const compact =
    matchMedia('(pointer: coarse)').matches ||
    ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <=
      4
  const { width, height } = dimensions(w, h, edge, limit, compact)
  const gl = renderer.getContext()
  const previous = renderer.getRenderTarget()
  const pixels = new Uint8Array(width * height * 4)
  const target = new WebGLRenderTarget(width, height)
  const onShaderError = renderer.debug.onShaderError
  let linkFailed = false
  const sky = background(themes[tree.settings.theme].ambient)
  try {
    // A failed export program must not mark the live scene as broken.
    renderer.debug.onShaderError = () => {
      linkFailed = true
    }
    renderer.setRenderTarget(target)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error('Incomplete target')
    tree.resize(height / h, h)
    scene.add(sky)
    renderer.render(scene, camera)
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels)
    if (
      linkFailed ||
      gl.isContextLost() ||
      gl.getError() !== gl.NO_ERROR ||
      pixels[3] !== 255
    )
      throw new Error('Readback failed')
  } finally {
    renderer.debug.onShaderError = onShaderError
    scene.remove(sky)
    tree.resize(renderer.getPixelRatio(), h)
    renderer.setRenderTarget(previous)
    target.dispose()
    sky.geometry.dispose()
    sky.material.dispose()
  }

  const canvas = document.createElement('canvas')
  try {
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    const stride = width * 4
    const row = new Uint8Array(stride)
    for (
      let top = 0, bottom = pixels.length - stride;
      top < bottom;
      top += stride, bottom -= stride
    ) {
      row.set(pixels.subarray(top, top + stride))
      pixels.copyWithin(top, bottom, bottom + stride)
      pixels.set(row, bottom)
    }
    ctx.putImageData(
      new ImageData(new Uint8ClampedArray(pixels.buffer), width, height),
      0,
      0,
    )
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/png'),
    )
    if (!blob?.size || blob.type !== 'image/png')
      throw new Error('PNG encoding failed')
    return { blob, width, height }
  } finally {
    canvas.width = canvas.height = 1
  }
}
