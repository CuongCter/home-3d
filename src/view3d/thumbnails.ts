import { Box3, DirectionalLight, HemisphereLight, Mesh, OrthographicCamera, NeutralToneMapping, PMREMGenerator, Scene, Vector3, WebGLRenderer } from 'three'
import { CATALOG } from '../model/catalog'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { disposeMesh, furnitureGeometry } from './furnitureGeometry'
import { materials } from './materials'

const SIZE = 144

/** Nhường lại cho trình duyệt sau mỗi quãng này, để trang không khựng khi mở thư viện. */
const SLICE = 12

/** Chụp từng món trong danh mục bằng chính mô hình 3D của nó. */
export async function renderThumbnails(): Promise<Record<string, string>> {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(SIZE, SIZE, false)
  renderer.toneMapping = NeutralToneMapping
  const scene = new Scene()
  // Kim loại, kính và men sứ cần có gì đó để soi bóng.
  const pmrem = new PMREMGenerator(renderer)
  const studio = pmrem.fromScene(new RoomEnvironment(), 0.04)
  scene.environment = studio.texture
  scene.environmentIntensity = 0.55
  const sun = new DirectionalLight('#fff3dd', 2.2)
  sun.position.set(-1, 2.4, 1.6)
  scene.add(new HemisphereLight('#ffffff', '#e6dfd2', 1), sun)
  const camera = new OrthographicCamera()
  const view = new Vector3(0.75, 0.7, 1).normalize()

  const images: Record<string, string> = {}
  try {
    let since = performance.now()
    for (const item of CATALOG) {
      if (performance.now() - since > SLICE) {
        await new Promise((r) => setTimeout(r))
        since = performance.now()
      }
      const model = furnitureGeometry(item.type, item.w, item.d, item.h, item.color)
      const { solid, materials: surfaces, glass, layers } = model
      const meshes: Mesh[] = [new Mesh(solid, surfaces)]
      if (glass) meshes.push(new Mesh(glass, materials.glass))
      meshes.push(...layers.map((l) => new Mesh(l.geometry, l.material)))
      scene.add(...meshes)

      const box = new Box3().setFromObject(meshes[0])
      const center = box.getCenter(new Vector3())
      camera.position.copy(center).addScaledVector(view, 20)
      camera.lookAt(center)
      camera.updateMatrixWorld()
      let half = 0
      for (const x of [box.min.x, box.max.x])
        for (const y of [box.min.y, box.max.y])
          for (const z of [box.min.z, box.max.z]) {
            const p = new Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse)
            half = Math.max(half, Math.abs(p.x), Math.abs(p.y))
          }
      half *= 1.06
      Object.assign(camera, { left: -half, right: half, top: half, bottom: -half, near: 0.1, far: 60 })
      camera.updateProjectionMatrix()
      renderer.render(scene, camera)
      images[item.type] = renderer.domElement.toDataURL()

      scene.remove(...meshes)
      disposeMesh(model)
    }
  } finally {
    studio.dispose()
    pmrem.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
  return images
}
