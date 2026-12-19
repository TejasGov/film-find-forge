ALTER TABLE public.tier_lists ADD COLUMN tier_labels jsonb NOT NULL DEFAULT '{"S":"S","A":"A","B":"B","C":"C","D":"D","F":"F"}'::jsonb;
CREATE FUNCTION public.get_tier_list_details(p_id uuid)
RETURNS TABLE(id uuid, franchise text, placements jsonb, tier_labels jsonb, updated_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT t.id,t.franchise,t.placements,t.tier_labels,t.updated_at FROM public.tier_lists t WHERE t.id=p_id;
$$;
CREATE FUNCTION public.set_tier_labels(p_id uuid, p_labels jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_labels jsonb; v_key text;
BEGIN
 IF p_labels IS NULL OR jsonb_typeof(p_labels) <> 'object' THEN RAISE EXCEPTION 'invalid tier names'; END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(p_labels)) <> 6 THEN RAISE EXCEPTION 'six tier names required'; END IF;
 FOREACH v_key IN ARRAY ARRAY['S','A','B','C','D','F'] LOOP
  IF NOT (p_labels ? v_key) OR jsonb_typeof(p_labels->v_key) <> 'string' OR length(btrim(p_labels->>v_key)) NOT BETWEEN 1 AND 32 THEN RAISE EXCEPTION 'tier names must be 1 to 32 characters'; END IF;
 END LOOP;
 SELECT jsonb_object_agg(k,btrim(v)) INTO v_labels FROM jsonb_each_text(p_labels) AS x(k,v);
 UPDATE public.tier_lists SET tier_labels=v_labels,updated_at=now() WHERE id=p_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'tier list not found'; END IF;
 RETURN v_labels;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.get_tier_list_details(uuid), public.set_tier_labels(uuid,jsonb) FROM public;
GRANT EXECUTE ON FUNCTION public.get_tier_list_details(uuid), public.set_tier_labels(uuid,jsonb) TO anon,authenticated,service_role;