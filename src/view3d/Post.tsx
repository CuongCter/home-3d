import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  DepthTexture, HalfFloatType, LinearFilter, Matrix4, NoBlending, ShaderMaterial, UnsignedIntType, Vector2, WebGLRenderTarget,
  type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { useGraphics } from '../graphics'

const VERTEX = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`
const shader = (fragmentShader: string, uniforms: Record<string, unknown>, toneMapped = false) =>
  new ShaderMaterial({
    vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped,
    uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])),
  })

const DEPTH = /* glsl */ `
  uniform sampler2D tDepth;
  uniform vec2 uClip;
  float distanceAt(vec2 uv) {
    float z = texture2D(tDepth, uv).x * 2.0 - 1.0;
    return 2.0 * uClip.x * uClip.y / (uClip.y + uClip.x - z * (uClip.y - uClip.x));
  }
`

/** Bóng tiếp xúc: chỗ góc tường, gầm bàn, khe tủ tối đi vì ánh sáng tản khó lọt vào. */
const occlusion = () => shader(/* glsl */ `
  varying vec2 vUv;
  uniform vec2 uTexel;
  uniform vec2 uSlope;
  uniform float uScale;
  ${DEPTH}
  vec3 viewAt(vec2 uv) { return vec3((uv * 2.0 - 1.0) * uSlope, -1.0) * distanceAt(uv); }
  void main() {
    vec3 p = viewAt(vUv);
    if (-p.z > 90.0) { gl_FragColor = vec4(1.0); return; }
    // Chọn phía có độ sâu gần hơn để pháp tuyến không bị lem ở mép vật.
    vec3 r = viewAt(vUv + vec2(uTexel.x, 0.0)) - p, l = p - viewAt(vUv - vec2(uTexel.x, 0.0));
    vec3 u = viewAt(vUv + vec2(0.0, uTexel.y)) - p, d = p - viewAt(vUv - vec2(0.0, uTexel.y));
    vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
    float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
    float sum = 0.0;
    const float RADIUS = 0.55;
    float reach = min(RADIUS * uScale / -p.z, 0.22);
    float bias = 0.012 - p.z * 0.0018;
    for (int i = 0; i < 14; i++) {
      float k = (float(i) + 0.5) / 14.0;
      float a = spin + k * 6.2831853 * 5.0;
      vec2 off = vec2(cos(a), sin(a)) * reach * k * k;
      off.x *= uSlope.y / uSlope.x;
      vec3 v = viewAt(vUv + off) - p;
      float vv = dot(v, v);
      float f = max(RADIUS * RADIUS - vv, 0.0) / (RADIUS * RADIUS);
      sum += f * f * max(dot(v, n) - bias, 0.0) / (sqrt(vv) + 0.02);
    }
    float ao = clamp(1.0 - sum * 2.6 / 14.0 * 1.25, 0.0, 1.0);
    gl_FragColor = vec4(mix(ao, 1.0, smoothstep(40.0, 90.0, -p.z)), 0.0, 0.0, 1.0);
  }`, { tDepth: null, uTexel: new Vector2(), uSlope: new Vector2(), uScale: 1, uClip: new Vector2() })

const smoothing = () => shader(/* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap;
  uniform vec2 uStep;
  ${DEPTH}
  void main() {
    float z = distanceAt(vUv), sum = 0.0, total = 0.0;
    for (int i = -4; i <= 4; i++) {
      vec2 uv = vUv + uStep * float(i);
      float w = exp(-float(i * i) * 0.09) * max(0.0, 1.0 - abs(distanceAt(uv) - z) / (0.05 + z * 0.012));
      sum += texture2D(tMap, uv).r * w;
      total += w;
    }
    gl_FragColor = vec4(sum / max(total, 0.0001), 0.0, 0.0, 1.0);
  }`, { tMap: null, tDepth: null, uStep: new Vector2(), uClip: new Vector2() })

