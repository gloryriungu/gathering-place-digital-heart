DROP POLICY IF EXISTS "System can insert analytics events" ON public.analytics_events;
CREATE POLICY "Users can log their own analytics events" ON public.analytics_events FOR INSERT TO anon, authenticated
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());

DROP POLICY IF EXISTS "Users can read visibility settings" ON public.activity_log_visibility;
CREATE POLICY "Signed-in users can read visibility settings" ON public.activity_log_visibility FOR SELECT TO authenticated
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Service role can insert webhook logs" ON public.paystack_webhook_logs;

DROP POLICY IF EXISTS "Anyone can create registrations" ON public.event_registrations;
CREATE POLICY "People can create their own registrations" ON public.event_registrations FOR INSERT TO anon, authenticated
  WITH CHECK ((user_id IS NULL OR user_id = auth.uid()) AND (registered_by IS NULL OR registered_by = auth.uid()));

DROP POLICY IF EXISTS "System can update orders" ON public.shop_orders;
DROP POLICY IF EXISTS "Anyone can create orders" ON public.shop_orders;

DROP POLICY IF EXISTS "Anyone can subscribe to newsletter" ON public.newsletter_subscribers;
CREATE POLICY "Anyone can subscribe with a valid email" ON public.newsletter_subscribers FOR INSERT TO anon, authenticated
  WITH CHECK (length(email) <= 255 AND email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$');

DROP POLICY IF EXISTS "Anyone can create contributions" ON public.contributions;

DROP POLICY IF EXISTS "Anyone can insert cookie consent" ON public.cookie_consents;
CREATE POLICY "Visitors can record their own cookie consent" ON public.cookie_consents FOR INSERT TO anon, authenticated
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());