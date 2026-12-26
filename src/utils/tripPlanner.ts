// Rule-based trip itinerary for Taipei: no AI, no paid APIs. Times are estimates.
import { DAY_KEYS, weekFromDb } from '@/utils/openingHours'
import { prayersDuringEvent, type EventPrayerName } from '@/utils/eventPrayer'
import type { PrayerSettings } from '@/composables/usePrayerSettings'

export type Theme = 'nature' | 'culture' | 'cityLights' | 'staycation' | 'mix'

export interface PlaceRow {
    id: number | string
    name: string
    lat: number
    lng: number
    type: string
    address?: string | null
    opening_hours?: unknown
    has_prayer_room?: boolean | null
    image?: string | null
    /** Belongs to an active Gold partner. */
    gold?: boolean
}

export interface Attraction extends PlaceRow {
    themes: Theme[]
    /** Added by us, not a place in the database (no detail page). */
    curated?: boolean
}

export interface PlanRequest {
    /** At Taoyuan airport: YYYY-MM-DD and HH:mm. */
    arrivalDate: string
    arrival: string
    departureDate: string
    departure: string
    /** What the traveller said; guessed from the times when left out. */
    layover?: boolean
    themes: Theme[]
    mustIds: Array<number | string>
    /** The user's prayer calculation settings; the app's defaults when left out. */
    prayerSettings?: PrayerSettings
    /** Events the traveller picked from the recommendations. */
    events?: TripEvent[]
}

export interface TripEvent {
    id: string
    title: string
    startsAt: string
    endsAt: string
    lat: number
    lng: number
    address?: string | null
    image?: string | null
    /** The event serves halal food, so it can stand in for a meal. */
    halalFood?: boolean
}

export type StopKind = 'attraction' | 'food' | 'stay' | 'immigration' | 'wait' | 'free' | 'toCity' | 'toAirport' | 'transfer' | 'airport' | 'event'

export interface Stop {
    kind: StopKind
    /** Minutes from that day's midnight; may pass 1440 when a layover or ride crosses it. */
    start: number
    end?: number
    place?: PlaceRow | Attraction
    prayer?: { place: PlaceRow; km: number }
    hoursUnknown?: boolean
    /** Prayer times that start on the way here or during this stop. */
    prayerTimes?: Array<{ name: EventPrayerName; time: string }>
    /** A meal time passed here with no suitable restaurant on the way. */
    noMeal?: boolean
}

export interface Plan {
    kind: 'trip' | 'layover'
    /** Calendar days of the stay, which can be more than the days planned. */
    totalDays: number
    days: Stop[][]
    skippedMust: Attraction[]
    /** Picked events that clash with another pick or the flight times. */
    skippedEvents: TripEvent[]
    /** The layover leaves no time to go into town. */
    stayAtAirport: boolean
}

const MAIN_STATION = { lat: 25.0478, lng: 121.517 }

// Layover estimates, in minutes.
export const IMMIGRATION = 60
export const AIRPORT_RIDE = 50
export const AIRPORT_BEFORE_FLIGHT = 180
const FIRST_TRAIN = 6 * 60
const LAST_TRAIN = 23 * 60
const MIN_CITY_TIME = 90
export const MAX_DAYS = 7

const DAY_START = 9 * 60
const DAY_END = 21 * 60
const VISIT = 90
const LAYOVER_VISIT = 75
const MEAL = 60
// A Gold partner wins over a place up to this much closer, so it stays in the area.
export const GOLD_DETOUR_KM = 4
// A meal is near the last place, or on the way to the next one, so nobody doubles back.
export const MEAL_RADIUS_KM = 2
export const MEAL_DETOUR_KM = 1
// At prayer time, a place with a prayer room this close wins, even over a Gold partner.
export const PRAYER_WALK_KM = 0.5
const PRAYER_BONUS = 5
// Without opening hours, assume a place may be shut early and in the evening.
const UNKNOWN_HOURS_END = 17 * 60

