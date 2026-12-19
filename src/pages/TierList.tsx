import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DndContext, DragOverlay, MouseSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { ArrowLeft, Check, Link2, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { TIERS, STANDARD_LABELS, DESCRIPTIVE_LABELS, sameTierLabels, validTierLabels, filterItems, franchiseById, orderFor, tierItems, unrankedItems, type TierLabels, type Placements, type Tier, type TierItem, type TypeFilter } from "@/lib/tiers";
import { getTierList, moveTierItem, setTierLabels, rememberList, type TierListRow } from "@/services/tierLists";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TYPES: { value: TypeFilter; label: string }[] = [
  { value: "all", label: "Everything" },
  { value: "film", label: "Films" },
  { value: "series", label: "Series" },
];
// S is the full amber; each tier below fades it.
const TIER_STRENGTH: Record<Tier, number> = { S: 1, A: 0.78, B: 0.58, C: 0.4, D: 0.26, F: 0.14 };

const Poster = ({ item }: { item: TierItem }) => (
  <>
    <img src={item.poster} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
    {item.type === "series" && (
      <span className="absolute left-0 top-0 bg-background/85 px-1 font-mono text-[9px] uppercase tracking-wider text-primary">TV</span>
    )}
  </>
);

const Tile = ({ item, selected, onPick, compact = false }: { item: TierItem; selected: boolean; onPick: (id: string) => void; compact?: boolean }) => {
  const drag = useDraggable({ id: item.id });
  const drop = useDroppable({ id: `item:${item.id}` });
  return (
    <button
      ref={(el) => { drag.setNodeRef(el); drop.setNodeRef(el); }}
      {...drag.attributes}
      {...drag.listeners}
      onClick={(e) => { e.stopPropagation(); onPick(item.id); }}
      aria-label={`${item.title} (${item.year})`}
      aria-pressed={selected}
      title={`${item.title} (${item.year})`}
      className={`relative ${compact ? "h-[var(--tier-poster-height)] aspect-[2/3]" : "h-36 w-24 md:h-44 md:w-[118px]"} shrink-0 overflow-hidden bg-secondary ring-1 transition duration-200 hover:-translate-y-0.5 ${
        selected ? "ring-2 ring-primary shadow-glow" : drop.isOver ? "ring-2 ring-primary/60" : "ring-border"
      } ${drag.isDragging ? "opacity-30" : ""}`}
    >
      <Poster item={item} />
    </button>
  );
};

const Row = ({ id, className, onClick, children }: { id: string; className: string; onClick: () => void; children: React.ReactNode }) => {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} onClick={onClick} className={`${className} ${isOver ? "bg-primary/10" : ""}`}>
      {children}
    </div>
  );
};

const Shell = ({ children }: { children: React.ReactNode }) => (
  <main className="min-h-screen bg-background text-foreground">
    <div className="mx-auto max-w-6xl px-6 py-5">
      <Link to="/tiers" className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground transition hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> All tier lists
      </Link>
      {children}
    </div>
  </main>
);

