import { gameStore } from './stores/GameStore'
import { useEngineRows } from '@geastack/gea-threejs/native-metal'
import { AmbientLight } from '@geastack/gea-threejs/src/lights/AmbientLight.ts'
import { DirectionalLight } from '@geastack/gea-threejs/src/lights/DirectionalLight.ts'
import { BoxGeometry } from '@geastack/gea-threejs/src/geometries/BoxGeometry.ts'
import { Group } from '@geastack/gea-threejs/src/objects/Group.ts'
import { Mesh } from '@geastack/gea-threejs/src/objects/Mesh.ts'
import { MeshLambertMaterial } from '@geastack/gea-threejs/src/materials/MeshLambertMaterial.ts'
import { OrthographicCamera } from '@geastack/gea-threejs/src/cameras/OrthographicCamera.ts'
import { Scene } from '@geastack/gea-threejs/src/scenes/Scene.ts'
import { WebGLRenderer } from '@geastack/gea-threejs/src/renderers/WebGLRenderer.ts'

useEngineRows()
const renderer = new WebGLRenderer()

const scene = new Scene()
const camera = new OrthographicCamera(-7.6, 7.6, 5.7, -5.7, 0.1, 80)

camera.position.set(2.4, 18, 12)
camera.lookAt(0, 0, 0)
const sun = new DirectionalLight(0xfff0d7, 2.45)

sun.position.set(-5, 10, 4)
scene.add(sun, new AmbientLight(0xfffafa, 1.55))
const world = new Group()

scene.add(world)
const geometry = new BoxGeometry(1, 1, 1)
const colors: number[] = []
const paints: MeshLambertMaterial[] = []

function block(
  parent: Group,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: number,
): void {
  let n = colors.indexOf(color)

  if (n < 0) {
    n = colors.length
    colors.push(color)
    paints.push(new MeshLambertMaterial({ color }))
  }

  const mesh = new Mesh(geometry, paints[n])

  mesh.scale.set(w, h, d)
  mesh.position.set(x, y, z)
  parent.add(mesh)
}

const grass = 0x94cb59
const ink = 0x302a31
const cream = 0xfff4cd

block(world, 0, -0.22, 0, 32, 0.4, 22, grass)

for (let side = -1; side <= 1; side += 2) {
  block(world, 0, 0, side * 2, 28, 0.06, 3, 0x48434a)

  for (let line = 0; line < 2; line++) {
    for (let i = -10; i <= 10; i++) {
      block(world, i, 0.032, side * (1.5 + line), 0.5, 0.005, 0.042, 0xb9afa1)
    }

    block(world, 0, 0.036, side * (0.56 + line * 2.88), 26, 0.012, 0.04, 0xffce65)
  }

  for (let i = -11; i <= 11; i++) {
    const z = side * (5.7 + ((i * i) % 4) * 0.45)
    const h = 0.8 + ((i * i) % 5) * 0.16

    block(world, i + 0.24, 0, z - 0.16, 1.15, 0.03, 0.8, 0x629f43)
    block(world, i, 0.36, z, 0.26, 0.74, 0.26, 0x875338)
    block(world, i, 0.42 + h / 2, z, 0.89, h, 0.9, i % 2 === 0 ? 0x39854b : 0x519c42)
    block(world, i, 0.46 + h, z, 0.64, 0.25, 0.66, 0x78b943)
  }

  for (let i = 0; i < 3; i++) {
    const z = 4 - 4 * i

    block(world, side * 6.7, 0.32, z, 2.15, 0.65, 0.77, 0x438e44)
    block(world, side * 6, 0.52, z, 0.72, 0.55, 0.66, 0x73ac39)
  }

  block(world, side * 5.48, 0.7, -4.38, 0.1, 1.4, 0.1, cream)
  block(world, side * 5.18, 1.23, -4.38, 0.58, 0.39, 0.08, 0xe94e39)
}

