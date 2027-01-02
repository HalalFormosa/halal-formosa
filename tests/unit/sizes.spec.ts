import { describe, expect, it, beforeEach } from 'vitest'
import { cleanSizes, productSizes } from '@/utils/sizes'
import { useStoreCart } from '@/composables/useStoreCart'

describe('sizes', () => {
  it('cleans the seller rows', () => {
    expect(cleanSizes([{ size: ' M ', stock: '2' }, { size: '', stock: 5 }, { size: 'M', stock: 9 }, { size: 'L', stock: -1 }]))
      .toEqual([{ size: 'M', stock: 2 }, { size: 'L', stock: 0 }])
  })

  it('reads a product without the column as having no sizes', () => {
    expect(productSizes({})).toEqual([])
  })
})

describe('cart with sizes', () => {
  const shirt = { id: 'a', name: 'Shirt', price: 100 }
  beforeEach(() => useStoreCart().clearCart())

  it('keeps two sizes of one product as separate lines', () => {
    const cart = useStoreCart()
    cart.addItem({ ...shirt, size: 'M' })
    cart.addItem({ ...shirt, size: 'L' }, 2)
    cart.addItem({ ...shirt, size: 'M' })
    expect(cart.items.value.map(i => [i.size, i.quantity])).toEqual([['M', 2], ['L', 2]])
    cart.updateQty('a', 5, 'L')
    cart.removeItem('a', 'M')
    expect(cart.items.value.map(i => [i.size, i.quantity])).toEqual([['L', 5]])
  })

  it('removes every line of a product when no size is given', () => {
    const cart = useStoreCart()
    cart.addItem({ ...shirt, size: 'M' })
    cart.addItem({ ...shirt, size: 'L' })
    cart.removeItem('a')
    expect(cart.items.value).toEqual([])
  })
})
