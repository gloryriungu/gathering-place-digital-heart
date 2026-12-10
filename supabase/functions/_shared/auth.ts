import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export function getBearerToken(request: Request): string | null {
  const authorization = request.headers.get("Authorization");
  const match = authorization?.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

export function isServiceRoleRequest(request: Request): boolean {
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  return Boolean(serviceRoleKey && getBearerToken(request) === serviceRoleKey);
}

export async function getAuthenticatedUser(request: Request) {
  const token = getBearerToken(request);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");

  if (!token || !supabaseUrl || !anonKey || isServiceRoleRequest(request)) return null;

  const authClient = createClient(supabaseUrl, anonKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
  const { data, error } = await authClient.auth.getUser(token);
  return error ? null : data.user;
}