
-- PROFILES
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Profiles viewable by authenticated users"
  ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users can insert their own profile"
  ON public.profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
CREATE POLICY "Users can update their own profile"
  ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- COMMITMENTS
CREATE TABLE public.commitments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category TEXT NOT NULL,
  commitment_type TEXT NOT NULL,
  target_label TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  partner_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  invite_token TEXT NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(12), 'hex'),
  status TEXT NOT NULL DEFAULT 'pending_partner',
  started_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.commitments TO authenticated;
GRANT SELECT ON public.commitments TO anon;
GRANT ALL ON public.commitments TO service_role;
ALTER TABLE public.commitments ENABLE ROW LEVEL SECURITY;

-- Security definer helper to avoid recursive RLS in child tables
CREATE OR REPLACE FUNCTION public.is_commitment_participant(_commitment_id UUID, _user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.commitments
    WHERE id = _commitment_id AND (created_by = _user_id OR partner_id = _user_id)
  );
$$;

CREATE POLICY "Participants can view their commitments"
  ON public.commitments FOR SELECT TO authenticated
  USING (created_by = auth.uid() OR partner_id = auth.uid());
CREATE POLICY "Anyone can lookup commitment by invite token"
  ON public.commitments FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Users can create commitments"
  ON public.commitments FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());
CREATE POLICY "Participants can update commitments"
  ON public.commitments FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR partner_id = auth.uid())
  WITH CHECK (created_by = auth.uid() OR partner_id = auth.uid());

-- CHECKINS
CREATE TABLE public.checkins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  commitment_id UUID NOT NULL REFERENCES public.commitments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  date DATE NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
  UNIQUE (commitment_id, user_id, date)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.checkins TO authenticated;
GRANT ALL ON public.checkins TO service_role;
ALTER TABLE public.checkins ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Participants can view checkins"
  ON public.checkins FOR SELECT TO authenticated
  USING (public.is_commitment_participant(commitment_id, auth.uid()));
CREATE POLICY "Users can create their own checkins"
  ON public.checkins FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_commitment_participant(commitment_id, auth.uid()));

-- STREAKS
CREATE TABLE public.streaks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  commitment_id UUID NOT NULL UNIQUE REFERENCES public.commitments(id) ON DELETE CASCADE,
  current_streak INTEGER NOT NULL DEFAULT 0,
  longest_streak INTEGER NOT NULL DEFAULT 0,
  last_updated DATE,
  grace_days_used_this_month INTEGER NOT NULL DEFAULT 0
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.streaks TO authenticated;
GRANT ALL ON public.streaks TO service_role;
ALTER TABLE public.streaks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Participants can view streaks"
  ON public.streaks FOR SELECT TO authenticated
  USING (public.is_commitment_participant(commitment_id, auth.uid()));
CREATE POLICY "Participants can upsert streaks"
  ON public.streaks FOR INSERT TO authenticated
  WITH CHECK (public.is_commitment_participant(commitment_id, auth.uid()));
CREATE POLICY "Participants can update streaks"
  ON public.streaks FOR UPDATE TO authenticated
  USING (public.is_commitment_participant(commitment_id, auth.uid()))
  WITH CHECK (public.is_commitment_participant(commitment_id, auth.uid()));

-- ACTIVITY FEED
CREATE TABLE public.activity_feed (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  commitment_id UUID NOT NULL REFERENCES public.commitments(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.activity_feed TO authenticated;
GRANT ALL ON public.activity_feed TO service_role;
ALTER TABLE public.activity_feed ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Participants can view activity"
  ON public.activity_feed FOR SELECT TO authenticated
  USING (public.is_commitment_participant(commitment_id, auth.uid()));
CREATE POLICY "Participants can write activity"
  ON public.activity_feed FOR INSERT TO authenticated
  WITH CHECK (public.is_commitment_participant(commitment_id, auth.uid()));

-- REACTIONS
CREATE TABLE public.reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  checkin_id UUID NOT NULL REFERENCES public.checkins(id) ON DELETE CASCADE,
  from_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reaction_type TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reactions TO authenticated;
GRANT ALL ON public.reactions TO service_role;
ALTER TABLE public.reactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Participants can view reactions"
  ON public.reactions FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.checkins c
    WHERE c.id = checkin_id AND public.is_commitment_participant(c.commitment_id, auth.uid())
  ));
CREATE POLICY "Users can react as themselves on participating checkins"
  ON public.reactions FOR INSERT TO authenticated
  WITH CHECK (from_user_id = auth.uid() AND EXISTS (
    SELECT 1 FROM public.checkins c
    WHERE c.id = checkin_id AND public.is_commitment_participant(c.commitment_id, auth.uid())
  ));

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, name, phone)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.phone
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
