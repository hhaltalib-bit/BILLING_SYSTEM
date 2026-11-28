-- ════════════════════════════════════════════════════════════
-- 012 — Append-only audit log for admin actions
-- Run once in the Supabase SQL Editor (after 011). Safe to re-run.
--
-- Admins can read it; nobody can UPDATE or DELETE rows through the API (no
-- policy for those). Rows are written only by log_admin_action(), which
-- refuses callers that are not admins — so a normal user cannot forge or
-- flood entries.
-- ════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.audit_log (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id       UUID NOT NULL REFERENCES auth.users(id),
  action         TEXT NOT NULL,
  target_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  details        JSONB,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS audit_log_admin ON public.audit_log;
CREATE POLICY audit_log_admin ON public.audit_log
  FOR SELECT USING ((select public.is_admin()));

CREATE INDEX IF NOT EXISTS idx_audit_log_created ON public.audit_log(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_target  ON public.audit_log(target_user_id);

CREATE OR REPLACE FUNCTION public.log_admin_action(
  p_action         TEXT,
  p_target_user_id UUID  DEFAULT NULL,
  p_details        JSONB DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'only administrators can write the audit log' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.audit_log (admin_id, action, target_user_id, details)
  VALUES (auth.uid(), p_action, p_target_user_id, p_details);
END $$;

REVOKE ALL ON FUNCTION public.log_admin_action(TEXT, UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_admin_action(TEXT, UUID, JSONB) TO authenticated;
