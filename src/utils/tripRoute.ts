// The moves of an itinerary, in order, for the animated route on the map.
import { distanceKm, travelMinutes, type Plan, type Stop } from '@/utils/tripPlanner'

export interface Point { lat: number; lng: number }

export const AIRPORT: Point = { lat: 25.0797, lng: 121.2342 }
export const MAIN_STATION_POINT: Point = { lat: 25.0478, lng: 121.517 }
// Closer than this, in a straight line, people walk.
export const WALK_KM = 1

export type Mode = 'walk' | 'transit' | 'airportMrt' | 'car' | 'hsr' | 'train' | 'bus'

export interface Leg {
    day: number
    mode: Mode
    from: RoutePoint
    to: RoutePoint
    /** When the traveller leaves and arrives, minutes from that day's midnight. */
    depart: number
    arrive: number
}

export interface RoutePoint extends Point {
    /** A place of the itinerary, or one of the two fixed points. */
    stop?: Stop
    fixed?: 'airport' | 'station'
    /** A station, or a city centre. */
    name?: string
}

const airport: RoutePoint = { ...AIRPORT, fixed: 'airport' }
const station: RoutePoint = { ...MAIN_STATION_POINT, fixed: 'station' }

export function routeLegs(plan: Plan): Leg[] {
    const legs: Leg[] = []
    // Where the traveller is: carried over from the night before.
    let here: RoutePoint = airport
    let free = 0

    plan.days.forEach((day, d) => {
        const move = (to: RoutePoint, depart: number, arrive: number, mode?: Mode) => {
            legs.push({ day: d + 1, mode: mode ?? (distanceKm(here, to) < WALK_KM ? 'walk' : plan.local), from: here, to, depart, arrive })
            here = to
        }
        for (const stop of day) {
            if (stop.ride) {
                const near = stop.ride.mode === plan.local && distanceKm(here, stop.ride.to) < WALK_KM
                move({ ...stop.ride.to }, stop.start, stop.end!, near ? 'walk' : stop.ride.mode)
            } else if (stop.kind === 'toCity') {
                move(station, stop.start, stop.end!, 'airportMrt')
            } else if (stop.kind === 'toAirport') {
                if (here.fixed !== 'station') move(station, free, Math.min(stop.start, free + travelMinutes(distanceKm(here, station))))
                move(airport, stop.start, stop.end!, 'airportMrt')
            } else if (stop.kind === 'transfer') {
                move(airport, stop.start, stop.end!, 'car')
            } else if (stop.place) {
                const to: RoutePoint = { lat: stop.place.lat, lng: stop.place.lng, stop }
                // The first move of a day starts when it has to, not the evening before.
                const depart = legs.at(-1)?.day === d + 1
                    ? Math.min(free, stop.start)
                    : stop.start - travelMinutes(distanceKm(here, to))
                move(to, depart, stop.start)
            }
            // Free time is spent wherever the traveller already is.
            if (stop.kind === 'free') continue
            if (stop.end !== undefined) free = stop.end
            else if (stop.place) free = stop.start
        }
    })
    return legs
}