for (let i = 0; i < 44; i++) {
  for (let j = 0; j < 2; j++) {
    block(
      world,
      i * 0.25 - 5.375,
      0,
      -4.24 + j * 0.25,
      0.25,
      0.03,
      0.25,
      (i + j) % 2 === 0 ? ink : cream,
    )
  }
}

for (let i = 0; i < 85; i++) {
  const x = ((i * 3.71) % 17) - 8.5
  const z = (i % 3) * 4.55 - 4.55 + ((i % 7) - 3) * 0.07

  if (z < -4.3 || z > 4.3 || Math.abs(z) < 0.3) {
    block(world, x, 0.02, z, 0.13, 0.09, 0.11, i % 5 === 0 ? 0xffdf55 : 0x70ae42)
  }
}

const cars: Group[] = []
const palette = [0xf9543f, 0xffbf32, 0x9d68bc, 0xfff2d5, 0x39b590]

for (let i = 0; i < 24; i++) {
  const car = new Group()
  const lane = Math.floor(i / 4)
  const dir = gameStore.speed[lane] > 0 ? 1 : -1
  const paint = palette[(i * 3 + lane) % 5]

  block(car, 0.06, 0.044, -0.04, 1.71, 0.018, 0.8, 0x342f37)
  block(car, 0, 0.32, 0, 1.62, 0.31, 0.76, paint)
  block(car, -dir * 0.1, 0.56, 0, 0.94, 0.26, 0.66, 0x443949)
  block(car, -dir * 0.11, 0.72, 0, 0.67, 0.09, 0.68, paint)

  for (let s = -1; s <= 1; s += 2) {
    block(car, s * 0.52, 0.18, 0, 0.3, 0.3, 0.82, ink)
    block(car, dir * 0.807, 0.37, s * 0.23, 0.04, 0.12, 0.17, cream)
    block(car, -dir * 0.807, 0.36, s * 0.23, 0.04, 0.12, 0.18, 0xce2922)
  }

  car.position.z = 4 - gameStore.rows[lane]
  scene.add(car)
  cars.push(car)
}

const hen = new Group()
const shadow = new Group()

scene.add(hen, shadow)
block(shadow, 0, 0.059, 0, 0.71, 0.01, 0.64, 0x58452d)
block(hen, 0, 0.45, 0, 0.61, 0.53, 0.69, 0xfff9ea)
block(hen, 0, 0.77, -0.19, 0.52, 0.48, 0.48, 0xffffff)
block(hen, 0, 1.065, -0.18, 0.14, 0.15, 0.39, 0xef3825)
block(hen, 0, 0.74, -0.49, 0.25, 0.14, 0.2, 0xffaa18)
block(hen, 0, 0.69, 0.34, 0.4, 0.23, 0.22, 0xffedd2)

for (let s = -1; s <= 1; s += 2) {
  block(hen, s * 0.261, 0.83, -0.31, 0.05, 0.1, 0.09, ink)
  block(hen, s * 0.34, 0.47, 0.03, 0.13, 0.35, 0.43, 0xead8b8)
  block(hen, s * 0.16, 0.14, -0.03, 0.14, 0.19, 0.33, 0xff9222)
}

scene.add(camera)
let last = 0

function frame(ms: number): void {
  const dt = Math.min(0.05, Math.max(0, (ms - last) / 1000))

  last = ms
  gameStore.step(dt)

  for (let i = 0; i < cars.length; i++) {
    cars[i].position.x = gameStore.carX(i)
  }

  const jump = Math.sin(gameStore.hop * Math.PI)

  hen.position.set(gameStore.playerX(), jump * 0.45, 4 - gameStore.playerRow())
  hen.rotation.y = (gameStore.fromX - gameStore.x) * 0.68
  hen.scale.y = gameStore.state === 1 ? 0.28 : 1 + 0.035 * Math.sin(ms * 0.006)
  shadow.position.set(hen.position.x, 0, hen.position.z)
  renderer.render(scene, camera)
  requestAnimationFrame(frame)
}

export function startScene(width: number, height: number): void {
  renderer.setSize(width, height, false)
  requestAnimationFrame(frame)
}
