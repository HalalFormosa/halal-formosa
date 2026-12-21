import { onBeforeUnmount, ref } from 'vue'

/** The current time as a ref, so a page that stays open reacts when an event opens or ends. */
export function useClock(everyMs = 5000) {
  const now = ref(Date.now())
  const timer = setInterval(() => { now.value = Date.now() }, everyMs)
  onBeforeUnmount(() => clearInterval(timer))
  return now
}
