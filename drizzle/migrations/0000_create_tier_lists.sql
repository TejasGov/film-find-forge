CREATE TABLE public.tier_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  franchise text NOT NULL,
  placements jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.tier_lists TO service_role;
ALTER TABLE public.tier_lists ENABLE ROW LEVEL SECURITY;
-- No policies on purpose: the table is reachable only through the functions below,
-- which require the list's unguessable id (the share link).

CREATE FUNCTION public.create_tier_list(p_franchise text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_id uuid;
BEGIN
  IF p_franchise IS NULL OR p_franchise !~ '^[a-z0-9-]{2,40}$' THEN
    RAISE EXCEPTION 'invalid franchise';
  END IF;
  INSERT INTO public.tier_lists (franchise) VALUES (p_franchise) RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

CREATE FUNCTION public.get_tier_list(p_id uuid)
RETURNS TABLE (id uuid, franchise text, placements jsonb, updated_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.id, t.franchise, t.placements, t.updated_at FROM public.tier_lists t WHERE t.id = p_id;
$$;

-- Moves one title. p_tier NULL puts it back in the unranked pool.
-- Each call changes only that title, so two people ranking at once don't overwrite each other.
CREATE FUNCTION public.move_tier_item(p_id uuid, p_item text, p_tier text, p_order double precision)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_placements jsonb;
BEGIN
  IF p_item IS NULL OR p_item !~ '^tt[0-9]{5,10}$' THEN
    RAISE EXCEPTION 'invalid item';
  END IF;
  IF p_tier IS NULL THEN
    UPDATE public.tier_lists SET placements = placements - p_item, updated_at = now()
    WHERE id = p_id RETURNING placements INTO v_placements;
  ELSE
    IF p_tier NOT IN ('S','A','B','C','D','F') THEN
      RAISE EXCEPTION 'invalid tier';
    END IF;
    IF p_order IS NULL OR p_order = 'NaN'::double precision OR abs(p_order) > 1e12 THEN
      RAISE EXCEPTION 'invalid order';
    END IF;
    UPDATE public.tier_lists
    SET placements = placements || jsonb_build_object(p_item, jsonb_build_object('t', p_tier, 'o', p_order)),
        updated_at = now()
    WHERE id = p_id
      AND (placements ? p_item OR (SELECT count(*) FROM jsonb_object_keys(placements)) < 400)
    RETURNING placements INTO v_placements;
  END IF;
  IF v_placements IS NULL THEN
    RAISE EXCEPTION 'tier list not found or full';
  END IF;
  RETURN v_placements;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_tier_list(text) FROM public;
REVOKE EXECUTE ON FUNCTION public.get_tier_list(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.move_tier_item(uuid, text, text, double precision) FROM public;
GRANT EXECUTE ON FUNCTION public.create_tier_list(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_tier_list(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.move_tier_item(uuid, text, text, double precision) TO anon, authenticated, service_role;