/** Famous places the database does not have yet. Coordinates and hours are for the team to verify. */
export const CURATED: Attraction[] = [
    { id: 'cks', name: 'Chiang Kai-shek Memorial Hall 中正紀念堂', lat: 25.0346, lng: 121.5218, type: 'curated', themes: ['culture'], curated: true, opening_hours: daily('0900', '1800') },
    { id: 'npm', name: 'National Palace Museum 國立故宮博物院', lat: 25.1024, lng: 121.5485, type: 'curated', themes: ['culture'], curated: true },
    { id: 'ximending', name: 'Ximending 西門町', lat: 25.0421, lng: 121.5081, type: 'curated', themes: ['cityLights'], curated: true, opening_hours: daily('1100', '2300') },
    { id: 'taipei101', name: 'Taipei 101 台北101', lat: 25.034, lng: 121.5645, type: 'curated', themes: ['cityLights'], curated: true },
    { id: 'ningxia', name: 'Ningxia Night Market 寧夏夜市', lat: 25.056, lng: 121.5154, type: 'curated', themes: ['cityLights'], curated: true, opening_hours: daily('1700', '2330') },
]

function daily(open: string, close: string) {
    return { periods: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ open: { day, time: open }, close: { day, time: close } })) }
}

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
    const rad = Math.PI / 180
    const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
        + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2
    return 12742 * Math.asin(Math.sqrt(h))
}

/** Rough public-transport time. */
export const travelMinutes = (km: number) => Math.round((10 + km * 4) / 5) * 5

export function inTaipei(p: PlaceRow): boolean {
    const address = p.address ?? ''
    if (/新北|New Taipei/i.test(address)) return false
    if (/[台臺]北市|Taipei City/i.test(address)) return true
    return distanceKm(p, { lat: 25.0478, lng: 121.5319 }) <= 10
}

export const isFood = (p: PlaceRow) => /restaurant|stall|kitchen/i.test(p.type) && !/vegan/i.test(p.type)
export const isPrayer = (p: PlaceRow) => /^(prayer room|mosque)$/i.test(p.type) || !!p.has_prayer_room
// Some rows are typed as accommodation by mistake, such as an amusement park.
export const isStay = (p: PlaceRow) => /accomm?odation/i.test(p.type) && !/amusement park|遊樂園/i.test(p.name)

// "Muslim-friendly Environment" also holds hospitals, offices and the like.
const NOT_SIGHTSEEING = /hospital|toilet|station|office|convention|exhibition|library|visitor cent|scenic area|company|公司|醫院|廁|車站|事務所|管理處|協會|停車場/i

// Tagged Muslim-friendly in the database, but reported to be a bar. For the team to check.
const LEFT_OUT = /^wonder\.land$/i

/** Database places worth visiting, plus the curated ones, with their themes. */
export function attractionsFrom(rows: PlaceRow[]): Attraction[] {
    const fromDb = rows
        .filter((p) => p.type === 'Muslim-friendly Environment' && !NOT_SIGHTSEEING.test(p.name) && !LEFT_OUT.test(p.name))
        .map((p): Attraction => {
            const themes: Theme[] = []
            if (/park|garden|farm|trail|forest|mountain|ecolog|bee|hot spring/i.test(p.name)) themes.push('nature')
            if (/museum|memorial|cultur|residence|temple/i.test(p.name)) themes.push('culture')
            if (/resort|hot spring|leisure farm/i.test(p.name)) themes.push('staycation')
            return { ...p, themes }
        })
    const names = fromDb.map((p) => p.name.toLowerCase())
    const extra = CURATED.filter((c) => !names.some((n) => n.includes(c.name.split(' ')[0].toLowerCase()) && n.includes(c.name.split(' ')[1].toLowerCase())))
    return [...extra, ...fromDb]
}

/** Open for the whole visit? `null` when the place has no hours. */
export function openFor(p: PlaceRow, weekday: number, start: number, minutes: number): boolean | null {
    if (!p.opening_hours || typeof p.opening_hours !== 'object') return null
    const week = weekFromDb(p.opening_hours)
    if (!DAY_KEYS.some((k) => week[k].active)) return null
    const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
    const dayOffset = Math.floor(start / 1440)
    const at = start % 1440
    // DAY_KEYS starts on Monday; weekday is 0 = Sunday.
    const day = week[DAY_KEYS[(weekday + dayOffset + 6) % 7]]
    if (!day.active) return false
    return day.shifts.some((s) => {
        const open = toMin(s.open)
        let close = toMin(s.close)
        // 23:59 is how "open all day" is stored.
        if (close <= open || s.close === '23:59') close += s.close === '23:59' ? 1 : 1440
        return at >= open && at + minutes <= close
    })
}

const weekdayOf = (date: string) => new Date(`${date}T12:00:00`).getDay()

