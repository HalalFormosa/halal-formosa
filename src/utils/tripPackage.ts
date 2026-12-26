// What a package would have to cover: quantities only, the team sets the prices in the offer.
import type { Plan } from '@/utils/tripPlanner'

export type GroupSize = 'solo' | 'small' | 'van' | 'minibus' | 'bus' | 'large'

/** Groups this big cannot just walk into a restaurant; their meals are ordered ahead. */
export const GROUP_RANGE: Partial<Record<GroupSize, [number, number | null]>> = {
    minibus: [9, 20], bus: [21, 45], large: [46, null],
}
/** A general limit until partners tell us their seats. */
export const SEATS_PER_SITTING = 40

export interface MealDay { day: number; lunch?: number; dinner?: number }

/** When each day's meals fall: every lunch and dinner time the traveller is in Taiwan, restaurant found or not. */
export function mealDays(plan: Plan): MealDay[] {
    return plan.days.map((stops, i) => {
        const day: MealDay = { day: i + 1 }
        // Present from landing on the first day, until reaching the airport on the last.
        const from = i === 0 ? stops[0]?.start ?? 0 : 0
        const until = stops.find((s) => s.kind === 'airport')?.start ?? 24 * 60
        for (const [meal, at] of [['lunch', 12 * 60 + 30], ['dinner', 18 * 60 + 30]] as const) {
            const planned = stops.find((s) => s.kind === 'food' && (s.start % 1440 < 16 * 60) === (meal === 'lunch'))
            if (planned) day[meal] = planned.start
            else if (from <= at && until > at) day[meal] = at
        }
        return day
    })
}

export interface GuideNeed {
    days: number
    /** Days that are wholly or partly outside Taipei, which cost more. */
    daysOutside: number
    /** Nights the guide needs lodging, outside Taipei. */
    nights: number
    meals: number
    trainRides: number
}

/** One guide who travels with the group, and needs a bed and meals away from Taipei. */
export function guideNeed(plan: Plan): GuideNeed {
    const outside = plan.dayCities.map((city, i) => city !== 'taipei' || (i > 0 && plan.dayCities[i - 1] !== 'taipei'))
    const meals = mealDays(plan)
    return {
        days: plan.days.length,
        daysOutside: outside.filter(Boolean).length,
        nights: plan.days.filter((stops, i) => plan.dayCities[i] !== 'taipei' && stops.some((s) => s.kind === 'stay')).length,
        meals: meals.reduce((n, m, i) => n + (outside[i] ? Number(m.lunch !== undefined) + Number(m.dinner !== undefined) : 0), 0),
        trainRides: plan.days.flat().filter((s) => s.ride?.mode === 'hsr' || s.ride?.mode === 'train').length,
    }
}

/** Group meals are ordered a week ahead. */
export const MEAL_NOTICE_DAYS = 7
/** Shipping at the normal price; later, up to the flight, costs more. */
export const SHIPPING_NOTICE_DAYS = 2

/** The last day (YYYY-MM-DD) to change an add-on needed on `needed`. */
export function addOnDeadline(needed: string, noticeDays: number): string {
    return new Date(Date.parse(`${needed}T00:00:00Z`) - noticeDays * 86_400_000).toISOString().slice(0, 10)
}

export type AddOnState = 'open' | 'express' | 'closed'

export const mealState = (today: string, arrival: string): AddOnState =>
    today <= addOnDeadline(arrival, MEAL_NOTICE_DAYS) ? 'open' : 'closed'

export const shippingState = (today: string, departure: string): AddOnState =>
    today <= addOnDeadline(departure, SHIPPING_NOTICE_DAYS) ? 'open' : today <= departure ? 'express' : 'closed'

export type Vehicle = 'car' | 'van' | 'bigBus' | 'bigBuses'
/** Seats in a big bus; the guide takes one. */
export const BIG_BUS_SEATS = 43

/** What has to be chartered. Groups of nine or more carry luggage that only a big bus takes. */
export function vehicleFor(people: string, local: 'transit' | 'car' | 'bus'): Vehicle | null {
    if (local === 'transit') return null
    if (local === 'car') return people === 'van' ? 'van' : 'car'
    return people === 'large' ? 'bigBuses' : 'bigBus'
}
