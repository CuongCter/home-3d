import { OrbitControls } from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { MathUtils, NeutralToneMapping, Vector3, type DirectionalLight, type PerspectiveCamera } from 'three'
import { setGraphics, useGraphics } from '../graphics'
import { registerCapture } from '../export/modelCapture'
import { canvasToPng } from '../export/rasterize'
import { clearHeight, elevations, isEmptyProject } from '../model/storeys'
import { houseTop, isPitched, roofShape } from '../model/roof'
import { dayNumber, DEFAULT_SITE, planDirection, sunPosition } from '../model/sun'
import type { Plan } from '../model/types'
import { usePlan, useStore, type FloorsShown, type WallMode } from '../store'
import { floorOf } from '../editor/floors'
import { derive } from '../model/plan'
import { Clock, Lamps, Sky } from './Atmosphere'
import { M } from './geometry'
import { House } from './House'
import { Landscape } from './Landscape'
import { loadFloors } from './materials'
import { aim, eye } from './motion'
import { Post } from './Post'
import { DAYLIGHT, skyAt } from './sky'
import { SunPanel } from './SunPanel'
import { startWalk, stopWalk, WalkPad, WalkRig } from './Walk'

const WALL_MODES: { id: WallMode; label: string; title: string }[] = [
  { id: 'auto', label: 'Tự ẩn tường', title: 'Ẩn những tường ngoài đang che khuất bên trong' },
  { id: 'cut', label: 'Cắt ngang', title: 'Cắt mọi bức tường ở độ cao 1,2 m' },
  { id: 'full', label: 'Đủ cao', title: 'Giữ nguyên mọi bức tường và mái dốc' },
]

const FLOORS_SHOWN: { id: FloorsShown; label: string; title: string }[] = [
  { id: 'active', label: 'Tới tầng này', title: 'Bỏ các tầng phía trên để nhìn vào tầng đang vẽ' },
  { id: 'all', label: 'Cả nhà', title: 'Hiện đủ mọi tầng' },
]

/** Màu trời và nắng cho giờ đang xem. */
function useSky() {
  const sun = useStore((s) => s.sun)
  const site = useStore((s) => s.project.site) ?? DEFAULT_SITE
  return useMemo(() => {
    if (!sun.on) return { look: DAYLIGHT, direction: new Vector3(-0.62, 1.45, 0.92).normalize() }
    const { altitude, azimuth } = sunPosition(site.city, dayNumber(sun.day), sun.minutes)
    const flat = planDirection(site.north, azimuth)
    // Dưới chân trời thì nắng đã tắt, chỉ cần một hướng hợp lệ cho đèn.
    const rise = MathUtils.degToRad(Math.max(altitude, 1))
    return {
      look: skyAt(altitude),
      direction: new Vector3(flat.x * Math.cos(rise), Math.sin(rise), flat.y * Math.cos(rise)),
    }
  }, [sun, site])
}

