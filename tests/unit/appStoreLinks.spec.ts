import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const APP_STORE_ID = '6771660859'

const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8')

describe('iOS App Store ID', () => {
    it('is set in the Safari smart banner meta tag', () => {
        const meta = read('index.html').match(/name="apple-itunes-app" content="app-id=([^,"]+)/)
        expect(meta?.[1]).toBe(APP_STORE_ID)
    })

    it.each([
        'src/App.vue',
        'src/components/SmartAppBanner.vue',
        'src/components/ForceUpdateModal.vue',
    ])('is used by every App Store link in %s', (file) => {
        const ids = [...read(file).matchAll(/(?:apps|itunes)\.apple\.com\/[\w/-]*?id(\w+)/g)].map((m) => m[1])
        expect(ids.length).toBeGreaterThan(0)
        expect(ids).toEqual(ids.map(() => APP_STORE_ID))
    })
})
