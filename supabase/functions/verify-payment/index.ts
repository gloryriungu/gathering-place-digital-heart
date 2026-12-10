import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { getAuthenticatedUser } from "../_shared/auth.ts";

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

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { reference } = await req.json();
    if (typeof reference !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(reference)) {
      return new Response(
        JSON.stringify({ error: 'Reference is required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    );

    const { data: contribution, error: fetchError } = await supabaseClient
      .from('contributions')
      .select('id, amount, contribution_type, member_id, donor_email, donor_phone, payment_channel, save_details, paystack_reference, transaction_reference')
      .eq('id', reference)
      .maybeSingle();

    if (fetchError || !contribution) {
      return new Response(
        JSON.stringify({ error: 'Contribution record not found' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const storedReference = contribution.paystack_reference || contribution.transaction_reference || contribution.id;
    if (reference !== storedReference) {
      return new Response(
        JSON.stringify({ error: 'Payment reference does not match this contribution' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const paystackSecretKey = Deno.env.get('PAYSTACK_SECRET_KEY');

    const paystackResponse = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${paystackSecretKey}`,
          'Content-Type': 'application/json',
        },
      }
    );

    const paystackData = await paystackResponse.json();

    if (!paystackResponse.ok || !paystackData.status) {
      return new Response(
        JSON.stringify({ error: 'Payment verification failed' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const transactionData = paystackData.data;

    if (transactionData.reference !== storedReference) {
      return new Response(
        JSON.stringify({ error: 'Payment reference does not match this contribution' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (
      transactionData.status === 'success' &&
      (transactionData.currency !== 'KES' || transactionData.amount !== Math.round(Number(contribution.amount) * 100))
    ) {
      return new Response(
        JSON.stringify({ error: 'Verified payment does not match the contribution amount' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const isSuccessful = transactionData.status === 'success';
    const transactionStatus = isSuccessful ? 'completed' : 
                             transactionData.status === 'failed' ? 'failed' :
                             transactionData.status === 'abandoned' ? 'failed' : 'pending';

    const { error: updateError } = await supabaseClient
      .from('contributions')
      .update({
        transaction_status: transactionStatus,
        paystack_reference: transactionData.reference,
        transaction_reference: transactionData.reference,
        notes: transactionData.gateway_response || null
      })
      .eq('id', contribution.id);

    if (updateError) {
      console.error('Contribution payment status could not be updated');
    }

    if (isSuccessful && contribution.save_details && contribution.member_id) {
      const { data: member } = await supabaseClient
        .from('members')
        .select('user_id')
        .eq('id', contribution.member_id)
        .single();

      if (member?.user_id) {
        const existingQuery = contribution.payment_channel === 'mobile_money'
          ? { phone_number: contribution.donor_phone }
          : { authorization_code: transactionData.authorization?.authorization_code };

        const { data: existing } = await supabaseClient
          .from('saved_payment_methods')
          .select('id')
          .eq('user_id', member.user_id)
          .match(existingQuery)
          .maybeSingle();

        if (!existing) {
          const paymentMethodData: any = {
            user_id: member.user_id,
            email: contribution.donor_email
          };

          if (contribution.payment_channel === 'mobile_money') {
            paymentMethodData.phone_number = contribution.donor_phone;
          } else if (transactionData.authorization) {
            paymentMethodData.card_last4 = transactionData.authorization.last4;
            paymentMethodData.card_type = transactionData.authorization.card_type;
            paymentMethodData.authorization_code = transactionData.authorization.authorization_code;
          }

          const { count } = await supabaseClient
            .from('saved_payment_methods')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', member.user_id);

          paymentMethodData.is_default = (count === 0);

          await supabaseClient
            .from('saved_payment_methods')
            .insert(paymentMethodData);

          console.log('A payment method was saved');
        }
      }
    }

    let isContributionOwner = false;
    const authenticatedUser = await getAuthenticatedUser(req);
    if (authenticatedUser) {
      if (contribution.member_id) {
        const { data: member } = await supabaseClient
          .from('members')
          .select('user_id')
          .eq('id', contribution.member_id)
          .maybeSingle();
        isContributionOwner = member?.user_id === authenticatedUser.id;
      }

      if (
        !isContributionOwner && authenticatedUser.email_confirmed_at && authenticatedUser.email &&
        contribution.donor_email?.toLowerCase() === authenticatedUser.email.toLowerCase()
      ) {
        isContributionOwner = true;
      }
    }

    const responseData: Record<string, unknown> = {
      status: transactionStatus,
      reference: transactionData.reference,
      paid_at: transactionData.paid_at,
      channel: transactionData.channel,
    };
    if (isContributionOwner) {
      responseData.amount = transactionData.amount / 100;
      responseData.currency = transactionData.currency;
      responseData.contribution = { type: contribution.contribution_type };
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: responseData
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );

  } catch {
    console.error('Payment verification could not be processed');
    return new Response(
      JSON.stringify({ error: 'Payment verification could not be processed' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});