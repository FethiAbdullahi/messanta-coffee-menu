/**
 * Cashier Accept moves the whole order to accepted.
 * Barista, kitchen, and juice then advance only their own station_progress.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-client-platform',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const PREP = ['kitchen', 'barista', 'juice'] as const
type Prep = (typeof PREP)[number]
type Step = 'accepted' | 'preparing' | 'ready' | 'completed'

const NEXT: Record<string, Step> = {
  accepted: 'preparing',
  preparing: 'ready',
  ready: 'completed',
}

function isPrep(value: unknown): value is Prep {
  return value === 'kitchen' || value === 'barista' || value === 'juice'
}

function isStep(value: unknown): value is Step {
  return value === 'accepted' || value === 'preparing' || value === 'ready' || value === 'completed'
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: cors })
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...cors, 'Content-Type': 'application/json' },
    })
  }

  try {
    const body = await req.json().catch(() => ({}))
    const orderId = String(body.orderId || body.p_order_id || '')
    const nextStatus = String(body.status || body.p_new_status || '')
    const station = isPrep(body.station) ? body.station : null
    const stations = Array.isArray(body.stations) ? body.stations.filter(isPrep) : []

    if (!orderId || !nextStatus) {
      return new Response(JSON.stringify({ error: 'orderId and status required' }), {
        status: 400,
        headers: { ...cors, 'Content-Type': 'application/json' },
      })
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '')
    const { data: userData, error: userErr } = await supabase.auth.getUser(token)
    const claim = userData.user?.app_metadata?.staff_station
    const jsonHeaders = { ...cors, 'Content-Type': 'application/json' }
    if (userErr || !userData.user || (claim !== 'cashier' && !isPrep(claim))) {
      return new Response(JSON.stringify({ error: 'Sign in on this station is required' }), {
        status: 401,
        headers: jsonHeaders,
      })
    }
    if (station && station !== claim) {
      return new Response(JSON.stringify({ error: 'This station cannot move another station’s ticket' }), {
        status: 403,
        headers: jsonHeaders,
      })
    }
    if (!station && claim !== 'cashier') {
      return new Response(JSON.stringify({ error: 'Only the cashier can accept an order' }), {
        status: 403,
        headers: jsonHeaders,
      })
    }

    const { data: order, error: fetchErr } = await supabase
      .from('orders')
      .select('id, status, station_progress')
      .eq('id', orderId)
      .single()

    if (fetchErr || !order) {
      return new Response(JSON.stringify({ error: 'Order not found' }), {
        status: 404,
        headers: { ...cors, 'Content-Type': 'application/json' },
      })
    }

    if (!station && order.status === 'paid' && nextStatus === 'accepted') {
      const progress: Record<string, Step> = {}
      for (const name of stations.length ? stations : PREP) progress[name] = 'accepted'
      const { data: updated, error: updateErr } = await supabase
        .from('orders')
        .update({
          status: 'accepted',
          station_progress: progress,
          updated_at: new Date().toISOString(),
        })
        .eq('id', orderId)
        .eq('status', 'paid')
        .select('*')
        .maybeSingle()
      if (updateErr) {
        return new Response(JSON.stringify({ error: updateErr.message }), { status: 500, headers: jsonHeaders })
      }
      if (!updated) {
        return new Response(JSON.stringify({ error: 'Order status changed — refresh and try again' }), {
          status: 409,
          headers: jsonHeaders,
        })
      }
      return new Response(JSON.stringify({ order: updated }), { status: 200, headers: jsonHeaders })
    }

    if (!station) {
      return new Response(JSON.stringify({ error: 'This station cannot move another station’s ticket' }), {
        status: 409,
        headers: jsonHeaders,
      })
    }

    if (!['accepted', 'preparing', 'ready'].includes(order.status)) {
      return new Response(JSON.stringify({ error: `Order is ${order.status} and cannot be moved here` }), {
        status: 409,
        headers: jsonHeaders,
      })
    }

    const stored =
      order.station_progress && typeof order.station_progress === 'object'
        ? { ...(order.station_progress as Record<string, string>) }
        : {}
    const progress: Record<string, Step> = {}
    for (const [key, value] of Object.entries(stored)) {
      if (isPrep(key) && isStep(value)) progress[key] = value
    }

    const involved = stations.length ? stations : [station]
    if (Object.keys(progress).length === 0) {
      const seed: Step =
        order.status === 'preparing' || order.status === 'ready' ? order.status : 'accepted'
      for (const name of involved) progress[name] = seed
    }
    if (!progress[station]) progress[station] = 'accepted'

    const current = progress[station]
    if (NEXT[current] !== nextStatus) {
      return new Response(
        JSON.stringify({ error: `Invalid transition for ${station}: ${current} → ${nextStatus}` }),
        { status: 409, headers: jsonHeaders }
      )
    }

    progress[station] = nextStatus as Step
    for (const name of involved) {
      if (!progress[name]) progress[name] = 'accepted'
    }
    const allDone = involved.every((name) => progress[name] === 'completed')

    const { data: updated, error: updateErr } = await supabase
      .from('orders')
      .update({
        station_progress: progress,
        status: allDone ? 'completed' : 'accepted',
        updated_at: new Date().toISOString(),
      })
      .eq('id', orderId)
      .select('*')
      .maybeSingle()

    if (updateErr) {
      return new Response(JSON.stringify({ error: updateErr.message }), { status: 500, headers: jsonHeaders })
    }
    if (!updated) {
      return new Response(JSON.stringify({ error: 'Order status changed — refresh and try again' }), {
        status: 409,
        headers: jsonHeaders,
      })
    }

    return new Response(JSON.stringify({ order: updated }), { status: 200, headers: jsonHeaders })
  } catch (err) {
    return new Response(JSON.stringify({ error: (err as Error).message || 'Advance failed' }), {
      status: 500,
      headers: { ...cors, 'Content-Type': 'application/json' },
    })
  }
})
