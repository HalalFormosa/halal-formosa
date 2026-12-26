// The cities the planner covers, all on the high speed rail line. Times are estimates, in minutes.
export type CityId = 'taipei' | 'taichung' | 'tainan' | 'kaohsiung'

export interface Spot { lat: number; lng: number; name?: string; fixed?: 'airport' | 'station' }

export interface City {
    id: CityId
    name: string
    centre: Spot
    hsr: Spot
    /** Between the HSR station and the city centre. */
    transfer: number
    /** From Taoyuan HSR station. */
    fromTaoyuan: number
    address: RegExp
    /** The area to load places from. */
    box: { south: number; north: number; west: number; east: number }
}

// North to south, which is also the order they are visited in, so nobody doubles back.
export const CITY_IDS: CityId[] = ['taipei', 'taichung', 'tainan', 'kaohsiung']

export const CITIES: Record<CityId, City> = {
    taipei: {
        id: 'taipei', name: 'Taipei', transfer: 0, fromTaoyuan: 20, address: /[台臺]北市|Taipei City/i,
        centre: { lat: 25.0478, lng: 121.517, fixed: 'station' },
        hsr: { lat: 25.0478, lng: 121.517, fixed: 'station' },
        box: { south: 24.95, north: 25.22, west: 121.44, east: 121.67 },
    },
    taichung: {
        id: 'taichung', name: 'Taichung', transfer: 30, fromTaoyuan: 40, address: /[台臺]中市|Taichung/i,
        centre: { lat: 24.1369, lng: 120.685, name: 'Taichung 台中' },
        hsr: { lat: 24.1121, lng: 120.6158, name: 'HSR Taichung 高鐵台中' },
        box: { south: 24.05, north: 24.3, west: 120.55, east: 120.8 },
    },
    tainan: {
        id: 'tainan', name: 'Tainan', transfer: 35, fromTaoyuan: 90, address: /[台臺]南市|Tainan/i,
        centre: { lat: 22.9971, lng: 120.2126, name: 'Tainan 台南' },
        hsr: { lat: 22.925, lng: 120.2858, name: 'HSR Tainan 高鐵台南' },
        box: { south: 22.9, north: 23.1, west: 120.1, east: 120.32 },
    },
    kaohsiung: {
        id: 'kaohsiung', name: 'Kaohsiung', transfer: 20, fromTaoyuan: 100, address: /高雄|Kaohsiung/i,
        centre: { lat: 22.6314, lng: 120.3019, name: 'Kaohsiung 高雄' },
        hsr: { lat: 22.6873, lng: 120.3075, name: 'HSR Zuoying 高鐵左營' },
        box: { south: 22.55, north: 22.75, west: 120.24, east: 120.4 },
    },
}

export const TAOYUAN_HSR: Spot = { lat: 25.013, lng: 121.2149, name: 'HSR Taoyuan 高鐵桃園' }

const HSR: Record<string, number> = {
    'taipei-taichung': 60, 'taipei-tainan': 110, 'taipei-kaohsiung': 105,
    'taichung-tainan': 50, 'taichung-kaohsiung': 60, 'tainan-kaohsiung': 20,
}

export const hsrMinutes = (a: CityId, b: CityId) => HSR[`${a}-${b}`] ?? HSR[`${b}-${a}`] ?? 0

/** How the traveller moves between cities, and around them. */
export type Intercity = 'train' | 'hsr' | 'bus'
export type LocalRide = 'transit' | 'car' | 'bus'

const table = (t: Record<string, number>) => (a: CityId, b: CityId) => t[`${a}-${b}`] ?? t[`${b}-${a}`] ?? 0

/** Regular express train (TRA), station to station. */
export const trainMinutes = table({
    'taipei-taichung': 130, 'taipei-tainan': 260, 'taipei-kaohsiung': 300,
    'taichung-tainan': 150, 'taichung-kaohsiung': 180, 'tainan-kaohsiung': 45,
})

/** A chartered bus by road, door to door. */
export const roadMinutes = table({
    'taipei-taichung': 150, 'taipei-tainan': 240, 'taipei-kaohsiung': 280,
    'taichung-tainan': 120, 'taichung-kaohsiung': 150, 'tainan-kaohsiung': 60,
})

/** By road from Taoyuan airport. */
export const AIRPORT_ROAD: Record<CityId, number> = { taipei: 50, taichung: 130, tainan: 230, kaohsiung: 270 }
