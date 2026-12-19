export const TIP_PRESETS = [10, 20, 50, 100] as const

export function parseTipNote(notes: string | null | undefined): {
  waiterName: string | null
  tipAmount: number
} {
  const match = String(notes || '').match(/\[\[tip:(\d+(?:\.\d+)?)(?:\|([^\]|]+))?\]\]/)
  if (!match) return { waiterName: null, tipAmount: 0 }
  return {
    tipAmount: Number(match[1]) || 0,
    waiterName: match[2]?.trim() || null,
  }
}

export function tipNote(waiterName: string | null, tipAmount: number, notes?: string | null): string | null {
  const base = (notes || '').replace(/\n?\[\[tip:[^\]]*\]\]/g, '').trim()
  if (tipAmount <= 0) return base || null
  const tag = `[[tip:${tipAmount}${waiterName ? `|${waiterName}` : ''}]]`
  return [base, tag].filter(Boolean).join('\n')
}

export function tipNeedsWaiterName(waiterName: string, tipAmount: number): boolean {
  return tipAmount > 0 && waiterName.trim().length === 0
}

export function resolveTip(waiterName: string, tipAmount: number): {
  waiterName: string | null
  tipAmount: number
} {
  const tip = Math.round(Math.max(0, tipAmount) * 100) / 100
  const name = waiterName.trim()
  if (tip > 0 && !name) {
    throw new Error('Enter the waiter name for the tip')
  }
  return { waiterName: tip > 0 ? name : null, tipAmount: tip }
}
