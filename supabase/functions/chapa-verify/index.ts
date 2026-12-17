/**
 * Return-URL safety net: verify payment with Chapa if webhook is delayed.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import { chapaVerify, corsHeaders } from '../_shared/chapa.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders() })
  }

  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
    })
  }

  try {
    const url = new URL(req.url)
    let txRef = url.searchParams.get('tx_ref') || ''
    const orderId = url.searchParams.get('order_id') || ''

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    if (!txRef && orderId) {
      const { data } = await supabase.from('orders').select('tx_ref').eq('id', orderId).single()
      txRef = data?.tx_ref || ''
    }

    if (!txRef) {
      return new Response(JSON.stringify({ paid: false, error: 'tx_ref or order_id required' }), {
        status: 400,
        headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
      })
    }

    const { data: orderRow } = await supabase
      .from('orders')
      .select('id, total, currency, tx_ref')
      .eq('tx_ref', txRef)
      .maybeSingle()

    const verified = await chapaVerify(txRef)
    if (!verified.ok) {
      return new Response(JSON.stringify({ paid: false, status: verified.status }), {
        status: 200,
        headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
      })
    }

    if (!orderRow) {
      return new Response(JSON.stringify({ paid: false, error: 'order_not_found' }), {
        status: 200,
        headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
      })
    }

    const { data, error } = await supabase.rpc('confirm_order_payment', {
      p_tx_ref: txRef,
      p_chapa_ref: verified.reference || null,
      p_payment_reference: verified.reference || null,
      p_payment_channel: 'chapa',
      p_payload: {
        verify: verified.raw,
        source: 'return_url',
        verified_amount: verified.amount,
      },
      // Match RPC against our order total (Chapa amount formats can disagree)
      p_amount: Number(orderRow.total),
      p_currency: orderRow.currency || verified.currency || 'ETB',
    })

    if (error) {
      return new Response(JSON.stringify({ paid: false, error: error.message }), {
        status: 500,
        headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
      })
    }

    return new Response(JSON.stringify({ paid: true, order: data }), {
      status: 200,
      headers: { ...corsHeaders(), 'Content-Type': 'application/json' },
    })
  } catch (err) {
    console.error('[chapa-verify]', err)
    return new Response(
      JSON.stringify({ paid: false, error: (err as Error).message }),
      { status: 500, headers: { ...corsHeaders(), 'Content-Type': 'application/json' } }
    )
  }
})
