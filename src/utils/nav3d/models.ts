import {
  AmbientLight, BoxGeometry, CircleGeometry, Color, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group,
  Mesh, MeshBasicMaterial, MeshLambertMaterial, Quaternion, Shape, SphereGeometry, TorusGeometry, Vector3,
  type BufferGeometry, type Material, type Object3D,
} from 'three'

/**
 * Low-poly 3D models for Explore's navigation mode: arrow, walking person, motorcycle, car, bicycle.
 * Built from plain shapes in code (no model files to download, license or keep in sync), in the
 * brand's carrot orange.
 *
 * Every model: +Y is forward, +Z is up, x is the right-hand side, the origin is on the ground in the
 * middle. Size is normalised so the vehicle's LENGTH (the walker's HEIGHT) is 1 unit; `minPx` and `meters`
 * say how big that unit should be on the map (see sizeOnMap in index.ts).
 */

export type Nav3dId = 'arrow' | 'car' | 'scooter' | 'bike' | 'walk'
export const NAV3D_IDS: readonly Nav3dId[] = ['arrow', 'car', 'scooter', 'bike', 'walk']
export const isNav3dId = (id: string): id is Nav3dId => (NAV3D_IDS as readonly string[]).includes(id)

export interface Nav3dModel {
  root: Group
  /** Smallest on-screen size of the unit length, in pixels (used at ordinary navigation zoom). */
  minPx: number
  /** The real-world length (height for the walker), in metres: the model grows with the map when zoomed in close. */
  meters: number
  /** True while the model moves by itself and needs a redraw every frame. */
  animated: boolean
  /** Advances the animation. `t` is seconds, `speed` is metres per second. */
  animate(t: number, speed: number): void
  dispose(): void
}

const CARROT = 0xe67e22
const DARK = 0x1c1c1e
const TIRE = 0x131315
const LIGHT = 0xf4f4f5
const GLASS = 0x8fb8de
const SKIN = 0xe3b48f
const RED = 0xd63031

/** Lights shared by every model (the caller adds them to the scene once). */
export function buildLights(): Object3D[] {
  const ambient = new AmbientLight(0xffffff, 1.5)
  const sun = new DirectionalLight(0xffffff, 2.4)
  sun.position.set(-0.5, -0.7, 1) // from the south-west, above
  return [ambient, sun]
}

class Kit {
  readonly root = new Group()
  private readonly geometries: BufferGeometry[] = []
  private readonly materials = new Map<number, Material>()
  private readonly extraMaterials: Material[] = []

  mat(color: number): MeshLambertMaterial {
    let m = this.materials.get(color)
    if (!m) { m = new MeshLambertMaterial({ color: new Color(color) }); this.materials.set(color, m) }
    return m as MeshLambertMaterial
  }

  private mesh(geo: BufferGeometry, color: number, parent: Object3D = this.root): Mesh {
    this.geometries.push(geo)
    const m = new Mesh(geo, this.mat(color))
    m.frustumCulled = false
    parent.add(m)
    return m
  }

  /** Box centred at (x, y, z); w along x, l along y, h along z. */
  box(w: number, l: number, h: number, color: number, x: number, y: number, z: number, parent?: Object3D): Mesh {
    const m = this.mesh(new BoxGeometry(w, l, h), color, parent)
    m.position.set(x, y, z)
    return m
  }

  sphere(r: number, color: number, x: number, y: number, z: number, parent?: Object3D): Mesh {
    const m = this.mesh(new SphereGeometry(r, 12, 9), color, parent)
    m.position.set(x, y, z)
    return m
  }

  /** Thin tyre ring standing on the ground, axle along x, centre at height r. */
  ring(r: number, tube: number, color: number, x: number, y: number): Mesh {
    const g = new TorusGeometry(r, tube, 8, 24)
    g.rotateY(Math.PI / 2) // the ring's plane = the vertical plane along the vehicle
    const m = this.mesh(g, color)
    m.position.set(x, y, r + tube)
    return m
  }

  /** Wheel standing on the ground, axle along x. */
  wheel(r: number, width: number, color: number, x: number, y: number): Mesh {
    const g = new CylinderGeometry(r, r, width, 14)
    g.rotateZ(Math.PI / 2)
    const m = this.mesh(g, color)
    m.position.set(x, y, r)
    return m
  }

  /** A thin round bar (unit length along its own y); stretch it between two points with `place`. */
  bar(r: number, color: number, parent?: Object3D): Mesh {
    return this.mesh(new CylinderGeometry(r, r, 1, 6), color, parent)
  }

