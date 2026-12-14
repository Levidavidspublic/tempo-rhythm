-- Seed a nine-entry digest roster privately after the migration. Empty denies all.
CREATE TABLE public.complimentary_testers (
  email_digest text PRIMARY KEY CHECK (email_digest ~ '^[0-9a-f]{64}$'),
  disabled_at timestamptz
);
REVOKE ALL ON public.complimentary_testers FROM PUBLIC, anon, authenticated;
ALTER TABLE public.complimentary_testers ENABLE ROW LEVEL SECURITY;

-- Provision once as migration owner in a protected session. No client write path.
-- Disable an entry in place for individual revocation. Never replace on conflict.
CREATE FUNCTION public.provision_complimentary_testers(digests text[])
RETURNS void LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $provision$
BEGIN
  IF cardinality(digests) IS DISTINCT FROM 9 OR
     (SELECT count(DISTINCT x) FROM unnest(digests) AS roster(x)
      WHERE x ~ '^[0-9a-f]{64}$') <> 9 THEN
    RAISE EXCEPTION 'Exactly nine distinct normalized digests are required';
  END IF;
  LOCK TABLE public.complimentary_testers IN EXCLUSIVE MODE;
  IF EXISTS (SELECT FROM public.complimentary_testers) THEN
    RAISE EXCEPTION 'Roster already provisioned';
  END IF;
  INSERT INTO public.complimentary_testers(email_digest) SELECT unnest(digests);
END
$provision$;
REVOKE ALL ON FUNCTION public.provision_complimentary_testers(text[]) FROM PUBLIC, anon, authenticated;

-- No parameters. The authenticated identity, validated email and profile must agree.
-- No write to purchased plans, login privileges, profile roles, approvals or billing.
-- Identity changes or roster revocation take effect on the next entitlement read.
CREATE FUNCTION public.has_complimentary_premium()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $fn$
  SELECT
    (SELECT count(*) FROM public.complimentary_testers) = 9
    AND EXISTS (
      SELECT 1 FROM auth.users u
      JOIN public.account_gate g ON g.user_id=u.id
      WHERE g.approval_status='approved'
        AND g.deleted_at IS NULL AND coalesce(g.is_active,true)
        -- Gate approval belongs to the UID. Only the current verified mailbox counts.
        AND u.id=auth.uid()
        AND u.email_verified IS TRUE
        AND nullif(btrim(u.email), '') IS NOT NULL
        AND EXISTS (
          SELECT FROM public.complimentary_testers t
          WHERE t.disabled_at IS NULL AND t.email_digest =
            encode(sha256(convert_to(lower(btrim(u.email)),'UTF8')),'hex')
        )
    )
$fn$;
REVOKE ALL ON FUNCTION public.has_complimentary_premium() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_complimentary_premium() TO authenticated;
