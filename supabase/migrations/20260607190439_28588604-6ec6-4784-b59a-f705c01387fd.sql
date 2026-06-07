-- 1. Replace open commitments SELECT policy with a token-scoped RPC
DROP POLICY IF EXISTS "Anyone can lookup commitment by invite token" ON public.commitments;

CREATE OR REPLACE FUNCTION public.get_commitment_by_invite_token(_token text)
RETURNS TABLE (
  id uuid,
  category text,
  commitment_type text,
  target_label text,
  created_by uuid,
  partner_id uuid,
  status text,
  started_at timestamptz,
  created_at timestamptz
)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id, category, commitment_type, target_label, created_by, partner_id,
         status, started_at, created_at
  FROM public.commitments
  WHERE invite_token = _token
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_commitment_by_invite_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_commitment_by_invite_token(text) TO anon, authenticated;

-- 2. Server-side invite acceptance (also avoids needing UPDATE access on a row the invitee doesn't yet own)
CREATE OR REPLACE FUNCTION public.accept_invite(_token text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _c public.commitments%ROWTYPE;
  _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not authenticated'; END IF;
  SELECT * INTO _c FROM public.commitments WHERE invite_token = _token LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invite not found'; END IF;
  IF _c.created_by = _uid THEN RAISE EXCEPTION 'Cannot accept your own invite'; END IF;
  IF _c.partner_id IS NOT NULL AND _c.partner_id <> _uid THEN
    RAISE EXCEPTION 'Invite already used';
  END IF;
  UPDATE public.commitments
    SET partner_id = _uid,
        status = 'active',
        started_at = COALESCE(started_at, now())
    WHERE id = _c.id;
  INSERT INTO public.activity_feed (commitment_id, event_type, user_id, message)
    VALUES (_c.id, 'partner_joined', _uid, 'joined the commitment');
  RETURN _c.id;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_invite(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_invite(text) TO authenticated;

-- 3. Restrict profiles SELECT to self; expose only name/avatar via RPC
DROP POLICY IF EXISTS "Profiles viewable by authenticated users" ON public.profiles;

CREATE POLICY "Users can view their own profile"
ON public.profiles FOR SELECT
TO authenticated
USING (auth.uid() = id);

CREATE OR REPLACE FUNCTION public.get_public_profile(_user_id uuid)
RETURNS TABLE (id uuid, name text, avatar_url text)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id, name, avatar_url FROM public.profiles WHERE id = _user_id LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_profile(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_profile(uuid) TO authenticated;

-- 4. Activity feed: enforce user_id = auth.uid() on insert
DROP POLICY IF EXISTS "Participants can write activity" ON public.activity_feed;
CREATE POLICY "Participants can write activity"
ON public.activity_feed FOR INSERT
TO authenticated
WITH CHECK (
  public.is_commitment_participant(commitment_id, auth.uid())
  AND (user_id = auth.uid() OR user_id IS NULL)
);

-- 5. Lock down the signup trigger function from being called directly
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM anon;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM authenticated;