/** Minutes from arrival to departure; zero or less means the dates are the wrong way round. */
export function stayMinutes(r: Pick<PlanRequest, 'arrivalDate' | 'arrival' | 'departureDate' | 'departure'>): number {
    const at = (date: string, time: string) => Date.parse(`${date}T${time}:00Z`)
    return (at(r.departureDate, r.departure) - at(r.arrivalDate, r.arrival)) / 60000
}

const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))

export const formatTime = (min: number) =>
    `${String(Math.floor((min + 1440) / 60) % 24).padStart(2, '0')}:${String(Math.floor((min + 1440) % 60)).padStart(2, '0')}`

interface Pool {
    attractions: Attraction[]
    food: PlaceRow[]
    prayer: PlaceRow[]
    used: Set<PlaceRow['id']>
    must: Set<PlaceRow['id']>
    themes: Theme[]
    weekday: number
    /** This day's prayer times, in minutes from midnight. */
    prayerTimes: Array<{ name: EventPrayerName; at: number; time: string }>
}

/** Taipei prayer times for the day, plus the next one for plans that pass midnight. */
function prayerTimesFor(date: string, offset: number, settings?: PrayerSettings): Pool['prayerTimes'] {
    return [0, 1].flatMap((next) => {
        const start = new Date(Date.parse(`${date}T00:00:00+08:00`) + (offset + next) * 86_400_000)
        return prayersDuringEvent(start, new Date(start.getTime() + 86_400_000), null, settings)
            .map(({ name, time }) => ({ name, time, at: toMinutes(time) + next * 1440 }))
    })
}

function prayerBonus(p: PlaceRow, pool: Pool, start: number, minutes: number): number {
    const due = pool.prayerTimes.some((t) => t.at >= start && t.at < start + minutes)
    return due && (nearestPrayer(p, pool.prayer)?.km ?? Infinity) <= PRAYER_WALK_KM ? PRAYER_BONUS : 0
}

function nearestPrayer(from: PlaceRow, prayer: PlaceRow[]): Stop['prayer'] {
    let best: Stop['prayer']
    for (const place of prayer) {
        const km = distanceKm(from, place)
        if (!best || km < best.km) best = { place, km }
    }
    return best
}

const goldBonus = (p: PlaceRow) => (p.gold ? GOLD_DETOUR_KM : 0)

/** The closest suitable place, preferring ones with known hours. */
function pick<T extends PlaceRow>(
    list: T[], pool: Pool, from: { lat: number; lng: number }, time: number, minutes: number,
    latestEnd: number, backTo: { lat: number; lng: number } | null, bonus: (p: T) => number,
): { place: T; start: number; unknown: boolean } | null {
    let best: { place: T; start: number; unknown: boolean; score: number } | null = null
    for (const place of list) {
        if (pool.used.has(place.id)) continue
        const km = distanceKm(from, place)
        const start = time + travelMinutes(km)
        const back = backTo ? travelMinutes(distanceKm(place, backTo)) : 0
        if (start + minutes + back > latestEnd) continue
        const open = openFor(place, pool.weekday, start, minutes)
        if (open === false) continue
        if (open === null && (start % 1440 < DAY_START || (start + minutes) % 1440 > UNKNOWN_HOURS_END)) continue
        const score = km + (open === null ? 3 : 0) - bonus(place) - goldBonus(place) - prayerBonus(place, pool, start, minutes)
        if (!best || score < best.score) best = { place, start, unknown: open === null, score }
    }
    return best
}

// An evening event may run past the usual end of the day.
const EVENT_LATEST = 23 * 60

interface Slot { event: TripEvent; day: number; start: number; end: number }

/** The stay's events that fit between the flights, each with its planned day and times. */
function slotsFor(request: PlanRequest, events: TripEvent[]): Slot[] {
    const midnight = Date.parse(`${request.arrivalDate}T00:00:00+08:00`)
    const total = stayMinutes(request)
    const layover = request.layover ?? total < 1440
    const arrival = toMinutes(request.arrival)
    const cityStart = firstRide(arrival) + AIRPORT_RIDE
    const leave = toMinutes(request.departure) - AIRPORT_BEFORE_FLIGHT - AIRPORT_RIDE
    const lastDay = Math.round((Date.parse(request.departureDate) - Date.parse(request.arrivalDate)) / 86_400_000)

    return events.flatMap((event) => {
        const from = Math.round((Date.parse(event.startsAt) - midnight) / 60_000)
        const length = Math.round((Date.parse(event.endsAt) - Date.parse(event.startsAt)) / 60_000)
        if (!(length > 0) || length > 12 * 60 || from < 0) return []
        const day = layover ? 0 : Math.floor(from / 1440)
        const start = from - day * 1440
        const end = start + length
        const road = travelMinutes(distanceKm(MAIN_STATION, event))
        let open: number
        let close: number
        if (layover) {
            open = cityStart + road
            const lastTrain = Math.floor(cityStart / 1440) * 1440 + LAST_TRAIN
            close = Math.min(arrival + total - AIRPORT_BEFORE_FLIGHT - AIRPORT_RIDE, lastTrain) - road
        } else {
            if (day > lastDay || day >= MAX_DAYS) return []
            open = day === 0 ? Math.max(cityStart + road, DAY_START) : DAY_START
            close = day === lastDay ? Math.min(DAY_END, leave) - road : EVENT_LATEST
        }
        return start >= open && end <= close ? [{ event, day, start, end }] : []
    }).sort((a, b) => a.day - b.day || a.start - b.start)
}

