import { describe, it, expect } from 'vitest'
import { Box3, Vector3, type Group, type Mesh } from 'three'
import { NAV3D_IDS, buildNav3dModel, isNav3dId } from '@/utils/nav3d/models'
import { sizeOnMap } from '@/utils/nav3d'

const size = (root: Group) => new Box3().setFromObject(root).getSize(new Vector3())

describe('nav3d models', () => {
  it('knows exactly the five icons that have a model', () => {
    expect([...NAV3D_IDS].sort()).toEqual(['arrow', 'bike', 'car', 'scooter', 'walk'])
    expect(isNav3dId('car')).toBe(true)
    expect(isNav3dId('dot')).toBe(false)
  })

  it.each(['arrow', 'car', 'scooter', 'bike'] as const)('%s is about one unit long, nose along +y', (id) => {
    const m = buildNav3dModel(id)
    const s = size(m.root)
    expect(s.y).toBeGreaterThan(0.9)
    expect(s.y).toBeLessThan(1.35) // the arrow's white rim is a little bigger than the arrow
    expect(s.x).toBeLessThan(s.y) // longer than wide
    m.dispose()
  })

  it('the walking person is about one unit tall, standing on the ground', () => {
    const m = buildNav3dModel('walk')
    const box = new Box3().setFromObject(m.root)
    expect(box.max.z - box.min.z).toBeGreaterThan(0.9)
    expect(box.max.z - box.min.z).toBeLessThan(1.1)
    expect(box.min.z).toBeLessThan(0.05)
    m.dispose()
  })

  it('every model can be given a size on screen and a pace without throwing', () => {
    for (const id of NAV3D_IDS) {
      const m = buildNav3dModel(id)
      expect(m.minPx).toBeGreaterThan(20)
      expect(m.meters).toBeGreaterThan(1)
      expect(() => { m.animate(1.234, 0); m.animate(2.5, 4) }).not.toThrow()
      m.dispose()
    }
  })

  it('the walker swings its legs only when moving; the arrow and car do not animate', () => {
    const walk = buildNav3dModel('walk')
    expect(walk.animated).toBe(true)
    const legs = walk.root.children.filter((c) => c.type === 'Group' && c.position.z === 0.5)
    walk.animate(0.3, 0)
    expect(legs[0].rotation.x).toBe(0)
    walk.animate(0.3, 1.4)
    expect(Math.abs(legs[0].rotation.x)).toBeGreaterThan(0.05)
    expect(legs[1].rotation.x).toBeCloseTo(-legs[0].rotation.x)
    expect(buildNav3dModel('arrow').animated).toBe(false)
    expect(buildNav3dModel('car').animated).toBe(false)
    expect(buildNav3dModel('bike').animated).toBe(true)
  })

  it('the bicycle rider\'s legs follow the pedals', () => {
    const bike = buildNav3dModel('bike')
    const legs = () => bike.root.children.filter((c) => (c as Mesh).isMesh && c.scale.y > 0.2 && c.scale.y < 0.45).map((c) => c.position.y)
    bike.animate(0, 1)
    const a = legs().join()
    bike.animate(0.4, 1)
    expect(legs().join()).not.toBe(a)
  })

  it('sizes: a fixed minimum at navigation zoom, growing with the map up close, never huge', () => {
    const car = buildNav3dModel('car')
    const px = (mpp: number) => sizeOnMap(car, mpp) / mpp
    expect(px(0.76)).toBeCloseTo(car.minPx) // ordinary navigation zoom
    expect(px(3)).toBeCloseTo(car.minPx) // zoomed out: still the minimum
    expect(px(0.19)).toBeGreaterThan(car.minPx * 1.5) // zoomed in close: bigger
    expect(px(0.01)).toBeCloseTo(car.minPx * 2.4) // capped
    const walk = buildNav3dModel('walk')
    expect(walk.minPx).toBeLessThan(car.minPx) // a person is smaller than a car
    expect(buildNav3dModel('bike').minPx).toBeLessThan(car.minPx)
  })
})
