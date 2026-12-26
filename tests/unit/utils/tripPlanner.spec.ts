import { describe, expect, it } from 'vitest'
import { attractionsFrom, buildPlan, inTaipei, mapsRouteUrl, openFor, type PlaceRow, type PlanRequest, distanceKm, MEAL_DETOUR_KM, MEAL_RADIUS_KM, fittingEvents, type TripEvent } from '@/utils/tripPlanner'
import { routeLegs } from '@/utils/tripRoute'
import { guideNeed, mealDays, mealState, shippingState, vehicleFor } from '@/utils/tripPackage'

const hours = (open: string, close: string) => ({
  periods: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ open: { day, time: open }, close: { day, time: close } })),
})
const place = (id: number, type: string, extra: Partial<PlaceRow> = {}): PlaceRow => ({
  id, type, name: `Place ${id}`, lat: 25.04, lng: 121.52, address: 'Taipei City', ...extra,
})
const rows = [
  place(1, 'Halal Restaurant', { opening_hours: hours('1000', '2100') }),
  place(2, 'Halal Restaurant', { opening_hours: hours('1000', '2100') }),
  place(3, 'Prayer Room'),
  place(4, 'Muslim-friendly Accomodation'),
  place(5, 'Muslim-friendly Environment', { name: 'Green Garden', opening_hours: hours('0800', '1800') }),
  place(6, 'Muslim-friendly Environment', { name: 'City Hospital' }),
]
const request = (extra: Partial<PlanRequest> = {}): PlanRequest => ({
  arrivalDate: '2027-03-10', arrival: '07:00', departureDate: '2027-03-11', departure: '21:00',
  themes: ['culture'], mustIds: [], ...extra,
})
const layover = (arrival: string, departure: string) =>
  request({ arrival, departure, departureDate: '2027-03-10' })