/** Events worth recommending: in Taiwan on those days, at a time the traveller can be there. */
export function fittingEvents(request: PlanRequest, events: TripEvent[]): TripEvent[] {
    return slotsFor(request, events).map((s) => s.event)
}

/** Fill a day around its picked events, which keep their own times. */
function fillDay(
    pool: Pool, from: { lat: number; lng: number }, startAt: number, endAt: number,
    visit: number, backTo: { lat: number; lng: number } | null, slots: Slot[],
): { stops: Stop[]; last: { lat: number; lng: number }; skipped: TripEvent[] } {
    const stops: Stop[] = []
    const skipped: TripEvent[] = []
    const had = { lunch: false, dinner: false }
    let time = startAt
    let here = from

    for (const { event, start, end } of slots) {
        const previous = stops.at(-1)
        // Two picks at overlapping times: the earlier one stays.
        if (previous?.kind === 'event' && previous.end! + travelMinutes(distanceKm(here, event)) > start) {
            skipped.push(event)
            continue
        }
        const place: PlaceRow = {
            id: `event-${event.id}`, name: event.title, type: 'event',
            lat: event.lat, lng: event.lng, address: event.address, image: event.image,
        }
        const before = fillWindow(pool, here, time, start, visit, place, had)
        stops.push(...before.stops)
        stops.push({ kind: 'event', start, end, place, prayer: nearestPrayer(place, pool.prayer) })
        if (event.halalFood && start <= 13 * 60 && end >= 12 * 60) had.lunch = true
        if (event.halalFood && start <= 19 * 60 && end >= 18 * 60) had.dinner = true
        time = end
        here = place
    }

    const after = fillWindow(pool, here, time, endAt, visit, backTo, had)
    stops.push(...after.stops)
    markMissedMeals(stops, had)
    return { stops, last: after.last, skipped }
}

/** Say so where a meal was due and nothing suitable was on the way. */
function markMissedMeals(stops: Stop[], had: { lunch: boolean; dinner: boolean }) {
    for (const [eaten, at] of [[had.lunch, 12 * 60 + 30], [had.dinner, 18 * 60 + 30]] as const) {
        const spanning = !eaten && stops.find((s) => s.start % 1440 <= at && (s.end ?? 0) % 1440 >= at)
        if (spanning) spanning.noMeal = true
    }
}

