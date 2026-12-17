/**
 * Advance order kitchen status (paid → accepted → preparing → ready → completed).
 * Uses service role so the password-gated order desk (anon key) can Accept on production.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-client-platform',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const ALLOWED: Record<string, string> = {
  paid: 'accepted',
  accepted: 'preparing',
  preparing: 'ready',
  ready: 'completed',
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

    const { data: order, error: fetchErr } = await supabase
      .from('orders')
      .select('id, status')
      .eq('id', orderId)
      .single()

    if (fetchErr || !order) {
      return new Response(JSON.stringify({ error: 'Order not found' }), {
        status: 404,
        headers: { ...cors, 'Content-Type': 'application/json' },
      })
    }

    const expected = ALLOWED[order.status as string]
    if (!expected || expected !== nextStatus) {
      return new Response(
        JSON.stringify({
          error: `Invalid transition: ${order.status} → ${nextStatus}`,
        }),
        {
          status: 409,
          headers: { ...cors, 'Content-Type': 'application/json' },
        }
      )
    }

    const { data: updated, error: updateErr } = await supabase
      .from('orders')
      .update({ status: nextStatus, updated_at: new Date().toISOString() })
      .eq('id', orderId)
      .eq('status', order.status)
      .select('*')
      .maybeSingle()

    if (updateErr) {
      return new Response(JSON.stringify({ error: updateErr.message }), {
        status: 500,
        headers: { ...cors, 'Content-Type': 'application/json' },
      })
    }
    if (!updated) {
      return new Response(
        JSON.stringify({ error: 'Order status changed — refresh and try again' }),
        {
          status: 409,
          headers: { ...cors, 'Content-Type': 'application/json' },
        }
      )
    }

    return new Response(JSON.stringify({ order: updated }), {
      status: 200,
      headers: { ...cors, 'Content-Type': 'application/json' },
    })
  } catch (err) {
    return new Response(
      JSON.stringify({ error: (err as Error).message || 'Advance failed' }),
      {
        status: 500,
        headers: { ...cors, 'Content-Type': 'application/json' },
      }
    )
  }
})