/** Chỗ chói (đèn, nắng trên nước) loang ra một quầng nhẹ như qua ống kính. */
const glare = () => shader(/* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap;
  uniform vec2 uStep;
  uniform float uKeep;
  void main() {
    vec3 sum = vec3(0.0);
    float total = 0.0;
    for (int i = -6; i <= 6; i++) {
      float w = exp(-float(i * i) * 0.07);
      vec3 c = min(texture2D(tMap, vUv + uStep * float(i)).rgb, vec3(8.0));
      sum += (uKeep > 0.5 ? c : c * smoothstep(1.1, 2.2, max(c.r, max(c.g, c.b)))) * w;
      total += w;
    }
    gl_FragColor = vec4(sum / total, 1.0);
  }`, { tMap: null, uStep: new Vector2(), uKeep: 0 })

const finish = () => shader(/* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap, tAo, tGlare;
  void main() {
    vec3 c = texture2D(tMap, vUv).rgb;
    float ao = texture2D(tAo, vUv).r;
    // Bóng trong khe hơi ấm chứ không đen kịt.
    c *= mix(vec3(ao), vec3(1.0), (1.0 - ao) * vec3(0.16, 0.1, 0.06));
    c += texture2D(tGlare, vUv).rgb * 0.3;
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`, { tMap: null, tAo: null, tGlare: null }, true)

class Pipeline {
  private scene = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(1, 1, UnsignedIntType) })
  private ao = [0, 1].map(() => new WebGLRenderTarget(1, 1, { depthBuffer: false, minFilter: LinearFilter }))
  private glow = [0, 1].map(() => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false }))
  private passes = { ao: occlusion(), soft: smoothing(), glare: glare(), finish: finish() }
  private quad = new FullScreenQuad()
  private size = new Vector2()
  private inverse = new Matrix4()

  private pass(gl: WebGLRenderer, material: ShaderMaterial, to: WebGLRenderTarget | null) {
    this.quad.material = material
    gl.setRenderTarget(to)
    this.quad.render(gl)
  }

  render(gl: WebGLRenderer, scene: Scene, camera: PerspectiveCamera) {
    const { x: w, y: h } = gl.getDrawingBufferSize(this.size)
    const [hw, hh, qw, qh] = [w >> 1, h >> 1, w >> 2, h >> 2].map((n) => Math.max(1, n))
    if (this.scene.width !== w || this.scene.height !== h) {
      this.scene.setSize(w, h)
      this.ao.forEach((t) => t.setSize(hw, hh))
      this.glow.forEach((t) => t.setSize(qw, qh))
    }
    const { ao, soft, glare: spread, finish: end } = this.passes
    gl.setRenderTarget(this.scene)
    gl.render(scene, camera)

    this.inverse.copy(camera.projectionMatrixInverse)
    for (const m of [ao, soft]) {
      m.uniforms.tDepth.value = this.scene.depthTexture
      m.uniforms.uClip.value.set(camera.near, camera.far)
    }
    ao.uniforms.uSlope.value.set(this.inverse.elements[0], this.inverse.elements[5])
    ao.uniforms.uScale.value = 0.5 / this.inverse.elements[5]
    ao.uniforms.uTexel.value.set(1 / hw, 1 / hh)
    this.pass(gl, ao, this.ao[0])
    soft.uniforms.tMap.value = this.ao[0].texture
    soft.uniforms.uStep.value.set(1 / hw, 0)
    this.pass(gl, soft, this.ao[1])
    soft.uniforms.tMap.value = this.ao[1].texture
    soft.uniforms.uStep.value.set(0, 1 / hh)
    this.pass(gl, soft, this.ao[0])

    // Bước nhòe tính theo chiều cao khung, nên ảnh xuất to vẫn có quầng sáng như trên màn hình.
    const step = 0.0032
    spread.uniforms.tMap.value = this.scene.texture
    spread.uniforms.uKeep.value = 0
    spread.uniforms.uStep.value.set((step * h) / w, 0)
    this.pass(gl, spread, this.glow[0])
    spread.uniforms.tMap.value = this.glow[0].texture
    spread.uniforms.uKeep.value = 1
    spread.uniforms.uStep.value.set(0, step)
    this.pass(gl, spread, this.glow[1])

    end.uniforms.tMap.value = this.scene.texture
    end.uniforms.tAo.value = this.ao[0].texture
    end.uniforms.tGlare.value = this.glow[1].texture
    this.pass(gl, end, null)
  }

  dispose() {
    this.scene.depthTexture?.dispose()
    for (const t of [this.scene, ...this.ao, ...this.glow]) t.dispose()
    for (const m of Object.values(this.passes)) m.dispose()
    this.quad.dispose()
  }
}

/** Máy vẽ chậm hơn mức này trong nhiều khung liền thì giảm độ nét, để thao tác luôn mượt. */
const SLOW = 1 / 19

/** Thay bước vẽ mặc định của khung 3D. */
export function Post() {
  const rich = useGraphics((s) => s.rich)
  const setDpr = useThree((s) => s.setDpr)
  const pipeline = useMemo(() => (rich ? new Pipeline() : null), [rich])
  useEffect(() => () => pipeline?.dispose(), [pipeline])
  const pace = useRef({ slow: 0, last: 0 })

  useFrame(({ gl, scene, camera, viewport }, delta) => {
    if (pipeline) pipeline.render(gl, scene, camera as PerspectiveCamera)
    else {
      gl.setRenderTarget(null)
      gl.render(scene, camera)
    }
    // Khung hình cách nhau quá xa là do đang nghỉ, không phải do máy chậm.
    const p = pace.current
    if (delta > 0.4) return
    p.slow = delta > SLOW ? p.slow + 1 : Math.max(0, p.slow - 2)
    if (p.slow > 45 && viewport.dpr > 1) {
      p.slow = 0
      setDpr(Math.max(1, viewport.dpr * 0.75))
    }
  }, 1)
  return null
}
