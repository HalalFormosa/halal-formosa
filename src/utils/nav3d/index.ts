import { PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import { buildLights, buildNav3dModel, isNav3dId, type Nav3dId, type Nav3dModel } from './models'

/**
 * Draws one 3D model at the user's position on the vector map, through Google's WebGL overlay (the
 * map's own GL context, no second canvas). Loaded on demand the first time navigation mode starts,
 * so none of this (three.js included) is part of app launch or the Explore open.
 *
 * It costs no extra map loads or paid APIs: it only draws on the map that is already open.
 */

export interface Nav3dPose {
  lat: number
  lng: number
  /** Degrees clockwise from true north. */
  headingDeg: number
  /** Metres per second, for the walking and pedalling pace. */
  speed: number
  /** Ground metres per screen pixel at this zoom, so the model keeps one size on screen. */
  metersPerPx: number
}

export interface Nav3d {
  /** True once a frame of the model has really been drawn: until then the flat icon stays. */
  readonly ready: boolean
  readonly visible: boolean
  readonly modelId: Nav3dId | null
  setModel(id: Nav3dId): void
  setPose(pose: Nav3dPose): void
  show(): void
  hide(): void
  dispose(): void
}

const RAD = Math.PI / 180

/**
 * Real vehicles are a few pixels long at navigation zoom, far too small to see, so the models are
 * drawn bigger than life: EXAGGERATION times their real size, but never smaller than `minPx` (what
 * you see at ordinary zoom) and never bigger than MAX_GROW times that. Zoom in close and they grow
 * with the map, the way real things would.
 */
const EXAGGERATION = 7
const MAX_GROW = 2.4
export function sizeOnMap(m: { minPx: number; meters: number }, metersPerPx: number): number {
  const px = Math.min(m.minPx * MAX_GROW, Math.max(m.minPx, (m.meters * EXAGGERATION) / metersPerPx))
  return px * metersPerPx // ground metres for the model's unit length
}

export function createNav3d(map: google.maps.Map): Nav3d {
  const scene = new Scene()
  buildLights().forEach((l) => scene.add(l))
  const camera = new PerspectiveCamera()
  let renderer: WebGLRenderer | null = null
  let model: Nav3dModel | null = null
  let modelId: Nav3dId | null = null
  let pose: Nav3dPose | null = null
  let ready = false
  let drawn = false
  let visible = false

  const overlay = new google.maps.WebGLOverlayView()
  let attached = false

  // The map calls these when the overlay is added or removed; it throws if they are missing
  overlay.onAdd = () => {}
  overlay.onRemove = () => {}

  overlay.onContextRestored = ({ gl }) => {
    renderer = new WebGLRenderer({
      canvas: gl.canvas as HTMLCanvasElement,
      context: gl,
      ...(gl.getContextAttributes() ?? {}),
    })
    renderer.autoClear = false // the map is already in the buffer
    ready = true
    overlay.requestRedraw()
  }

  overlay.onContextLost = () => {
    ready = false
    renderer?.dispose()
    renderer = null
  }

  overlay.onDraw = ({ gl, transformer }) => {
    if (!visible || !renderer || !model || !pose) return
    // The anchor is the user's position: the model sits at the origin, in metres east/north/up of it
    camera.projectionMatrix.fromArray(transformer.fromLatLngAltitude({ lat: pose.lat, lng: pose.lng, altitude: 0 }))
    model.root.scale.setScalar(sizeOnMap(model, pose.metersPerPx))
    model.root.rotation.z = -pose.headingDeg * RAD
    model.animate(performance.now() / 1000, pose.speed)
    renderer.resetState()
    // draw into the map's whole drawing buffer, whatever size it has been resized to
    renderer.setPixelRatio(1)
    renderer.setViewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
    // Your own icon is never hidden behind the map's 3D buildings: forget the map's depth first (the
    // model still sorts its own parts correctly).
    renderer.clearDepth()
    renderer.render(scene, camera)
    renderer.resetState() // hand the GL state back to the map
    drawn = true
    if (model.animated) overlay.requestRedraw()
  }

  function clearModel() {
    if (!model) return
    scene.remove(model.root)
    model.dispose()
    model = null
    modelId = null
  }

  return {
    get ready() { return ready && drawn },
    get visible() { return visible },
    get modelId() { return modelId },
    setModel(id) {
      if (!isNav3dId(id) || id === modelId) return
      clearModel()
      model = buildNav3dModel(id)
      modelId = id
      scene.add(model.root)
      overlay.requestRedraw()
    },
    setPose(p) {
      pose = p
      if (visible) overlay.requestRedraw()
    },
    show() {
      if (visible) return
      visible = true
      // Attached once and kept while navigation runs: removing and re-adding the overlay makes the
      // map rebuild its GL context for nothing
      if (!attached) { attached = true; overlay.setMap(map) } else overlay.requestRedraw()
    },
    hide() {
      if (!visible) return
      visible = false
      drawn = false
      overlay.requestRedraw() // draws nothing now: the model disappears
    },
    dispose() {
      visible = false
      ready = false
      drawn = false
      if (attached) { attached = false; overlay.setMap(null) }
      clearModel()
      renderer?.dispose()
      renderer = null
    },
  }
}
