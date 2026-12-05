import { createAnimation } from '@ionic/vue'

// Crop modal leaves by fading in place (instead of sliding down), so the scan
// progress screen dissolves into what is underneath rather than being pulled away.
export const fadeOutLeave = (baseEl: HTMLElement) => {
  const root = baseEl.shadowRoot || baseEl
  const wrapper = root.querySelector('.modal-wrapper')
  const backdrop = root.querySelector('ion-backdrop')
  const group = createAnimation().duration(450).easing('ease-out')
  if (wrapper) group.addAnimation(createAnimation().addElement(wrapper).fromTo('opacity', '1', '0'))
  if (backdrop) group.addAnimation(createAnimation().addElement(backdrop).fromTo('opacity', 'var(--backdrop-opacity)', '0'))
  return group
}
