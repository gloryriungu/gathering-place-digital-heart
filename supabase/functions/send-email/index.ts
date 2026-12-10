import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "npm:resend@4.0.0";
import { getAuthenticatedUser } from "../_shared/auth.ts";

const allowedOrigins = [
  "https://tot.co.ke",
  "https://stg.tot.co.ke",
  "http://localhost:5173",
  "https://id-preview--1002bdcc-1ba9-4425-9337-cf483dae12d9.lovable.app",
  "https://1002bdcc-1ba9-4425-9337-cf483dae12d9.lovableproject.com",
];

function getCorsHeaders(req: Request) {
  const origin = req.headers.get("origin") ?? "";
  return {
    "Access-Control-Allow-Origin": allowedOrigins.includes(origin) ? origin : allowedOrigins[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Credentials": "true",
  };
}

interface EmailRequest {
  to: string | string[];
  subject: string;
  htmlBody: string;
  textBody?: string;
}

const handler = async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

  try {
    const user = await getAuthenticatedUser(req);
    if (!user?.email) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const supabase = createClient(supabaseUrl, serviceRoleKey);
    const body = await req.json() as EmailRequest;

    if (
      typeof body.subject !== "string" || !body.subject.trim() || body.subject.length > 200 ||
      /[\r\n]/.test(body.subject) || typeof body.htmlBody !== "string" ||
      !body.htmlBody.trim() || body.htmlBody.length > 150_000 ||
      (body.textBody !== undefined && (typeof body.textBody !== "string" || body.textBody.length > 150_000))
    ) {
      return new Response(JSON.stringify({ error: "Invalid email content" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const isCampaign = Array.isArray(body.to);
    const recipients = (isCampaign ? body.to : [body.to])
      .map((recipient) => typeof recipient === "string" ? recipient.trim().toLowerCase() : "");
    if (
      recipients.length === 0 || recipients.length > 1000 ||
      recipients.some((recipient) => recipient.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient))
    ) {
      return new Response(JSON.stringify({ error: "Invalid email recipient" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    if (isCampaign) {
      const { data: roles, error: roleError } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id);
      const campaignRoles = ["admin", "it", "marketing", "founder", "senior_pastor"];
      if (roleError) throw new Error("Role verification failed");
      if (!roles?.some((role) => campaignRoles.includes(role.role))) {
        return new Response(JSON.stringify({ error: "Forbidden" }), {
          status: 403,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }

      const uniqueRecipients = [...new Set(recipients)];
      const { data: subscribers, error: subscriberError } = await supabase
        .from("newsletter_subscribers")
        .select("email")
        .eq("is_active", true)
        .eq("status", "active")
        .in("email", uniqueRecipients);
      if (subscriberError) throw new Error("Recipient verification failed");

      const { data: suppressed, error: suppressionError } = await supabase
        .from("suppression_list")
        .select("email")
        .in("email", uniqueRecipients);
      if (suppressionError) throw new Error("Recipient verification failed");

      const activeEmails = new Set(subscribers?.map((row) => row.email.toLowerCase()) ?? []);
      const suppressedEmails = new Set(suppressed?.map((row) => row.email.toLowerCase()) ?? []);
      if (uniqueRecipients.some((recipient) => !activeEmails.has(recipient) || suppressedEmails.has(recipient))) {
        return new Response(JSON.stringify({ error: "Recipients must be active, subscribed contacts" }), {
          status: 403,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }
    } else if (recipients[0] !== user.email.toLowerCase()) {
      return new Response(JSON.stringify({ error: "You can only send this message to your own address" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const resend = new Resend(Deno.env.get("RESEND_API_KEY") ?? "");
    const results = await Promise.all(recipients.map(async (recipient) => {
      const { error } = await resend.emails.send({
        from: "Mountain of Blessings <info@tot.co.ke>",
        to: [recipient],
        subject: body.subject,
        html: body.htmlBody,
        text: body.textBody || body.htmlBody.replace(/<[^>]*>/g, ""),
      });
      if (error) console.error("Email delivery failed");
      return !error;
    }));

    const sent = results.filter(Boolean).length;
    return new Response(JSON.stringify({ success: sent === recipients.length, sent, failed: recipients.length - sent }), {
      status: sent === recipients.length ? 200 : 502,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch {
    console.error("Email request could not be processed");
    return new Response(JSON.stringify({ error: "Email request could not be processed" }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...getCorsHeaders(req) },
    });
  }
};

serve(handler);