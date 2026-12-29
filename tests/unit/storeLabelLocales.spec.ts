import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'

const read = (file: string) => JSON.parse(readFileSync(`src/locales/${file}`, 'utf8'))
const at = (messages: any, key: string): string => key.split('.').reduce((node, part) => node?.[part], messages)

// Keys that shipped with their own name as the text ("Delete Confirm", "In Stock Short").
const keys = [
    'store.deleteConfirm',
    'store.deleteSuccess',
    'store.descriptionPlaceholder',
    'store.inStockShort',
    'store.settings.senderNamePlaceholder',
    'store.settings.senderAddressPlaceholder',
    'search.details.viewLess'
]
const unfinished = /^(delete confirm|delete success|description placeholder|in stock short|sender name placeholder|sender address placeholder|view short)$/i

describe('store labels', () => {
    const en = read('en.json')

    it.each(readdirSync('src/locales').filter(f => f.endsWith('.json')))('%s has real text, not the key name', (file) => {
        const messages = read(file)
        for (const key of keys) {
            const value = at(messages, key)
            expect(value, key).toBeTruthy()
            expect(value, key).not.toMatch(unfinished)
            if (file !== 'en.json') expect(value, `${key} is still English`).not.toBe(at(en, key))
        }
    })
})
