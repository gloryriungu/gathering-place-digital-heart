import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigins = [
  'https://tot.co.ke',
  'https://stg.tot.co.ke',
  'http://localhost:5173',
  'https://id-preview--1002bdcc-1ba9-4425-9337-cf483dae12d9.lovable.app',
  'https://1002bdcc-1ba9-4425-9337-cf483dae12d9.lovableproject.com',
];

function getCorsHeaders(req: Request) {
  const origin = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': allowedOrigins.includes(origin) ? origin : allowedOrigins[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Credentials': 'true',
  };
}

const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 10;
const ENDPOINT_NAME = 'verify-shop-payment';

async function checkRateLimit(
  supabase: any,
  identifier: string
): Promise<{ allowed: boolean; retryAfter?: number }> {
  const now = new Date();
  const windowStart = new Date(now.getTime() - RATE_LIMIT_WINDOW_MS);

  const { data: existingRequests, error: fetchError } = await supabase
    .from('rate_limit_tracking')
    .select('id, request_count, window_start')
    .eq('identifier', identifier)
    .eq('endpoint', ENDPOINT_NAME)
    .gte('window_start', windowStart.toISOString())
    .order('window_start', { ascending: false })
    .limit(1);

  if (fetchError) {
    console.error('Rate limit check error:', fetchError);
    return { allowed: true };
  }

  if (existingRequests && existingRequests.length > 0) {
    const record = existingRequests[0];
    if (record.request_count >= MAX_REQUESTS_PER_WINDOW) {
      const windowEnd = new Date(new Date(record.window_start).getTime() + RATE_LIMIT_WINDOW_MS);
      const retryAfter = Math.ceil((windowEnd.getTime() - now.getTime()) / 1000);
      console.warn('Shop payment verification rate limit reached');
      return { allowed: false, retryAfter: Math.max(retryAfter, 1) };
    }
    await supabase
      .from('rate_limit_tracking')
      .update({ request_count: record.request_count + 1 })
      .eq('id', record.id);
  } else {
    await supabase
      .from('rate_limit_tracking')
      .insert({
        identifier,
        endpoint: ENDPOINT_NAME,
        request_count: 1,
        window_start: now.toISOString()
      });
  }

  return { allowed: true };
}

function getClientIP(req: Request): string {
  const forwardedFor = req.headers.get('x-forwarded-for');
  if (forwardedFor) return forwardedFor.split(',')[0].trim();
  const realIP = req.headers.get('x-real-ip');
  if (realIP) return realIP;
  return 'unknown';
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseClient = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  );

  const clientIP = getClientIP(req);
  const rateLimitResult = await checkRateLimit(supabaseClient, clientIP);
  
  if (!rateLimitResult.allowed) {
    console.warn('Shop payment verification blocked by rate limit');
    return new Response(
      JSON.stringify({ 
        error: 'Too many verification attempts. Please wait before trying again.',
        retry_after: rateLimitResult.retryAfter
      }),
      { 
        status: 429, 
        headers: { 
          ...corsHeaders, 
          'Content-Type': 'application/json',
          'Retry-After': String(rateLimitResult.retryAfter)
        } 
      }
    );
  }

  try {
    const { reference } = await req.json();
    if (typeof reference !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reference)) {
      return new Response(
        JSON.stringify({ error: 'Reference is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { data: order, error: orderFetchError } = await supabaseClient
      .from('shop_orders')
      .select('*')
      .eq('id', reference)
      .maybeSingle();

    if (orderFetchError || !order) {
      return new Response(
        JSON.stringify({ error: 'Order not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const expectedReference = order.paystack_reference || order.transaction_reference || order.id;
    if (reference !== expectedReference) {
      return new Response(
        JSON.stringify({ error: 'Payment reference does not match this order' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const paystackSecretKey = Deno.env.get('PAYSTACK_SECRET_KEY');
    const verifyResponse = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: {
          'Authorization': `Bearer ${paystackSecretKey}`,
        },
      }
    );

    const verifyData = await verifyResponse.json();

    if (!verifyResponse.ok || !verifyData.status) {
      return new Response(
        JSON.stringify({ error: 'Payment verification failed' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (verifyData.data.reference !== expectedReference) {
      return new Response(
        JSON.stringify({ error: 'Payment reference does not match this order' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const paystackStatus = verifyData.data.status;
    if (
      paystackStatus === 'success' &&
      (verifyData.data.currency !== 'KES' || verifyData.data.amount !== Math.round(Number(order.total_amount) * 100))
    ) {
      return new Response(
        JSON.stringify({ error: 'Verified payment does not match the order amount' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    let transactionStatus = 'pending';
    if (paystackStatus === 'success') transactionStatus = 'completed';
    else if (paystackStatus === 'failed') transactionStatus = 'failed';

    const { data: updatedOrder, error: updateError } = await supabaseClient
      .from('shop_orders')
      .update({
        transaction_status: transactionStatus,
        payment_channel: verifyData.data.channel,
        paystack_reference: verifyData.data.reference,
        transaction_reference: verifyData.data.reference,
        updated_at: new Date().toISOString()
      })
      .eq('id', order.id)
      .select('id, order_number, total_amount, payment_channel, transaction_status')
      .single();

    if (updateError) {
      console.error('Shop order payment status could not be updated');
      return new Response(
        JSON.stringify({ error: 'Failed to update order status' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    let digitalPurchases = [];
    let hasDigitalProducts = false;
    
    if (transactionStatus === 'completed') {
      try {
        const deliverUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/deliver-digital-product`;
        
        const deliverResponse = await fetch(deliverUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`
          },
          body: JSON.stringify({
            action: 'grant_access',
            orderId: order.id,
            customerEmail: order.customer_email,
            userId: order.user_id
          })
        });

        const deliverData = await deliverResponse.json();
        if (deliverData.success) {
          digitalPurchases = deliverData.digital_purchases || [];
          hasDigitalProducts = deliverData.has_digital_products || false;
        }
      } catch {
        console.error('Digital purchase access could not be granted');
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          status: transactionStatus === 'completed' ? 'success' : 'failed',
          amount: verifyData.data.amount / 100,
          currency: verifyData.data.currency,
          reference: verifyData.data.reference,
          paid_at: verifyData.data.paid_at,
          channel: verifyData.data.channel,
          order: {
            id: updatedOrder.id,
            order_number: updatedOrder.order_number,
            total_amount: updatedOrder.total_amount,
            payment_channel: updatedOrder.payment_channel,
            transaction_status: updatedOrder.transaction_status,
          },
          digital_purchases: digitalPurchases,
          has_digital_products: hasDigitalProducts
        }
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch {
    console.error('Shop payment verification could not be processed');
    return new Response(
      JSON.stringify({ error: 'Shop payment verification could not be processed' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});