describe('trip planner', () => {
  it('keeps New Taipei out of Taipei', () => {
    expect(inTaipei(place(9, 'x', { address: '新北市板橋區' }))).toBe(false)
    expect(inTaipei(place(9, 'x', { address: '臺北市中正區' }))).toBe(true)
  })

  it('leaves places that are not sights out', () => {
    const names = attractionsFrom(rows).map((a) => a.name)
    expect(names).toContain('Green Garden')
    expect(names).not.toContain('City Hospital')
  })

  it('reads opening hours', () => {
    const p = place(9, 'x', { opening_hours: hours('1100', '2300') })
    expect(openFor(p, 3, 9 * 60, 60)).toBe(false)
    expect(openFor(p, 3, 11 * 60, 60)).toBe(true)
    expect(openFor(place(9, 'x'), 3, 600, 60)).toBeNull()
  })

  it('never visits a place while it is closed, or twice', () => {
    const plan = buildPlan(request(), rows)
    const stops = plan.days.flat().filter((s) => s.kind === 'attraction' || s.kind === 'food')
    for (const s of stops) expect(openFor(s.place!, 3, s.start, s.end! - s.start)).not.toBe(false)
    expect(new Set(stops.map((s) => s.place!.id)).size).toBe(stops.length)
    expect(plan.days[0].at(-1)?.kind).toBe('stay')
    expect(plan.days[1].at(-1)?.kind).toBe('airport')
    expect(plan.days[1].some((s) => s.kind === 'stay')).toBe(false)
  })

  it('does not send people to a bakery for dinner, or to unknown hours in the evening', () => {
    const extra = [place(7, 'Muslim-friendly Bakery'), place(8, 'Muslim-friendly Environment', { name: 'Old Temple' })]
    const stops = buildPlan(request(), [...rows, ...extra]).days[0]
    expect(stops.some((s) => s.place?.id === 7)).toBe(false)
    for (const s of stops.filter((s) => s.hoursUnknown && s.kind === 'attraction')) expect(s.end).toBeLessThanOrEqual(17 * 60)
  })

  it('does not book a night at an amusement park', () => {
    const park = place(9, 'Muslim-friendly Accomodation', { name: "Taipei Children's Amusement Park" })
    const stay = buildPlan(request(), [...rows, park]).days[0].find((s) => s.kind === 'stay')
    expect(stay?.place?.id).not.toBe(9)
  })

  it('does not send an early layover to a place with unknown hours', () => {
    const temple = place(8, 'Muslim-friendly Environment', { name: 'Old Temple' })
    for (const s of buildPlan(layover('00:00', '14:00'), [...rows, temple]).days[0].filter((s) => s.hoursUnknown && s.kind === 'attraction'))
      expect(s.start).toBeGreaterThanOrEqual(9 * 60)
  })

  it('prefers a Gold partner that is a little further, but not one across town', () => {
    const meals = (lat: number) => {
      const gold = place(10, 'Halal Restaurant', { lat, gold: true, opening_hours: hours('1000', '2100') })
      // Without a prayer room, so only distance and the partner tier decide.
      return buildPlan(request(), [...rows.filter((r) => r.id !== 3), gold]).days.flat().filter((s) => s.kind === 'food')
    }
    expect(meals(25.05).some((s) => s.place?.id === 10)).toBe(true)
    expect(meals(25.2)[0]?.place?.id).not.toBe(10)
  })

  it('routes from the airport through the day and back again', () => {
    const plan = buildPlan(request(), rows)
    const legs = routeLegs(plan)
    expect(legs[0]).toMatchObject({ mode: 'airportMrt', from: { fixed: 'airport' }, to: { fixed: 'station' } })
    expect(legs.at(-1)).toMatchObject({ mode: 'airportMrt', to: { fixed: 'airport' } })
    // Each move starts where the last one ended, and reaches every place of the plan.
    legs.slice(1).forEach((leg, i) => expect(leg.from).toBe(legs[i].to))
    for (const stop of plan.days.flat().filter((s) => s.place)) expect(legs.some((l) => l.to.stop === stop)).toBe(true)
    for (const leg of legs) expect(leg.depart).toBeLessThan(leg.arrive)
  })

  it('keeps every meal near the last place or on the way to the next', () => {
    const far = place(11, 'Halal Restaurant', { lat: 25.11, lng: 121.6, gold: true })
    for (const day of buildPlan(request(), [...rows, far]).days) {
      const places = day.filter((s) => s.kind === 'attraction' || s.kind === 'food')
      places.forEach((s, i) => {
        if (s.kind !== 'food') return
        const from = i ? places[i - 1].place! : s.place!
        const next = places[i + 1]?.place
        const near = distanceKm(from, s.place!) <= MEAL_RADIUS_KM
        const onTheWay = !!next && distanceKm(from, s.place!) + distanceKm(s.place!, next) - distanceKm(from, next) <= MEAL_DETOUR_KM
        if (i) expect(near || onTheWay).toBe(true)
      })
    }
  })

  it('notes Taipei prayer times for the travel date', () => {
    const due = buildPlan(request(), rows).days[0].flatMap((s) => s.prayerTimes ?? [])
    expect(due.map((p) => p.name)).toEqual(expect.arrayContaining(['dhuhr', 'asr', 'maghrib']))
    // Dhuhr in Taipei is close to noon all year.
    expect(due.find((p) => p.name === 'dhuhr')!.time).toMatch(/^1[12]:/)
  })

  const event = (id: string, from: string, to: string, day = '2027-03-10'): TripEvent => ({
    id, title: `Event ${id}`, startsAt: `${day}T${from}:00+08:00`, endsAt: `${day}T${to}:00+08:00`, lat: 25.04, lng: 121.52,
  })

  it('recommends only events the traveller can be there for', () => {
    const list = [
      event('ok', '14:00', '16:00'),
      event('before-landing', '06:00', '08:00'),
      event('another-week', '14:00', '16:00', '2027-03-20'),
      event('too-close-to-the-flight', '17:00', '19:00', '2027-03-11'),
    ]
    expect(fittingEvents(request(), list).map((e) => e.id)).toEqual(['ok'])
  })

  it('keeps a picked event at its own time and plans around it', () => {
    const plan = buildPlan(request({ events: [event('a', '14:00', '16:00'), event('b', '15:00', '17:00')] }), rows)
    const day = plan.days[0]
    expect(day.find((s) => s.kind === 'event')).toMatchObject({ start: 14 * 60, end: 16 * 60 })
    expect(plan.skippedEvents.map((e) => e.id)).toEqual(['b'])
    for (const s of day.filter((s) => s.kind === 'attraction' || s.kind === 'food'))
      expect(s.end! <= 14 * 60 || s.start >= 16 * 60).toBe(true)
    expect(routeLegs(plan).some((l) => l.to.stop?.kind === 'event')).toBe(true)
  })

  const south = () => request({ departureDate: '2027-03-13', cities: [{ id: 'taipei', nights: 1 }, { id: 'tainan', nights: 2 }] })
  const tainan = (id: number, type: string, extra: Partial<PlaceRow> = {}) =>
    place(id, type, { lat: 22.997, lng: 120.212, address: '台南市中西區', ...extra })
  const both = [...rows,
    tainan(21, 'Halal Restaurant', { opening_hours: hours('1000', '2100') }),
    tainan(22, 'Muslim-friendly Accomodation'),
    tainan(23, 'Prayer Room'),
  ]

  it('checks out, rides the high speed rail and leaves the bags before check-in', () => {
    const plan = buildPlan(south(), both)
    expect(plan.dayCities).toEqual(['taipei', 'tainan', 'tainan', 'tainan'])
    const move = plan.days[1]
    expect(move.slice(0, 5).map((s) => s.ride?.mode ?? s.kind)).toEqual(['checkOut', 'transit', 'hsr', 'transit', 'bags'])
    // Nothing in Taipei once the train has left.
    for (const s of move.filter((s) => s.place)) expect(s.place!.lat).toBeLessThan(23.5)
    expect(move.at(-1)).toMatchObject({ kind: 'stay', place: { id: 22 } })
  })

  it('returns from the south in time for the flight', () => {
    const last = buildPlan(south(), both).days.at(-1)!
    expect(last.at(-1)!.kind).toBe('airport')
    // Three hours before a 21:00 flight.
    expect(last.at(-1)!.start).toBeLessThanOrEqual(18 * 60)
    expect(routeLegs(buildPlan(south(), both)).at(-1)).toMatchObject({ mode: 'airportMrt', to: { fixed: 'airport' } })
  })

  it('goes straight south from the airport when Taipei is not on the list', () => {
    const plan = buildPlan(request({ departureDate: '2027-03-12', cities: [{ id: 'tainan', nights: 2 }] }), both)
    expect(plan.days[0].map((s) => s.ride?.mode ?? s.kind).slice(0, 4)).toEqual(['immigration', 'airportMrt', 'hsr', 'transit'])
  })

  it('counts what a guide and group meals would have to cover', () => {
    const plan = buildPlan(south(), both)
    expect(guideNeed(plan)).toMatchObject({ days: 4, daysOutside: 3, nights: 2, trainRides: 2 })
    expect(mealDays(plan)).toHaveLength(4)
  })

  it('takes group meals a week ahead, and late parcels at a higher price', () => {
    expect(mealState('2027-03-03', '2027-03-10')).toBe('open')
    expect(mealState('2027-03-04', '2027-03-10')).toBe('closed')
    expect(shippingState('2027-03-12', '2027-03-14')).toBe('open')
    expect(shippingState('2027-03-14', '2027-03-14')).toBe('express')
    expect(shippingState('2027-03-15', '2027-03-14')).toBe('closed')
  })

  it('counts every meal while in Taiwan, even with no restaurant found', () => {
    const days = mealDays(buildPlan(south(), rows))
    expect(days[1]).toMatchObject({ lunch: expect.any(Number), dinner: expect.any(Number) })
  })

  it('goes south by regular train, or by chartered bus door to door', () => {
    const rides = (over: object) => buildPlan({ ...south(), ...over }, rows).days.flat().flatMap((s) => (s.ride ? [s.ride.mode] : []))
    const train = rides({ intercity: 'train' })
    expect(train).toContain('train')
    expect(train).not.toContain('hsr')
    const bus = rides({ intercity: 'bus', local: 'bus' })
    expect(new Set(bus)).toEqual(new Set(['bus']))
  })

  it('charters a big bus for groups, a car or van for small parties', () => {
    expect(vehicleFor('minibus', 'bus')).toBe('bigBus')
    expect(vehicleFor('large', 'bus')).toBe('bigBuses')
    expect(vehicleFor('van', 'car')).toBe('van')
    expect(vehicleFor('small', 'transit')).toBeNull()
  })

  it('visits a must-see place and shows the nearest prayer room', () => {
    const plan = buildPlan(request({ mustIds: ['cks'] }), rows)
    const stop = plan.days[0].find((s) => s.place?.id === 'cks')
    expect(stop?.prayer?.place.id).toBe(3)
    expect(plan.skippedMust).toEqual([])
  })

  it('gets a layover back to the airport three hours before the flight', () => {
    const plan = buildPlan(layover('07:00', '19:00'), rows)
    const airport = plan.days[0].at(-1)!
    expect(plan.stayAtAirport).toBe(false)
    expect(airport.kind).toBe('airport')
    expect(airport.start).toBeLessThanOrEqual(16 * 60)
  })

  it('waits for the first train after a night arrival', () => {
    const plan = buildPlan(layover('00:00', '14:00'), rows)
    expect(plan.days[0].find((s) => s.kind === 'toCity')?.start).toBe(6 * 60)
  })

  it('keeps a short layover at the airport', () => {
    const plan = buildPlan(layover('10:00', '16:00'), rows)
    expect(plan.stayAtAirport).toBe(true)
  })

  it('starts the first day after the arrival and ends the last before the flight', () => {
    const plan = buildPlan(request({ arrival: '14:00', departure: '18:00' }), rows)
    const visits = (day: number) => plan.days[day].filter((s) => s.kind === 'attraction' || s.kind === 'food')
    for (const s of visits(0)) expect(s.start).toBeGreaterThanOrEqual(15 * 60 + 50)
    for (const s of visits(1)) expect(s.end).toBeLessThanOrEqual(14 * 60 + 10)
    expect(plan.days[1].find((s) => s.kind === 'airport')!.start).toBeLessThanOrEqual(15 * 60)
  })

  it('asks for a car when the flight home is before the first train', () => {
    const plan = buildPlan(request({ departureDate: '2027-03-12', departure: '07:00' }), rows)
    expect(plan.totalDays).toBe(3)
    expect(plan.days[2].map((s) => s.kind)).toEqual(['checkOut', 'transfer', 'airport'])
  })

  it('builds a Google Maps route through the day', () => {
    expect(mapsRouteUrl(buildPlan(request(), rows).days[0])).toContain('https://www.google.com/maps/dir/?api=1')
  })
})