  place(bar: Mesh, a: Vector3, b: Vector3): void {
    const dir = new Vector3().subVectors(b, a)
    const len = dir.length() || 1e-6
    bar.position.copy(a).addScaledVector(dir, 0.5)
    bar.scale.set(1, len, 1)
    bar.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize()))
  }

  fixedBar(r: number, color: number, a: Vector3, b: Vector3, parent?: Object3D): Mesh {
    const m = this.bar(r, color, parent)
    this.place(m, a, b)
    return m
  }

  /** Soft dark ellipse on the ground under the model. */
  shadow(w: number, l: number): void {
    const g = new CircleGeometry(0.5, 20)
    this.geometries.push(g)
    const m = new Mesh(g, new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }))
    this.extraMaterials.push(m.material as Material)
    m.scale.set(w, l, 1)
    m.position.z = 0.002
    m.frustumCulled = false
    this.root.add(m)
  }

  finish(minPx: number, meters: number, animate: Nav3dModel['animate'] = () => {}, animated = false): Nav3dModel {
    return {
      root: this.root,
      minPx,
      meters,
      animated,
      animate,
      dispose: () => {
        this.geometries.forEach((g) => g.dispose())
        this.materials.forEach((m) => m.dispose())
        this.extraMaterials.forEach((m) => m.dispose())
      },
    }
  }
}

const V = (x: number, y: number, z: number) => new Vector3(x, y, z)

function arrow(): Nav3dModel {
  const k = new Kit()
  const outline = (s: number) => {
    const sh = new Shape()
    sh.moveTo(0, 0.5 * s)
    sh.lineTo(0.42 * s, -0.5 * s)
    sh.lineTo(0, -0.28 * s)
    sh.lineTo(-0.42 * s, -0.5 * s)
    sh.closePath()
    return sh
  }
  const opts = { depth: 0.07, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.035, bevelSegments: 1 }
  // white rim first (a touch bigger and lower), then the carrot arrow on top
  const rimGeo = new ExtrudeGeometry(outline(1.2), { ...opts, depth: 0.05 })
  const rim = new Mesh(rimGeo, k.mat(LIGHT))
  rim.position.z = 0.01
  rim.frustumCulled = false
  k.root.add(rim)
  const bodyGeo = new ExtrudeGeometry(outline(1), opts)
  const body = new Mesh(bodyGeo, k.mat(CARROT))
  body.position.z = 0.07
  body.frustumCulled = false
  k.root.add(body)
  k.shadow(0.9, 1.1)
  const model = k.finish(52, 4)
  const base = model.dispose
  model.dispose = () => { rimGeo.dispose(); bodyGeo.dispose(); base() }
  return model
}

function car(): Nav3dModel {
  const k = new Kit()
  k.shadow(0.62, 1.12)
  k.box(0.4, 0.98, 0.15, CARROT, 0, 0, 0.15) // body
  k.box(0.34, 0.5, 0.13, GLASS, 0, -0.06, 0.285) // cabin
  k.box(0.3, 0.2, 0.012, CARROT, 0, -0.06, 0.355) // roof
  for (const sx of [-1, 1]) {
    k.wheel(0.085, 0.07, TIRE, sx * 0.2, 0.31)
    k.wheel(0.085, 0.07, TIRE, sx * 0.2, -0.31)
    k.box(0.07, 0.02, 0.04, LIGHT, sx * 0.13, 0.495, 0.17) // headlights
    k.box(0.07, 0.02, 0.04, RED, sx * 0.13, -0.495, 0.17) // tail lights
  }
  return k.finish(80, 4.5)
}

function motorcycle(): Nav3dModel {
  const k = new Kit()
  k.shadow(0.4, 1.1)
  k.wheel(0.13, 0.055, TIRE, 0, 0.36)
  k.wheel(0.13, 0.055, TIRE, 0, -0.36)
  k.box(0.1, 0.46, 0.12, DARK, 0, -0.02, 0.24) // engine
  k.box(0.13, 0.27, 0.1, CARROT, 0, 0.12, 0.36) // tank
  k.box(0.13, 0.3, 0.05, DARK, 0, -0.14, 0.34) // seat
  k.fixedBar(0.012, DARK, V(0, 0.36, 0.13), V(0, 0.27, 0.47)) // fork
  k.box(0.32, 0.03, 0.03, DARK, 0, 0.26, 0.49) // handlebar
  k.box(0.07, 0.03, 0.06, LIGHT, 0, 0.4, 0.4) // headlight
  k.box(0.08, 0.03, 0.04, RED, 0, -0.5, 0.36) // tail light
  // rider: dark jacket, carrot helmet, arms to the bars
  k.box(0.17, 0.11, 0.25, DARK, 0, -0.1, 0.55)
  k.sphere(0.075, CARROT, 0, -0.04, 0.76)
  for (const sx of [-1, 1]) {
    k.fixedBar(0.02, DARK, V(sx * 0.09, -0.06, 0.6), V(sx * 0.15, 0.26, 0.5))
    k.fixedBar(0.025, DARK, V(sx * 0.07, -0.12, 0.45), V(sx * 0.09, 0.05, 0.3))
  }
  return k.finish(70, 2.1)
}

