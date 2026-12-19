import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { storeProductLink, storeLink, storeDropLink } from '@/utils/shareStoreLink'
import { deepLinkToPath } from '@/utils/urlHost'

describe('marketplace share links', () => {
  it('open the matching page in the app', () => {
    expect(deepLinkToPath(storeProductLink('abc-1'))).toBe('/store/product/abc-1')
    expect(deepLinkToPath(storeLink('abc-2'))).toBe('/store/merchant/abc-2')
    expect(deepLinkToPath(storeDropLink('abc-3'))).toBe('/store/drop/abc-3')
  })

  it('are covered by the iPhone universal link paths', () => {
    const aasa = JSON.parse(readFileSync('public/.well-known/apple-app-site-association', 'utf-8'))
    const paths: string[] = aasa.applinks.details[0].paths
    expect(paths).toContain('/store/product/*')
    expect(paths).toContain('/store/merchant/*')
    expect(paths).toContain('/store/drop/*')
  })
})
