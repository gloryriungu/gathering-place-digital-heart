CREATE OR REPLACE FUNCTION public.get_pastor_activity_summary(pastor_user_id uuid)
RETURNS TABLE(
  total_sessions integer,
  completed_sessions integer,
  cancelled_sessions integer,
  availability_changes integer,
  last_activity timestamp with time zone
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR (
    pastor_user_id IS DISTINCT FROM auth.uid()
    AND NOT EXISTS (
      SELECT 1
      FROM public.user_roles caller_role
      WHERE caller_role.user_id = auth.uid()
        AND caller_role.role = ANY (ARRAY['founder'::public.app_role, 'senior_pastor'::public.app_role, 'admin'::public.app_role, 'it'::public.app_role])
    )
  ) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN QUERY
  SELECT
    COUNT(DISTINCT cs.id)::INTEGER AS total_sessions,
    COUNT(DISTINCT CASE WHEN cs.status = 'completed' THEN cs.id END)::INTEGER AS completed_sessions,
    COUNT(DISTINCT CASE WHEN cs.status = 'cancelled' THEN cs.id END)::INTEGER AS cancelled_sessions,
    COUNT(DISTINCT CASE WHEN al.entity_type = 'pastor_availability' THEN al.id END)::INTEGER AS availability_changes,
    MAX(COALESCE(al.created_at, cs.created_at)) AS last_activity
  FROM public.counseling_sessions cs
  FULL OUTER JOIN public.activity_logs al
    ON al.user_id = pastor_user_id
    AND al.entity_type IN ('counseling_session', 'pastor_availability')
  WHERE cs.pastor_id = pastor_user_id OR al.user_id = pastor_user_id;
END;
$function$;
REVOKE ALL ON FUNCTION public.get_pastor_activity_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_pastor_activity_summary(uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "Founder can read visibility settings" ON public.activity_log_visibility;
DROP POLICY IF EXISTS "Founder can manage activity log visibility" ON public.activity_log_visibility;
CREATE POLICY "Founder can manage activity log visibility"
ON public.activity_log_visibility
FOR ALL
TO authenticated
USING (public.has_role((SELECT auth.uid()), 'founder'::public.app_role))
WITH CHECK (public.has_role((SELECT auth.uid()), 'founder'::public.app_role));