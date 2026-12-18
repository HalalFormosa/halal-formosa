/**
 * Header of the page on screen, for a top toast's `positionAnchor`:
 * the message then sits just below the header and never covers the back button.
 */
export function visibleHeader(): HTMLElement | undefined {
  const headers = document.querySelectorAll<HTMLElement>('.ion-page:not(.ion-page-hidden) > ion-header')
  return Array.from(headers).filter(h => h.offsetHeight > 0).pop()
}
