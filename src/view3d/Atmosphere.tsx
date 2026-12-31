import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import {
  BackSide, Color, Fog, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3, type PointLight, type Texture,
} from 'three'
import { elevations } from '../model/storeys'
import { useGraphics } from '../graphics'
import { useStore } from '../store'
import { M } from './geometry'
import { surface } from './materials'
import { daylight, time, wind } from './motion'
import type { SkyLook } from './sky'

const GLSL_NOISE = /* glsl */ `
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float value(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * value(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; }
    return s;
  }
`

function skyMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    side: BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: {
      uTop: { value: new Color() }, uHorizon: { value: new Color() }, uSun: { value: new Color() }, uSunDir: { value: new Vector3() },
      uGround: { value: new Color() }, uNight: { value: 0 }, uSunny: { value: 1 }, uTime: time,
      /** 1 khi chụp trời làm nguồn sáng: bỏ đĩa mặt trời và núi, thêm mặt đất. */
      uProbe: { value: 0 },
      /** Trong nhà ánh sáng đã dội qua tường trần nên bớt xanh và ấm hơn ngoài trời. */
      uIndoor: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uHorizon, uSun, uSunDir, uGround;
      uniform float uNight, uSunny, uTime, uProbe, uIndoor;
      varying vec3 vDir;
      ${GLSL_NOISE}
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0);
        vec3 c = mix(uHorizon, uTop, 1.0 - exp(-h * 3.6));
        float toSun = max(dot(d, uSunDir), 0.0);
        c += uSun * uSunny * (pow(toSun, 6.0) * 0.09 + pow(toSun, 60.0) * 0.22);
        if (uNight > 0.3 && h > 0.02 && uProbe < 0.5) {
          vec2 g = vec2(atan(d.z, d.x) * 70.0, asin(d.y) * 90.0);
          vec2 cell = floor(g);
          float star = step(0.988, hash(cell)) * smoothstep(0.17, 0.0, length(fract(g) - 0.5));
          c += star * max(0.0, uNight - 0.6) * 2.0 * (0.6 + 0.4 * sin(uTime * 2.0 + hash(cell + 3.0) * 40.0)) * smoothstep(0.02, 0.25, h);
        }
        c += uSun * uSunny * (1.0 - uProbe) * smoothstep(0.99955, 0.9998, toSun) * 14.0;
        vec2 p = d.xz / (h + 0.14) * 1.15 + vec2(uTime * 0.006, uTime * 0.002);
        float n = fbm(p + fbm(p * 0.7 + 3.0) * 0.5);
        float cloud = smoothstep(0.47, 0.8, n) * smoothstep(0.015, 0.2, h);
        float lit = clamp(0.62 + (n - fbm(p + uSunDir.xz * 0.22)) * 2.2, 0.0, 1.0);
        vec3 white = mix(uHorizon, vec3(1.0), 0.6) * (1.05 - 0.93 * uNight);
        c = mix(c, mix(mix(uTop, uHorizon, 0.65) * 0.86, white + uSun * uSunny * 0.08, lit), cloud * 0.88);
        if (uProbe < 0.5) {
          // Ba lớp núi xa, càng xa càng chìm vào màu chân trời.
          vec2 ring = normalize(d.xz);
          for (int i = 0; i < 3; i++) {
            float k = float(i);
            float ridge = 0.115 - k * 0.032 + (fbm(ring * (2.1 + k * 1.6) + 11.0 * k) - 0.5) * (0.17 - 0.035 * k);
            float haze = 0.8 - k * 0.17;
            vec3 rock = mix(vec3(0.05, 0.1, 0.09), uTop * 0.35, 0.5) * (1.0 - 0.8 * uNight);
            c = mix(c, mix(rock, uHorizon, haze), smoothstep(ridge + 0.0025, ridge - 0.0025, d.y));
          }
          c = mix(c, uHorizon, smoothstep(0.03, -0.01, d.y));
        } else {
          c = mix(c, uGround, smoothstep(0.02, -0.12, d.y));
          float grey = dot(c, vec3(0.3, 0.5, 0.2));
          c = mix(c, grey * vec3(1.05, 1.0, 0.93), (0.4 + 0.5 * uIndoor) * (1.0 - 0.7 * uNight));
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

const dome = new SphereGeometry(1, 48, 32)
const luminance = (c: Color) => c.r * 0.21 + c.g * 0.72 + c.b * 0.07

/** Vòm trời có mây, núi và sao; đồng thời là nguồn sáng tản và là thứ để kính, nước soi bóng. */
export function Sky({ look, direction }: { look: SkyLook; direction: Vector3 }) {
  const { gl, scene, invalidate } = useThree()
  const walking = useStore((s) => s.walking)
  const sky = useMemo(skyMaterial, [])
  const probe = useMemo(() => {
    const material = skyMaterial()
    material.uniforms.uProbe.value = 1
    material.uniforms.uTime = { value: 40 }
    const room = new Scene()
    room.add(new Mesh(dome, material))
    return { material, room }
  }, [])
  const pmrem = useMemo(() => new PMREMGenerator(gl), [gl])
  useEffect(() => () => pmrem.dispose(), [pmrem])
  useEffect(
    () => () => {
      sky.dispose()
      probe.material.dispose()
    },
    [sky, probe],
  )

  useEffect(() => {
    for (const { uniforms: u } of [sky, probe.material]) {
      u.uTop.value.set(look.top)
      u.uHorizon.value.set(look.bottom)
      u.uSun.value.set(look.sun)
      u.uSunDir.value.copy(direction)
      u.uNight.value = look.night
      u.uSunny.value = Math.min(1, look.sunPower / 2)
    }
    const horizon = new Color(look.bottom)
    // Nắng hắt từ mặt đất lên: màu đất ấm, sáng theo độ sáng của trời.
    const bounce = new Color('#c9bda2').multiplyScalar(luminance(horizon) * (0.3 + 0.12 * look.sunPower))
    probe.material.uniforms.uGround.value.copy(bounce)
    scene.fog = new Fog(horizon, 45, 330)
    probe.material.uniforms.uIndoor.value = walking ? 1 : 0
    const target = pmrem.fromScene(probe.room, 0.02, 0.1, 10)
    scene.environment = target.texture as Texture
    invalidate()
    return () => {
      scene.environment = null
      scene.fog = null
      target.dispose()
    }
  }, [look, direction, walking, sky, probe, pmrem, scene, invalidate])

  useEffect(() => {
    // Trong nhà kín trần chỉ còn ánh sáng tản, mắt người vào nhà cũng tự quen dần với chỗ tối.
    scene.environmentIntensity = look.ambient * (walking ? 1.35 : 1)
    daylight.value = 1 - look.night
    surface('glow').emissiveIntensity = 0.5 + look.night * 2.2
    invalidate()
  }, [scene, look, walking, invalidate])

  return <mesh geometry={dome} material={sky} renderOrder={-10} frustumCulled={false} raycast={() => null} />
}

/* ---------- Đèn trong nhà ---------- */

const LAMPS: Record<string, { up: (h: number) => number; power: number; color: string; day: number }> = {
  lamp: { up: (h) => h - 180, power: 5, color: '#ffcf8f', day: 0.25 },
  chandelier: { up: (h) => h * 0.45, power: 11, color: '#ffd49a', day: 0.25 },
  fan: { up: () => -20, power: 6, color: '#ffe0b5', day: 0.15 },
  lantern: { up: (h) => h * 0.67, power: 2.4, color: '#ffc27a', day: 0 },
  fireplace: { up: () => 420, power: 3.2, color: '#ff9a55', day: 0.45 },
}
/** Số đèn luôn cố định, vì đổi số đèn thì mọi vật liệu phải dịch lại. */
const SLOTS = [0, 1, 2, 3]

export function Lamps({ look }: { look: SkyLook }) {
  const project = useStore((s) => s.project)
  const all = useMemo(() => {
    const heights = elevations(project)
    return project.floors.flatMap((plan, i) =>
      plan.furniture.flatMap((f) => {
        const lamp = LAMPS[f.type]
        if (!lamp) return []
        const front = f.type === 'fireplace' ? f.d / 2 + 320 : 0
        const a = (f.angle * Math.PI) / 180
        return [{ ...lamp, fire: f.type === 'fireplace', at: new Vector3((f.x - Math.sin(a) * front) * M, (heights[i] + f.z + lamp.up(f.h)) * M, (f.y + Math.cos(a) * front) * M) }]
      }),
    )
  }, [project])
  const lights = useRef<(PointLight | null)[]>([])
  useFrame(({ camera, controls }) => {
    const { walking } = useStore.getState()
    const eye = walking ? camera.position : ((controls as { target?: Vector3 } | null)?.target ?? camera.position)
    const near = all.map((l) => ({ l, d: l.at.distanceToSquared(eye) })).sort((a, b) => a.d - b.d)
    SLOTS.forEach((i) => {
      const light = lights.current[i]
      if (!light) return
      const l = near[i]?.l
      light.intensity = 0
      if (!l) return
      light.position.copy(l.at)
      light.color.set(l.color)
      const t = time.value * 9 + l.at.x * 7
      const flicker = l.fire ? 0.82 + 0.1 * Math.sin(t) + 0.08 * Math.sin(t * 2.3 + 1) : 1
      light.intensity = l.power * flicker * Math.max(look.night, walking ? l.day : 0)
    })
  })
  return SLOTS.map((i) => <pointLight key={i} ref={(l) => void (lights.current[i] = l)} intensity={0} distance={8} decay={2} />)
}

/* ---------- Đồng hồ ---------- */

const TICK = 1000 / 30

/** Khi bật chuyển động thì vẽ lại đều đặn; tắt thì chỉ vẽ khi có gì thay đổi. */
export function Clock() {
  const motion = useGraphics((s) => s.motion)
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => {
    wind.value = motion ? 1 : 0.0001
    invalidate()
    if (!motion) return
    const timer = setInterval(() => document.hidden || invalidate(), TICK)
    return () => clearInterval(timer)
  }, [motion, invalidate])
  useFrame((_, delta) => {
    if (motion) time.value += Math.min(delta, 0.1)
  }, -2)
  return null
}
