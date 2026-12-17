/**
 * Master switch for Chapa / Pay buttons.
 * Flip to `false` only for full demo lockout.
 */
export const PAYMENTS_ENABLED = true

/**
 * While seated guests adopt QR + pay, only takeaway QR sessions can pay online.
 * Set to `false` when table payments should open for everyone.
 */
export const PAYMENTS_TAKEAWAY_ONLY = true

/** Whether the current guest may use Pay (product card, cart, checkout). */
export function canUsePayments(isTakeaway: boolean): boolean {
  if (!PAYMENTS_ENABLED) return false
  if (PAYMENTS_TAKEAWAY_ONLY) return isTakeaway
  return true
}

/** Tooltip / title when Pay is blocked. */
export function paymentsDisabledReason(isTakeaway: boolean): string | undefined {
  if (!PAYMENTS_ENABLED) return 'Demo — payments coming soon'
  if (PAYMENTS_TAKEAWAY_ONLY && !isTakeaway) {
    return 'Online pay is takeaway-only for now — please pay at the counter for table orders'
  }
  return undefined
}
