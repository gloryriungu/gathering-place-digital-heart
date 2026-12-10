-- Lock down request status at the database boundary.
DROP POLICY IF EXISTS "Department members can create requisitions" ON public.requisitions;
CREATE POLICY "Department members can create requisitions"
ON public.requisitions
FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = requested_by
  AND status = 'pending'
  AND approved_by IS NULL
  AND approved_at IS NULL
  AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_roles.user_id = auth.uid()
      AND user_roles.role::text = requisitions.department_id
  )
);

DROP POLICY IF EXISTS "Accounts can create budget proposals" ON public.budget_proposals;
CREATE POLICY "Accounts can create budget proposals"
ON public.budget_proposals
FOR INSERT
TO authenticated
WITH CHECK (
  submitted_by = auth.uid()
  AND status = 'pending'
  AND reviewed_by IS NULL
  AND reviewed_at IS NULL
  AND EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_roles.user_id = auth.uid()
      AND user_roles.role = 'accounts'::public.app_role
  )
);

DROP POLICY IF EXISTS "Users can create own applications" ON public.join_family_applications;
CREATE POLICY "Users can create own applications"
ON public.join_family_applications
FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND status = 'pending'
  AND reviewed_by IS NULL
  AND reviewed_at IS NULL
);

DROP POLICY IF EXISTS "Users can create own applications" ON public.program_applications;
CREATE POLICY "Users can create own applications"
ON public.program_applications
FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = user_id
  AND status = 'pending'
  AND resource_access_granted = false
  AND reviewed_by IS NULL
  AND reviewed_at IS NULL
);

DROP POLICY IF EXISTS "Users can update own pending applications" ON public.program_applications;
CREATE POLICY "Users can update own pending applications"
ON public.program_applications
FOR UPDATE
TO authenticated
USING (auth.uid() = user_id AND status = 'pending')
WITH CHECK (
  auth.uid() = user_id
  AND status IN ('pending', 'completed')
  AND resource_access_granted = false
  AND reviewed_by IS NULL
  AND reviewed_at IS NULL
);

DROP POLICY IF EXISTS "People can create their own registrations" ON public.event_registrations;
CREATE POLICY "People can create their own registrations"
ON public.event_registrations
FOR INSERT
TO anon, authenticated
WITH CHECK (
  ((user_id IS NULL) OR (user_id = auth.uid()))
  AND ((registered_by IS NULL) OR (registered_by = auth.uid()))
  AND status = 'pending'
  AND number_of_attendees BETWEEN 1 AND 50
);

-- Restrict visibility settings to the founder, who controls access expansion.
DROP POLICY IF EXISTS "Signed-in users can read visibility settings" ON public.activity_log_visibility;
CREATE POLICY "Founder can read visibility settings"
ON public.activity_log_visibility
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'founder'::public.app_role));

DROP POLICY IF EXISTS "Founder can manage activity log visibility" ON public.activity_log_visibility;
CREATE POLICY "Founder can manage activity log visibility"
ON public.activity_log_visibility
FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'founder'::public.app_role))
WITH CHECK (public.has_role(auth.uid(), 'founder'::public.app_role));

-- Ensure policies that call has_role are never evaluated for anon callers.
DROP POLICY IF EXISTS "Accounts can view all payment methods" ON public.saved_payment_methods;
CREATE POLICY "Accounts can view all payment methods"
ON public.saved_payment_methods
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'accounts'::public.app_role)
  OR public.has_role(auth.uid(), 'it'::public.app_role)
);

-- A role lookup may inspect its own role; only IT, admin, and founder may inspect others.
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles target_role
    WHERE target_role.user_id = _user_id
      AND target_role.role = _role
      AND (
        _user_id = auth.uid()
        OR EXISTS (
          SELECT 1
          FROM public.user_roles caller_role
          WHERE caller_role.user_id = auth.uid()
            AND caller_role.role = ANY (ARRAY['it'::public.app_role, 'admin'::public.app_role, 'founder'::public.app_role])
        )
      )
  );
$function$;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

-- Keep account-email lookup available only to the account owner and trusted administrators.
CREATE OR REPLACE FUNCTION public.get_user_email(_user_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT users.email
  FROM auth.users users
  WHERE users.id = _user_id
    AND (
      _user_id = auth.uid()
      OR EXISTS (
        SELECT 1
        FROM public.user_roles caller_role
        WHERE caller_role.user_id = auth.uid()
          AND caller_role.role = ANY (ARRAY['it'::public.app_role, 'admin'::public.app_role, 'founder'::public.app_role])
      )
    );
$function$;
REVOKE ALL ON FUNCTION public.get_user_email(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_user_email(uuid) TO authenticated, service_role;

-- Restrict the contribution email policy before removing public execution access.
DROP POLICY IF EXISTS "Users can view their contributions by email" ON public.contributions;
CREATE POLICY "Users can view their contributions by email"
ON public.contributions
FOR SELECT
TO authenticated
USING (
  donor_email = public.get_user_email(auth.uid())
  OR member_id IN (
    SELECT members.id
    FROM public.members
    WHERE members.user_id = auth.uid()
  )
);

-- Pastors can see only their own summary; leadership retains auditing access.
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
SECURITY DEFINER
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