function bicycle(): Nav3dModel {
  const k = new Kit()
  k.shadow(0.3, 1.0)
  for (const y of [0.36, -0.36]) k.ring(0.15, 0.014, TIRE, 0, y)
  const bb = V(0, -0.06, 0.18) // pedals
  const seat = V(0, -0.2, 0.44)
  const head = V(0, 0.26, 0.42)
  k.fixedBar(0.014, CARROT, V(0, -0.36, 0.165), bb)
  k.fixedBar(0.014, CARROT, V(0, -0.36, 0.165), seat)
  k.fixedBar(0.014, CARROT, bb, seat)
  k.fixedBar(0.014, CARROT, bb, head)
  k.fixedBar(0.014, CARROT, seat, head)
  k.fixedBar(0.012, DARK, head, V(0, 0.36, 0.165)) // fork
  k.box(0.26, 0.025, 0.025, DARK, 0, 0.27, 0.47) // handlebar
  k.box(0.07, 0.15, 0.025, DARK, 0, -0.21, 0.455) // saddle
  // rider
  const hip = V(0, -0.2, 0.47)
  const shoulder = V(0, 0.04, 0.68)
  k.fixedBar(0.045, DARK, hip, shoulder) // torso, leaning forward
  k.sphere(0.07, SKIN, 0, 0.1, 0.78)
  k.sphere(0.075, CARROT, 0, 0.09, 0.8) // helmet
  const legs = [0, 1].map(() => k.bar(0.025, DARK))
  for (const sx of [-1, 1]) k.fixedBar(0.018, DARK, V(sx * 0.07, 0.04, 0.66), V(sx * 0.13, 0.27, 0.48)) // arms
  const feet = [V(0, 0, 0), V(0, 0, 0)]
  return k.finish(62, 1.8, (t, speed) => {
    const crank = t * (2 + speed * 1.4) // pedalling picks up with speed
    for (let i = 0; i < 2; i++) {
      const a = crank + i * Math.PI
      feet[i].set(i === 0 ? -0.07 : 0.07, bb.y + Math.sin(a) * 0.06, bb.z + Math.cos(a) * 0.06)
      const h = V(i === 0 ? -0.05 : 0.05, hip.y, hip.z)
      k.place(legs[i], h, feet[i])
    }
  }, true)
}

function walker(): Nav3dModel {
  const k = new Kit()
  k.shadow(0.4, 0.3)
  const legPivots: Group[] = []
  const armPivots: Group[] = []
  for (const sx of [-1, 1]) {
    const leg = new Group()
    leg.position.set(sx * 0.07, 0, 0.5)
    k.box(0.09, 0.1, 0.5, DARK, 0, 0, -0.25, leg)
    k.box(0.09, 0.15, 0.05, LIGHT, 0, 0.03, -0.475, leg) // shoe
    k.root.add(leg)
    legPivots.push(leg)
    const arm = new Group()
    arm.position.set(sx * 0.17, 0, 0.77)
    k.box(0.07, 0.07, 0.3, CARROT, 0, 0, -0.14, arm)
    k.sphere(0.04, SKIN, 0, 0, -0.3, arm)
    k.root.add(arm)
    armPivots.push(arm)
  }
  const upper = new Group()
  k.box(0.27, 0.15, 0.3, CARROT, 0, 0, 0, upper) // jacket
  k.sphere(0.095, SKIN, 0, 0, 0.23, upper)
  k.box(0.2, 0.2, 0.06, DARK, 0, 0.02, 0.29, upper) // cap
  upper.position.set(0, 0, 0.66)
  k.root.add(upper)
  const model = k.finish(46, 1.75, (t, speed) => {
    const moving = speed > 0.3
    const rate = 5.5 + Math.min(speed, 3) * 1.6
    const swing = moving ? Math.sin(t * rate) * 0.62 : 0
    legPivots[0].rotation.x = swing
    legPivots[1].rotation.x = -swing
    armPivots[0].rotation.x = -swing * 0.8
    armPivots[1].rotation.x = swing * 0.8
    upper.position.z = 0.66 + (moving ? Math.abs(Math.cos(t * rate)) * 0.014 : 0)
  }, true)
  return model
}

const BUILDERS: Record<Nav3dId, () => Nav3dModel> = {
  arrow, car, scooter: motorcycle, bike: bicycle, walk: walker,
}

export const buildNav3dModel = (id: Nav3dId): Nav3dModel => BUILDERS[id]()

