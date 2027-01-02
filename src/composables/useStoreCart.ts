import { ref, computed, watch } from 'vue'

export interface CartItem {
  productId: string
  name: string
  price: number
  quantity: number
  image?: string
  /** Set for products sold in sizes: each size is its own line. */
  size?: string
}

/** Tells cart lines apart: the same product in two sizes is two lines. */
export const cartLineKey = (item: { productId: string; size?: string }) => `${item.productId}|${item.size ?? ''}`

const CART_KEY = 'hf_store_cart'

function loadCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_KEY)
    return raw ? JSON.parse(raw) : []
  } catch {
    return []
  }
}

const items = ref<CartItem[]>(loadCart())

function persist() {
  localStorage.setItem(CART_KEY, JSON.stringify(items.value))
}

watch(items, persist, { deep: true })

export function useStoreCart() {
  const cartCount = computed(() =>
    items.value.reduce((sum, i) => sum + i.quantity, 0)
  )

  const cartTotal = computed(() =>
    items.value.reduce((sum, i) => sum + i.price * i.quantity, 0)
  )

  function addItem(product: { id: string; name: string; price: number; image?: string; size?: string }, qty = 1) {
    const key = cartLineKey({ productId: product.id, size: product.size })
    const existing = items.value.find(i => cartLineKey(i) === key)
    if (existing) {
      existing.quantity += qty
    } else {
      items.value.push({
        productId: product.id,
        name: product.name,
        price: product.price,
        quantity: qty,
        image: product.image,
        size: product.size
      })
    }
  }

  /** Without a size, every line of the product goes. */
  function removeItem(productId: string, size?: string) {
    items.value = items.value.filter(i => i.productId !== productId || (size !== undefined && i.size !== size))
  }

  function updateQty(productId: string, qty: number, size?: string) {
    const key = cartLineKey({ productId, size })
    const item = items.value.find(i => cartLineKey(i) === key)
    if (!item) return
    if (qty <= 0) items.value = items.value.filter(i => cartLineKey(i) !== key)
    else item.quantity = qty
  }

  function clearCart() {
    items.value = []
  }

  return {
    items,
    cartCount,
    cartTotal,
    addItem,
    removeItem,
    updateQty,
    clearCart
  }
}