const TierList = () => {
  const { id } = useParams();
  const valid = !!id && UUID.test(id);
  const key = useMemo(() => ["tier-list", id], [id]);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [here, setHere] = useState(1);
  const [copied, setCopied] = useState(false);
  const [draftLabels, setDraftLabels] = useState<TierLabels | null>(null);
  const channel = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
  );

  const list = useQuery({ queryKey: key, queryFn: () => getTierList(id!), enabled: valid });
  const franchise = franchiseById(list.data?.franchise);
  const placements = list.data?.placements ?? {};
  const labels = list.data?.labels ?? STANDARD_LABELS;

  useEffect(() => {
    if (!franchise || !id) return;
    rememberList({ id, franchise: franchise.id });
    const prev = document.title;
    document.title = `${franchise.name} tier list — WhatToWatch Tonight`;
    return () => { document.title = prev; };
  }, [franchise, id]);

  // Live collaboration: a shared room named after the link. Moves ring a data-free bell and
  // everyone re-reads the list; presence counts who has it open.
  useEffect(() => {
    if (!valid) return;
    let joined = false;
    const ch = supabase
      .channel(`tier-list:${id}`, { config: { presence: { key: Math.random().toString(36).slice(2) } } })
      .on("broadcast", { event: "moved" }, () => queryClient.invalidateQueries({ queryKey: key }))
      .on("presence", { event: "sync" }, () => setHere(Math.max(1, Object.keys(ch.presenceState()).length)))
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        ch.track({});
        if (joined) queryClient.invalidateQueries({ queryKey: key }); // reconnect: catch up on missed moves
        joined = true;
      });
    channel.current = ch;
    return () => { channel.current = null; supabase.removeChannel(ch); };
  }, [id, valid, key, queryClient]);

  const move = useMutation({
    mutationFn: (v: { item: string; tier: Tier | null; order: number }) => moveTierItem(id!, v.item, v.tier, v.order),
    onMutate: async (v) => {
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<TierListRow | null>(key, (old) => {
        if (!old) return old;
        const next: Placements = { ...old.placements };
        if (v.tier) next[v.item] = { t: v.tier, o: v.order };
        else delete next[v.item];
        return { ...old, placements: next };
      });
    },
    onSuccess: (latest) => {
      queryClient.setQueryData<TierListRow | null>(key, (old) => (old ? { ...old, placements: latest } : old));
      channel.current?.send({ type: "broadcast", event: "moved", payload: {} });
    },
    onError: () => {
      toast({ title: "That move didn't save", description: "Check your connection and try again." });
      queryClient.invalidateQueries({ queryKey: key });
    },
  });

  const rename = useMutation({
    mutationFn: (next: TierLabels) => setTierLabels(id!, next),
    onSuccess: (latest) => {
      queryClient.setQueryData<TierListRow | null>(key, (old) => old ? { ...old, labels: latest } : old);
      setDraftLabels(null);
      channel.current?.send({ type: "broadcast", event: "moved", payload: {} });
    },
    onError: () => toast({ title: "Tier names didn't save", description: "Check your connection and try again." }),
  });

  if (!valid || (list.isSuccess && (!list.data || !franchise))) {
    return (
      <Shell>
        <h1 className="mt-12 font-display text-5xl">This tier list doesn’t exist.</h1>
        <p className="mt-4 max-w-sm text-sm text-muted-foreground">The link may be incomplete. Ask your friend to send it again, or start a new list.</p>
      </Shell>
    );
  }
  if (list.isError) {
    return (
      <Shell>
        <h1 className="mt-12 font-display text-5xl">Couldn’t load this tier list.</h1>
        <p className="mt-4 text-sm text-muted-foreground">Check your connection and reload the page.</p>
      </Shell>
    );
  }
  if (!franchise) return <Shell><p className="mt-12 text-sm text-muted-foreground">Loading tier list…</p></Shell>;

  const type = (TYPES.find((t) => t.value === params.get("type"))?.value ?? "all") as TypeFilter;
  const groups = [...new Set(franchise.items.map((i) => i.group))];
  const group = groups.includes(params.get("group") ?? "") ? params.get("group") : null;
  const setFilter = (name: string, value: string | null) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(name, value); else next.delete(name);
      return next;
    }, { replace: true });

  const shown = filterItems(franchise.items, type, group);
  const pool = unrankedItems(shown, placements);
  const ranked = shown.length - pool.length;
  const byId = new Map(franchise.items.map((i) => [i.id, i]));
  const selectedItem = selected ? byId.get(selected) : undefined;

  /** Put a title in a tier (end, or just before another title), or back in the pool with tier = null. */
  const place = (item: string, tier: Tier | null, beforeId?: string) => {
    setSelected(null);
    if (beforeId === item) return;
    if (!tier && !placements[item]) return;
    move.mutate({ item, tier, order: tier ? orderFor(placements, tier, beforeId, item) : 0 });
  };
  // Tap one poster to pick it up, then tap a tier, or another poster to drop it in front of that one.
  const pick = (itemId: string) => {
    if (!selected) return setSelected(itemId);
    if (selected === itemId) return setSelected(null);
    place(selected, placements[itemId]?.t ?? null, placements[itemId] ? itemId : undefined);
  };
  const onDragEnd = (e: DragEndEvent) => {
    setDragging(null);
    const item = String(e.active.id);
    const over = e.over ? String(e.over.id) : "";
    if (over.startsWith("tier:")) place(item, over.slice(5) as Tier);
    else if (over === "pool") place(item, null);
    else if (over.startsWith("item:")) {
      const target = over.slice(5);
      place(item, placements[target]?.t ?? null, placements[target] ? target : undefined);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + window.location.pathname);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "Couldn't copy the link", description: "Copy the address from your browser's address bar instead." });
    }
  };
  const chip = (on: boolean) =>
    `h-8 border px-3 text-xs transition ${on ? "border-primary bg-primary text-primary-foreground" : "border-foreground/15 text-muted-foreground hover:border-foreground/40 hover:text-foreground"}`;

  return (
    <Shell>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Tier list · {ranked} of {shown.length} ranked</p>
          <h1 className="mt-2 font-display text-5xl leading-none">{franchise.name}, <span className="italic text-primary">ranked.</span></h1>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex h-10 items-center gap-2 border border-foreground/15 px-3 font-mono text-xs text-muted-foreground" aria-label={`${here} here now`}>
            <Users className="h-3.5 w-3.5" /> {here} here now
          </span>
          <button onClick={copy} className="inline-flex h-10 items-center gap-2.5 bg-primary px-4 text-sm font-medium text-primary-foreground transition hover:brightness-110">
            {copied ? <Check className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
            {copied ? "Link copied" : "Copy link for friends"}
          </button>
        </div>
      </div>

      <section className="mt-3 border border-foreground/15 bg-card p-3" aria-label="Tier naming options">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-2 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Tier style</span>
          <button disabled={rename.isPending} aria-pressed={!draftLabels && sameTierLabels(labels, STANDARD_LABELS)} className={chip(!draftLabels && sameTierLabels(labels, STANDARD_LABELS))} onClick={() => rename.mutate(STANDARD_LABELS)}>S–F</button>
          <button disabled={rename.isPending} aria-pressed={!draftLabels && sameTierLabels(labels, DESCRIPTIVE_LABELS)} className={chip(!draftLabels && sameTierLabels(labels, DESCRIPTIVE_LABELS))} onClick={() => rename.mutate(DESCRIPTIVE_LABELS)}>Masterpiece–Unwatchable</button>
          <button disabled={rename.isPending} aria-pressed={!!draftLabels || (!sameTierLabels(labels, STANDARD_LABELS) && !sameTierLabels(labels, DESCRIPTIVE_LABELS))} className={chip(!!draftLabels || (!sameTierLabels(labels, STANDARD_LABELS) && !sameTierLabels(labels, DESCRIPTIVE_LABELS)))} onClick={() => setDraftLabels({ ...labels })}>Custom names</button>
          <span className="text-xs text-muted-foreground" role="status">{rename.isPending ? "Saving tier names…" : "Names are shared with everyone. Rankings stay put."}</span>
        </div>
        {draftLabels && (
          <form className="mt-4" onSubmit={(e) => { e.preventDefault(); if (validTierLabels(draftLabels)) rename.mutate(draftLabels); }}>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {TIERS.map((tier) => (
                <label key={tier} className="text-xs text-muted-foreground">{tier} tier name
                  <input required maxLength={32} value={draftLabels[tier]} disabled={rename.isPending} onChange={(e) => setDraftLabels((prev) => ({ ...prev!, [tier]: e.target.value }))} className="mt-1 block h-10 w-full border border-foreground/20 bg-background px-3 text-sm text-foreground outline-none focus:border-primary" />
                </label>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-3">
              <button disabled={rename.isPending || !validTierLabels(draftLabels)} className="h-9 bg-primary px-4 text-sm text-primary-foreground disabled:opacity-50" type="submit">Save tier names</button>
              <button disabled={rename.isPending} className="h-9 px-2 text-sm text-muted-foreground" type="button" onClick={() => setDraftLabels(null)}>Cancel</button>
              <span className="text-xs text-muted-foreground">1–32 characters per name.</span>
            </div>
          </form>
        )}
      </section>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {TYPES.map((t) => (
          <button key={t.value} aria-pressed={type === t.value} onClick={() => setFilter("type", t.value === "all" ? null : t.value)} className={chip(type === t.value)}>
            {t.label}
          </button>
        ))}
        {groups.length > 1 && <span className="mx-1 h-5 w-px bg-border" />}
        {groups.length > 1 && groups.map((g) => (
          <button key={g} aria-pressed={group === g} onClick={() => setFilter("group", group === g ? null : g)} className={chip(group === g)}>
            {g}
          </button>
        ))}
      </div>

      <p className="mt-3 text-xs text-muted-foreground" aria-live="polite">
        {selectedItem ? <>Now tap a tier for <span className="text-foreground">{selectedItem.title}</span>.</> : "Drag a poster into a tier, or tap a poster and then tap a tier."}
      </p>

      <DndContext sensors={sensors} onDragStart={(e) => { setDragging(String(e.active.id)); setSelected(null); }} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
        <div data-testid="tier-board" className="mt-3 border border-foreground/15" style={{ "--tier-poster-height": "clamp(48px, calc((100dvh - 360px) / 6 - 12px), 96px)" } as React.CSSProperties}>
          {TIERS.map((tier) => {
            const row = tierItems(shown, placements, tier);
            return (
              <Row key={tier} id={`tier:${tier}`} onClick={() => selected && place(selected, tier)} className={`flex h-[calc(var(--tier-poster-height)+12px)] border-b border-foreground/10 transition-colors last:border-b-0 ${selected ? "cursor-pointer hover:bg-primary/5" : ""}`}>
                <button
                  aria-label={`${labels[tier]} tier, ${row.length} titles`}
                  className={`relative flex w-24 md:w-36 shrink-0 items-center justify-center px-2 text-center font-display ${labels[tier].length === 1 ? "text-3xl" : "text-base md:text-xl"}`}
                  style={{ color: TIER_STRENGTH[tier] > 0.5 ? "hsl(var(--primary-foreground))" : "hsl(var(--foreground))" }}
                >
                  <span className="absolute inset-0 bg-primary" style={{ opacity: TIER_STRENGTH[tier] }} />
                  <span className="relative min-w-0 break-words [overflow-wrap:anywhere]">{labels[tier]}</span>
                </button>
                <div data-testid={`tier-${tier}`} className="flex min-w-0 flex-1 items-start gap-1.5 overflow-x-auto overflow-y-hidden p-1.5">
                  {row.map((i) => <Tile key={i.id} item={i} selected={selected === i.id} onPick={pick} compact />)}
                </div>
              </Row>
            );
          })}
        </div>

        <Row id="pool" onClick={() => selected && place(selected, null)} className="mt-8 border border-dashed border-foreground/15 p-4 transition-colors">
          <h2 className="font-mono text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Not ranked yet · {pool.length}</h2>
          <div data-testid="pool" className="mt-4 flex flex-wrap gap-2">
            {pool.map((i) => <Tile key={i.id} item={i} selected={selected === i.id} onPick={pick} />)}
            {pool.length === 0 && <p className="py-6 text-sm text-muted-foreground">{shown.length ? "Everything here is ranked." : "Nothing matches these filters."}</p>}
          </div>
        </Row>

        <DragOverlay dropAnimation={null}>
          {dragging && byId.get(dragging) ? (
            <div className="relative h-36 w-24 md:h-44 md:w-[118px] rotate-3 overflow-hidden shadow-poster ring-2 ring-primary"><Poster item={byId.get(dragging)!} /></div>
          ) : null}
        </DragOverlay>
      </DndContext>
    </Shell>
  );
};

export default TierList;
