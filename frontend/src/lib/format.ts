const whole = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
const exact = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

/** Formats integer cents as USD: `$100`, or `$12.50` when there are cents. */
export function formatUsd(cents: number): string {
  return cents % 100 === 0 ? whole.format(cents / 100) : exact.format(cents / 100)
}

const count = new Intl.NumberFormat('en-US')

export function formatCount(n: number): string {
  return count.format(n)
}

/** `1 seat`, `3 seats`. */
export function pluralSeats(n: number): string {
  return `${formatCount(n)} ${n === 1 ? 'seat' : 'seats'}`
}

/** Whole seconds left, rounded up so the timer reads 1 until it really is 0. */
export function secondsLeft(ms: number): number {
  return Math.ceil(ms / 1000)
}