export default function View3D() {
  const { wallMode, viewMode, floorsShown, walking, sun } = useStore()
  const empty = useStore((s) => isEmptyProject(s.project))
  const storeys = useStore((s) => s.project.floors.length)
  const floorName = usePlan().name
  const { look } = useSky()
  const [picturing, setPicturing] = useState(false)
  // Rời phần 3D thì thôi đi dạo, để phím tắt của mặt bằng hoạt động lại.
  useEffect(() => stopWalk, [])

  if (empty)
    return (
      <div className="view3d view3d-message">
        <p>Vẽ tường ở mặt bằng, căn nhà sẽ dựng lên ở đây.</p>
        {viewMode === 'model' && (
          <button className="button" onClick={() => useStore.getState().setTool('wall')}>Vẽ mặt bằng</button>
        )}
      </div>
    )
  return (
    <div
      className={`view3d ${walking ? 'walking' : ''}`}
      role="application"
      aria-label="Mô hình 3D"
      style={{ '--sky-top': look.top, '--sky-bottom': look.bottom } as React.CSSProperties}
    >
      <GraphicsGuard>
        <Canvas
          onCreated={({ gl }) => {
            gl.toneMapping = NeutralToneMapping
            gl.toneMappingExposure = 1
          }}
          shadows="percentage"
          frameloop="demand"
          dpr={[1, 2]}
          camera={{ fov: 38, near: 0.1, far: 900 }}
          onPointerMissed={(e) => {
            const s = useStore.getState()
            if (e.type === 'click' && !s.placing && !s.walking) s.select(null)
          }}
        >
          <Clock />
          <Lighting />
          <House />
          <Post />
          {walking ? <WalkRig /> : <CameraRig />}
          <CaptureBridge />
        </Canvas>
      </GraphicsGuard>
      {sun.on && <SunPanel />}
      <div className="view3d-dock">
        {picturing && <PicturePanel onClose={() => setPicturing(false)} />}
        <div className="view3d-controls">
          {walking ? (
            <>
              <p className="walk-hint">{floorName}. Kéo để nhìn quanh, phím W A S D hoặc mũi tên để đi, giữ Shift để đi nhanh.</p>
              <WalkPad />
            </>
          ) : (
            <>
              {storeys > 1 && (
                <div className="segments" role="group" aria-label="Các tầng hiện ra">
                  {FLOORS_SHOWN.map((m) => (
                    <button
                      key={m.id}
                      title={m.title}
                      aria-pressed={floorsShown === m.id}
                      onClick={() => {
                        useStore.setState({ floorsShown: m.id })
                        useStore.getState().fitModel()
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              )}
              <div className="segments" role="group" aria-label="Cách hiện tường">
                {WALL_MODES.map((m) => (
                  <button key={m.id} title={m.title} aria-pressed={wallMode === m.id} onClick={() => useStore.setState({ wallMode: m.id })}>
                    {m.label}
                  </button>
                ))}
              </div>
              <button className="button" title="Vừa khung nhìn (F)" onClick={() => useStore.getState().fitModel()}>Vừa khung</button>
            </>
          )}
          <button className="button" aria-pressed={sun.on} title="Xem nắng và ánh đèn trong nhà theo giờ" onClick={() => useStore.setState({ sun: { ...sun, on: !sun.on } })}>
            Nắng
          </button>
          <button className="button" aria-expanded={picturing} aria-pressed={picturing} title="Chuyển động và độ chi tiết của hình 3D" onClick={() => setPicturing(!picturing)}>
            Hình ảnh
          </button>
          <button className="button" onClick={walking ? stopWalk : startWalk} title={walking ? 'Esc' : 'Bước vào nhà và nhìn ngang tầm mắt'}>
            {walking ? 'Ra khỏi nhà' : 'Đi dạo'}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Bật tắt những thứ làm hình đẹp hơn nhưng tốn máy hơn. */
function PicturePanel({ onClose }: { onClose: () => void }) {
  const { motion, rich } = useGraphics()
  return (
    <div className="picture-panel" role="group" aria-label="Hình ảnh" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <label>
        <input type="checkbox" checked={motion} onChange={(e) => setGraphics({ motion: e.target.checked })} />
        <span>Chuyển động<small>Gió lay cây cỏ, mặt nước, mây, cá, lửa và quạt</small></span>
      </label>
      <label>
        <input type="checkbox" checked={rich} onChange={(e) => setGraphics({ rich: e.target.checked })} />
        <span>Chi tiết cao<small>Bóng ở góc khuất, quầng sáng và cỏ rậm. Tắt đi nếu máy chạy chậm</small></span>
      </label>
    </div>
  )
}

/** Nhìn từ trên xuống để thấy các phòng; khi nhà đã kín mái thì hạ thấp để thấy mặt tiền. */
const FROM_ABOVE = new Vector3(0.5, 0.95, 0.8).normalize()
const FROM_STREET = new Vector3(0.52, 0.5, 1).normalize()

/** Lùi máy quay ra vừa đủ để cả khối nhà nằm gọn trong khung, dù khung rộng hay hẹp. */
function frameHouse(camera: PerspectiveCamera, target: Vector3, aspect: number) {
  const { project, floor, floorsShown, wallMode } = useStore.getState()
  const heights = elevations(project)
  const last = floorsShown === 'all' ? project.floors.length - 1 : Math.min(floor, project.floors.length - 1)
  const corners = project.floors.slice(0, last + 1).flatMap((f, i) =>
    Object.values(f.points).flatMap((p) => [heights[i], heights[i] + clearHeight(f)].map((h) => new Vector3(p.x * M, h * M, p.y * M))),
  )
  // Mái dốc chỉ hiện khi xem đủ cao; khi đó cả nóc và diềm mái đều phải nằm trong khung.
  if (wallMode === 'full' && isPitched(project))
    project.floors.slice(0, last + 1).forEach((f, i) => {
      if (floorsShown !== 'all' && i === last && last > 0) return
      for (const face of roofShape(f, project.floors[i + 1], project.roof).faces)
        for (const p of face.poly) corners.push(new Vector3(p.x * M, (heights[i] + face.at + face.gx * p.x + face.gy * p.y) * M, p.y * M))
    })
  const { x, z } = extent(project.floors)
  const tallest = Math.max(...corners.map((c) => c.y))
  // Nhà một tầng nhìn xuống sàn; nhà nhiều tầng nhìn vào khoảng giữa.
  target.set(x, last ? tallest * 0.45 : tallest * 0.3, z)

  const tan = Math.tan(MathUtils.degToRad(camera.fov / 2)) * 0.8
  const closed = wallMode === 'full' && (isPitched(project) || floorsShown === 'all')
  const direction = closed ? FROM_STREET : FROM_ABOVE
  const forward = direction.clone().negate()
  const right = new Vector3().crossVectors(forward, new Vector3(0, 1, 0)).normalize()
  const up = new Vector3().crossVectors(right, forward)
  let distance = 4
  for (const c of corners) {
    const v = c.sub(target)
    const reach = Math.max(Math.abs(v.dot(up)) / tan, Math.abs(v.dot(right)) / (tan * aspect))
    distance = Math.max(distance, reach - v.dot(forward))
  }
  // Nhích cảnh lên một chút vì mép dưới khung có hàng nút.
  target.addScaledVector(up, -distance * tan * 0.12)
  camera.position.copy(direction).multiplyScalar(distance).add(target)
}

/** Tâm và bán kính vòng tròn bao quanh nhà, tính bằng mét. */
function extent(floors: Plan[]) {
  const pts = floors.flatMap((f) => Object.values(f.points))
  const xs = pts.map((p) => p.x * M)
  const ys = pts.map((p) => p.y * M)
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  return { x: (x0 + x1) / 2, z: (y0 + y1) / 2, radius: Math.max(2, Math.hypot(x1 - x0, y1 - y0) / 2) }
}

function Lighting() {
  const project = useStore((s) => s.project)
  const { floors } = project
  const { look, direction } = useSky()
  const walking = useStore((s) => s.walking)
  const { x, z, radius } = useMemo(() => extent(floors), [floors])
  const middle = useMemo(() => (houseTop(project) * M) / 2, [project])
  const sun = useRef<DirectionalLight>(null)
  const reach = Math.hypot(radius, middle) + 1.5
  useFrame(({ camera, controls }) => {
    eye.value.copy(camera.position)
    const target = (controls as Controls | null)?.target
    if (walking || !target) aim.value.w = 0
    else aim.value.set(target.x, target.y, target.z, radius)
  }, -0.5)
  useEffect(() => {
    const light = sun.current!
    light.target.position.set(x, middle, z)
    light.target.updateMatrixWorld()
    light.shadow.camera.updateProjectionMatrix()
  }, [x, z, middle, reach])
  return (
    <>
      <Sky look={look} direction={direction} />
      <Lamps look={look} />
      <Landscape night={look.night} />
      <directionalLight
        ref={sun}
        color={look.sun}
        intensity={look.sunPower}
        position={[x + direction.x * reach * 2, middle + direction.y * reach * 2, z + direction.z * reach * 2]}
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-camera-left={-reach}
        shadow-camera-right={reach}
        shadow-camera-top={reach}
        shadow-camera-bottom={-reach}
        shadow-camera-near={0.1}
        // Nắng xiên đổ bóng rất dài nên phải nhìn xa hơn căn nhà nhiều.
        shadow-camera-far={reach * 24}
        shadow-normalBias={0.03}
        shadow-radius={3}
      />
    </>
  )
}

interface Controls {
  target: Vector3
  update: () => void
}

/** Góc nhìn gần nhất, để đóng mở phần 3D không làm mất vị trí đang xem. */
let lastPose: { project: string; floor: number; position: Vector3; target: Vector3; aspect: number } | null = null

/** Khung hẹp lại thì lùi ra, rộng ra thì tiến vào, để phần đang xem không bị cắt mép. */
function adaptToAspect(camera: PerspectiveCamera, target: Vector3, from: number, to: number) {
  camera.position.sub(target).multiplyScalar(Math.min(1, from) / Math.min(1, to)).add(target)
}

function CameraRig() {
  const projectId = useStore((s) => s.project.id)
  const floor = useStore((s) => s.floor)
  const fitCount = useStore((s) => s.modelFit)
  const controls = useThree((s) => s.controls) as Controls | null
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const get = useThree((s) => s.get)
  const aspect = useThree((s) => s.size.width / s.size.height)
  const seenFit = useRef(fitCount)
  const framedAspect = useRef<number | null>(null)
  const seenFloor = useRef(floor)

  useEffect(() => {
    if (!controls) return
    const { size } = get()
    const now = size.width / size.height
    if (lastPose?.project === projectId && seenFit.current === fitCount) {
      camera.position.copy(lastPose.position)
      controls.target.copy(lastPose.target)
      seenFloor.current = lastPose.floor
      adaptToAspect(camera, controls.target, lastPose.aspect, now)
    } else {
      frameHouse(camera, controls.target, now)
      seenFloor.current = useStore.getState().floor
    }
    framedAspect.current = now
    seenFit.current = fitCount
    controls.update()
    get().invalidate()
  }, [controls, projectId, fitCount, camera, get])

  // Chuyển tầng thì nâng hạ máy quay theo, giữ nguyên góc nhìn.
  useEffect(() => {
    const { project, floorsShown } = useStore.getState()
    const heights = elevations(project)
    const from = heights[Math.min(seenFloor.current, heights.length - 1)]
    const shift = (heights[Math.min(floor, heights.length - 1)] - from) * M
    seenFloor.current = floor
    if (!controls || !shift || floorsShown === 'all') return
    camera.position.y += shift
    controls.target.y += shift
    controls.update()
    get().invalidate()
  }, [floor, controls, camera, get])

  useEffect(() => {
    if (!controls || framedAspect.current === null || framedAspect.current === aspect) return
    adaptToAspect(camera, controls.target, framedAspect.current, aspect)
    framedAspect.current = aspect
    controls.update()
    get().invalidate()
  }, [aspect, controls, camera, get])

  return (
    <OrbitControls
      makeDefault
      maxPolarAngle={1.52}
      minDistance={1.5}
      maxDistance={150}
      onChange={() => {
        if (!controls) return
        lastPose = {
          project: useStore.getState().project.id,
          floor: seenFloor.current,
          position: camera.position.clone(),
          target: controls.target.clone(),
          aspect: framedAspect.current ?? 1,
        }
      }}
    />
  )
}

const MAX_SIDE = 4096

/** Vẽ lại cảnh ở độ phân giải cao, không kèm khung chọn màu cam. */
function CaptureBridge() {
  const controls = useThree((s) => s.controls)
  const walking = useStore((s) => s.walking)
  const get = useThree((s) => s.get)
  useEffect(() => {
    if (!controls && !walking) return
    return registerCapture(async (width) => {
      const { selection, project } = useStore.getState()
      await loadFloors(new Set(project.floors.flatMap((f) => derive(f).rooms.map((r) => floorOf(r.label))))).catch(() => {})
      useStore.setState({ selection: null })
      try {
        // Chờ React cập nhật xong vật liệu và hoa văn sàn.
        await new Promise((r) => setTimeout(r, 150))
        const { gl, size, advance, invalidate } = get()
        const before = gl.getPixelRatio()
        const out = document.createElement('canvas')
        try {
          gl.setPixelRatio(Math.min(width / size.width, MAX_SIDE / size.width, MAX_SIDE / size.height))
          advance(performance.now())
          out.width = gl.domElement.width
          out.height = gl.domElement.height
          const ctx = out.getContext('2d')!
          // Phải chép ngay trong lượt này, vì trình duyệt sẽ xóa khung vẽ WebGL sau đó.
          ctx.drawImage(gl.domElement, 0, 0)
        } finally {
          gl.setPixelRatio(before)
          invalidate()
        }
        return await canvasToPng(out)
      } finally {
        if (!useStore.getState().selection) useStore.setState({ selection })
      }
    })
  }, [controls, walking, get])
  return null
}

/** Máy không bật được WebGL thì báo rõ thay vì để trang trắng. */
class GraphicsGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError = () => ({ failed: true })
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <p className="view3d-message">
        Trình duyệt không bật được đồ họa 3D. Hãy bật tăng tốc phần cứng trong cài đặt trình duyệt rồi tải lại trang. Mặt bằng 2D vẫn dùng bình thường.
      </p>
    )
  }
}