function fillWindow(
    pool: Pool, from: { lat: number; lng: number }, startAt: number, endAt: number,
    visit: number, backTo: { lat: number; lng: number } | null, had: { lunch: boolean; dinner: boolean },
): { stops: Stop[]; last: { lat: number; lng: number } } {
    const stops: Stop[] = []
    let time = startAt
    let here = from
    /** The place the last meal was chosen on the way to. */
    let heading: PlaceRow['id'] | undefined

    // Must-visit places first, then the chosen themes, then anything near.
    const wanted = (a: Attraction) => {
        if (pool.must.has(a.id)) return 1000
        if (a.id === heading) return 500
        const themed = pool.themes.includes('mix') ? a.themes.length > 0 : a.themes.some((t) => pool.themes.includes(t))
        return themed ? 8 : 0
    }

    while (time < endAt) {
        const clock = time % 1440
        const isLunch = !had.lunch && clock >= 11 * 60 && clock < 15 * 60
        const isDinner = !had.dinner && clock >= 17 * 60 && clock < 21 * 60
        if (isLunch || isDinner) {
            const next = pick(pool.attractions, pool, here, time + MEAL, visit, endAt, backTo, wanted)?.place
            const onTheWay = pool.food.filter((f) => distanceKm(here, f) <= MEAL_RADIUS_KM
                || (next && distanceKm(here, f) + distanceKm(f, next) - distanceKm(here, next) <= MEAL_DETOUR_KM))
            const meal = pick(onTheWay, pool, here, time, MEAL, endAt, backTo, () => 0)
            // With none on the way, try again from the next place.
            if (meal) {
                if (isLunch) had.lunch = true
                else had.dinner = true
                heading = next?.id
                pool.used.add(meal.place.id)
                stops.push({ kind: 'food', start: meal.start, end: meal.start + MEAL, place: meal.place, prayer: nearestPrayer(meal.place, pool.prayer), hoursUnknown: meal.unknown })
                time = meal.start + MEAL
                here = meal.place
                continue
            }
        }

        const next = pick(pool.attractions, pool, here, time, visit, endAt, backTo, wanted)
        if (!next) {
            // Nothing open right now: try again a little later.
            time += 30
            continue
        }
        pool.used.add(next.place.id)
        stops.push({ kind: 'attraction', start: next.start, end: next.start + visit, place: next.place, prayer: nearestPrayer(next.place, pool.prayer), hoursUnknown: next.unknown })
        time = next.start + visit
        here = next.place
    }

    return { stops, last: here }
}

/** Note each prayer time on the stop the traveller is at, or heading to, when it starts. */
function markPrayerTimes(stops: Stop[], pool: Pool) {
    let from = stops[0]?.start ?? 0
    for (const stop of stops) {
        const until = stop.end ?? stop.start + 1
        const due = pool.prayerTimes.filter((t) => t.at >= from && t.at < until)
        if (due.length) stop.prayerTimes = due.map(({ name, time }) => ({ name, time }))
        from = Math.max(from, until)
    }
}

/** When someone who landed at `arrival` can take the airport MRT. */
function firstRide(arrival: number): number {
    const landed = arrival + IMMIGRATION
    const clock = landed % 1440
    if (clock < FIRST_TRAIN) return landed - clock + FIRST_TRAIN
    if (clock > LAST_TRAIN) return landed - clock + 1440 + FIRST_TRAIN
    return landed
}

