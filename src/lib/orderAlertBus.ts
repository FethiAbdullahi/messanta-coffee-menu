import type { OrderAlertPayload } from './orderNotify'
import type { PrepStationId, StationId } from './orderStations'

const CHANNEL = 'messanta-station-alerts'

export type StationAlertMessage = {
  type: 'order-accepted' | 'order-paid'
  orderId: string
  targetStations: Array<StationId | PrepStationId>
  alert: OrderAlertPayload
}

export function publishStationAlert(message: StationAlertMessage) {
  try {
    const bc = new BroadcastChannel(CHANNEL)
    bc.postMessage(message)
    bc.close()
  } catch {
    /* BroadcastChannel unsupported */
  }
  try {
    localStorage.setItem(
      CHANNEL,
      JSON.stringify({ ...message, at: Date.now() })
    )
  } catch {
    /* ignore */
  }
}

export function subscribeStationAlerts(
  handler: (message: StationAlertMessage) => void
): () => void {
  let bc: BroadcastChannel | null = null
  try {
    bc = new BroadcastChannel(CHANNEL)
    bc.onmessage = (ev) => {
      const data = ev.data as StationAlertMessage
      if (data?.type && data?.alert) handler(data)
    }
  } catch {
    bc = null
  }

  const onStorage = (ev: StorageEvent) => {
    if (ev.key !== CHANNEL || !ev.newValue) return
    try {
      const data = JSON.parse(ev.newValue) as StationAlertMessage
      if (data?.type && data?.alert) handler(data)
    } catch {
      /* ignore */
    }
  }
  window.addEventListener('storage', onStorage)

  return () => {
    window.removeEventListener('storage', onStorage)
    try {
      bc?.close()
    } catch {
      /* ignore */
    }
  }
}
