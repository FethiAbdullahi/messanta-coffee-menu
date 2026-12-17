/** Unlock audio on first user gesture (required by browsers). */
let audioCtx: AudioContext | null = null

export function unlockOrderAudio() {
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
    }
    if (audioCtx.state === 'suspended') void audioCtx.resume()
  } catch {
    /* ignore */
  }
}

/** Louder multi-tone alert — works without an audio file. */
export function playOrderChime() {
  try {
    unlockOrderAudio()
    if (!audioCtx) return
    const ctx = audioCtx
    const now = ctx.currentTime

    const beep = (
      freq: number,
      start: number,
      dur: number,
      type: OscillatorType = 'square',
      peak = 0.45
    ) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(freq, start)
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(start)
      osc.stop(start + dur + 0.05)
    }

    // Three attention bursts
    beep(880, now, 0.28, 'square', 0.5)
    beep(1174, now + 0.32, 0.32, 'square', 0.55)
    beep(988, now + 0.7, 0.35, 'square', 0.5)
    beep(1318, now + 1.1, 0.4, 'sawtooth', 0.35)
  } catch {
    /* ignore */
  }
}

export async function ensureNotifyPermission(): Promise<boolean> {
  if (typeof Notification === 'undefined') return false
  if (Notification.permission === 'granted') return true
  if (Notification.permission === 'denied') return false
  try {
    const res = await Notification.requestPermission()
    return res === 'granted'
  } catch {
    return false
  }
}

export type OrderAlertPayload = {
  orderNumber: number
  stationLabel: string
  customerName?: string | null
  tableNumber?: number | null
  summary: string
  headline?: string
}

export function notifyNewOrder(opts: OrderAlertPayload) {
  playOrderChime()
  if (typeof Notification === 'undefined') return
  if (Notification.permission !== 'granted') return
  try {
    const who = opts.customerName?.trim() || 'Guest'
    const where =
      opts.tableNumber != null ? ` · Table ${opts.tableNumber}` : ''
    const n = new Notification(opts.headline || `Messanta · ${opts.stationLabel}`, {
      body: `${who}${where}\n#${opts.orderNumber} · ${opts.summary}`,
      tag: `messanta-order-${opts.orderNumber}-${Date.now()}`,
      requireInteraction: true,
      silent: false,
    })
    window.setTimeout(() => n.close(), 12_000)
  } catch {
    /* ignore */
  }
}