export function buildPlan(request: PlanRequest, rows: PlaceRow[]): Plan {
    const local = rows.filter(inTaipei)
    const attractions = attractionsFrom(local)
    const pool: Pool = {
        attractions,
        food: local.filter(isFood),
        prayer: local.filter(isPrayer),
        used: new Set(),
        must: new Set(request.mustIds),
        themes: request.themes,
        weekday: weekdayOf(request.arrivalDate),
        prayerTimes: prayerTimesFor(request.arrivalDate, 0, request.prayerSettings),
    }
    const skipped = () => attractions.filter((a) => pool.must.has(a.id) && !pool.used.has(a.id))

    const slots = slotsFor(request, request.events ?? [])
    const fitted = new Set(slots.map((s) => s.event.id))
    const skippedEvents = (request.events ?? []).filter((e) => !fitted.has(e.id))

    const total = stayMinutes(request)
    const totalDays = Math.round((Date.parse(request.departureDate) - Date.parse(request.arrivalDate)) / 86_400_000) + 1
    const arrival = toMinutes(request.arrival)
    const departure = toMinutes(request.departure)
    const landed = arrival + IMMIGRATION
    const ride = firstRide(arrival)
    const cityStart = ride + AIRPORT_RIDE
    const arrivalStops = (): Stop[] => {
        const stops: Stop[] = [{ kind: 'immigration', start: arrival, end: landed }]
        if (ride > landed) stops.push({ kind: 'wait', start: landed, end: ride })
        stops.push({ kind: 'toCity', start: ride, end: cityStart })
        return stops
    }
    // Say so when nothing else fits before the ride back.
    const rideBack = (stops: Stop[], lastEnd: number, leave: number, flight: number) => {
        if (leave - lastEnd >= 30) stops.push({ kind: 'free', start: lastEnd, end: leave })
        stops.push({ kind: 'toAirport', start: leave, end: leave + AIRPORT_RIDE })
        stops.push({ kind: 'airport', start: leave + AIRPORT_RIDE, end: flight })
    }

    // Less than a day in Taiwan: a layover.
    if (request.layover ?? total < 1440) {
        const flight = arrival + total
        const lastRideBack = Math.floor(cityStart / 1440) * 1440 + LAST_TRAIN
        const cityEnd = Math.min(flight - AIRPORT_BEFORE_FLIGHT - AIRPORT_RIDE, lastRideBack)
        const { stops: visits, skipped: clashing } = cityEnd - cityStart >= MIN_CITY_TIME
            ? fillDay(pool, MAIN_STATION, cityStart, cityEnd, LAYOVER_VISIT, MAIN_STATION, slots)
            : { stops: [] as Stop[], skipped: [] as TripEvent[] }
        skippedEvents.push(...clashing)

        if (!visits.length) {
            const stops: Stop[] = [{ kind: 'immigration', start: arrival, end: landed }, { kind: 'airport', start: landed, end: flight }]
            return { kind: 'layover', totalDays, days: [stops], skippedMust: skipped(), skippedEvents, stayAtAirport: true }
        }
        const stops = [...arrivalStops(), ...visits]
        rideBack(stops, visits[visits.length - 1].end!, cityEnd, flight)
        markPrayerTimes(stops, pool)
        return { kind: 'layover', totalDays, days: [stops], skippedMust: skipped(), skippedEvents, stayAtAirport: false }
    }

    const stays = local.filter(isStay)
    let hotel: PlaceRow | undefined
    let from: { lat: number; lng: number } = MAIN_STATION
    const count = Math.min(totalDays, MAX_DAYS)
    const days: Stop[][] = []
    for (let i = 0; i < count; i++) {
        pool.weekday = (weekdayOf(request.arrivalDate) + i) % 7
        pool.prayerTimes = prayerTimesFor(request.arrivalDate, i, request.prayerSettings)
        const first = i === 0
        const last = i === totalDays - 1
        // Be at the airport three hours before the flight home.
        const leave = departure - AIRPORT_BEFORE_FLIGHT - AIRPORT_RIDE
        const stops: Stop[] = first ? arrivalStops() : []
        const start = first ? Math.max(cityStart, DAY_START) : DAY_START
        const end = last ? Math.min(DAY_END, leave) : DAY_END
        const today = slots.filter((s) => s.day === i)
        const filled = end - start >= MIN_CITY_TIME || today.length
            ? fillDay(pool, from, start, end, VISIT, last ? MAIN_STATION : null, today)
            : { stops: [] as Stop[], last: from, skipped: [] as TripEvent[] }
        stops.push(...filled.stops)
        skippedEvents.push(...filled.skipped)

        if (!last) {
            // One hotel for the whole stay, near where the first day ends.
            hotel ??= [...stays].sort((a, b) => (distanceKm(filled.last, a) - goldBonus(a)) - (distanceKm(filled.last, b) - goldBonus(b)))[0]
            // A night spent waiting at the airport needs no hotel.
            if (hotel && !(first && ride >= 1440)) {
                const latest = filled.stops.at(-1)
                const afterEvent = latest?.kind === 'event' ? latest.end! + travelMinutes(distanceKm(filled.last, hotel)) : 0
                const checkIn = Math.max(DAY_END, first ? cityStart : 0, afterEvent)
                stops.push({ kind: 'stay', start: checkIn, place: hotel })
                from = hotel
            }
        } else if (leave < FIRST_TRAIN) {
            // Too early for the MRT: a car has to be arranged.
            stops.push({ kind: 'transfer', start: departure - AIRPORT_BEFORE_FLIGHT - AIRPORT_RIDE, end: departure - AIRPORT_BEFORE_FLIGHT })
            stops.push({ kind: 'airport', start: departure - AIRPORT_BEFORE_FLIGHT, end: departure })
        } else {
            const lastEnd = filled.stops.at(-1)?.end ?? Math.min(start, leave)
            rideBack(stops, lastEnd, Math.min(leave, Math.max(end, lastEnd)), departure)
        }
        markPrayerTimes(stops, pool)
        days.push(stops)
    }
    return { kind: 'trip', totalDays, days, skippedMust: skipped(), skippedEvents, stayAtAirport: false }
}

/** Google Maps directions through a day's places (it takes at most 9 stops between the ends). */
export function mapsRouteUrl(stops: Stop[]): string | null {
    const points = stops.filter((s) => s.place).map((s) => `${s.place!.lat},${s.place!.lng}`).slice(0, 11)
    if (!points.length) return null
    const params = new URLSearchParams({ api: '1', destination: points[points.length - 1] })
    if (points.length > 1) params.set('origin', points[0])
    if (points.length > 2) params.set('waypoints', points.slice(1, -1).join('|'))
    return `https://www.google.com/maps/dir/?${params.toString()}`
}
