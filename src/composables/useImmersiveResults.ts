import { onMounted, onUnmounted, ref, watch, type Ref } from 'vue'

/** Layout of an immersive scan result: a photo behind a transparent header, sized
 *  to leave the "peek" part of the details sheet visible under it. */
export function useImmersiveResults(immersive: Ref<boolean>) {
  const headerRef = ref<any>(null)
  const contentRef = ref<any>(null)
  const peekRef = ref<HTMLElement | null>(null)

  const isScrolled = ref(false)
  function handleScroll(ev: any) {
    // The photo starts right under the header, so turn it solid as soon as anything moves.
    isScrolled.value = ev.detail.scrollTop > 8
  }
  watch(immersive, () => { isScrolled.value = false })

  // The header floats over the results and its height varies (status bar, ad banner
  // loading or collapsing), so measure it to know where the photo can start.
  const headerHeight = ref(0)
  let headerObserver: ResizeObserver | null = null

  // The photo takes whatever height is left above the peek part of the sheet.
  const heroHeight = ref(0)
  // Once the user taps in that area (info, answer) the photo stops resizing under them.
  const peekTouched = ref(false)
  let peekObserver: ResizeObserver | null = null
  function sizeHero() {
    const content: HTMLElement | undefined = contentRef.value?.$el
    const peek = peekRef.value
    if (!content?.clientHeight || !peek?.offsetHeight) return
    if (peekTouched.value && heroHeight.value) return
    // 24 = how far the sheet overlaps the photo; offsetTop is the sheet's top padding
    const left = content.clientHeight + 24 - (peek.offsetTop + peek.offsetHeight)
    heroHeight.value = Math.round(Math.max(left, content.clientHeight * 0.4))
  }

  onMounted(() => {
    if (typeof ResizeObserver === 'undefined') return
    const header: HTMLElement | undefined = headerRef.value?.$el
    if (header) {
      headerObserver = new ResizeObserver(() => {
        // A page kept hidden in the router stack measures 0; keep the last real height.
        if (header.offsetHeight) headerHeight.value = header.offsetHeight
      })
      headerObserver.observe(header)
    }
    peekObserver = new ResizeObserver(sizeHero)
    if (peekRef.value) peekObserver.observe(peekRef.value)
    if (contentRef.value?.$el) peekObserver.observe(contentRef.value.$el)
  })
  // The sheet may only be rendered once there is a result
  watch(peekRef, (el, old) => {
    if (old) peekObserver?.unobserve(old)
    if (el) peekObserver?.observe(el)
  }, { flush: 'post' })
  onUnmounted(() => {
    headerObserver?.disconnect()
    peekObserver?.disconnect()
  })

  return { headerRef, contentRef, peekRef, isScrolled, handleScroll, headerHeight, heroHeight, peekTouched }
}
