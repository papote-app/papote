import type { Directive } from 'vue'

export const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)

/**
 * Many Android keyboards ignore autocomplete="off" and still suggest words, which gives answers away.
 * Chromium reports an input that was ever a password field as "visible password", where keyboards
 * offer no suggestions. The text stays readable. Works for <input> only, not for <textarea>.
 */
export const vNoSuggestions: Directive<HTMLInputElement> = {
  beforeMount(el) {
    if (!isAndroid) return
    el.type = 'password'
    el.type = 'text'
  },
}
