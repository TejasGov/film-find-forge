import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { FRANCHISES, franchiseById } from "@/lib/tiers";
import { createTierList, recentLists, type Recent } from "@/services/tierLists";
import { useToast } from "@/hooks/use-toast";

const Tiers = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [recent] = useState<Recent[]>(() => recentLists().filter((r) => franchiseById(r.franchise)));

  useEffect(() => {
    const prev = document.title;
    document.title = "Tier lists — WhatToWatch Tonight";
    return () => { document.title = prev; };
  }, []);

  const create = useMutation({
    mutationFn: createTierList,
    onSuccess: (id) => navigate(`/tiers/${id}`),
    onError: () => toast({ title: "Couldn't start the tier list", description: "Check your connection and try again." }),
  });

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-6xl px-6 py-8">
        <Link to="/" className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground transition hover:text-foreground">
          <ArrowLeft className="h-3.5 w-3.5" /> WhatToWatch tonight
        </Link>
        <p className="mt-12 font-mono text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Tier lists · rank with friends</p>
        <h1 className="mt-4 font-display text-6xl leading-[0.95]">
          Pick a universe.<br />
          <span className="italic text-primary">Settle the argument.</span>
        </h1>
        <p className="mt-5 max-w-md text-sm leading-relaxed text-muted-foreground">
          Choose a franchise, sort every film and series from S to F, and send the link to friends so you can rank on the same board.
        </p>

        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FRANCHISES.map((f, n) => {
            const films = f.items.filter((i) => i.type === "film").length;
            const series = f.items.length - films;
            return (
              <button
                key={f.id}
                disabled={create.isPending}
                onClick={() => create.mutate(f.id)}
                aria-label={`Start a ${f.name} tier list`}
                className="group relative overflow-hidden border border-foreground/15 bg-card p-6 text-left transition hover:border-primary/60 disabled:opacity-60"
              >
                <div className="flex h-36 items-end">
                  {f.items.slice(0, 5).map((i, k) => (
                    <img
                      key={i.id}
                      src={i.poster}
                      alt=""
                      loading="lazy"
                      className="h-32 w-[86px] object-cover shadow-poster ring-1 ring-background transition-transform duration-500 group-hover:-translate-y-1"
                      style={{ marginLeft: k ? -34 : 0, transform: `rotate(${(k - 2) * 3}deg)`, zIndex: k, transitionDelay: `${k * 30}ms` }}
                    />
                  ))}
                </div>
                <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">No. {String(n + 1).padStart(2, "0")}</p>
                <h2 className="mt-1 font-display text-4xl leading-none">{f.name}</h2>
                <div className="mt-4 flex items-center justify-between border-t border-foreground/10 pt-4 text-xs text-muted-foreground">
                  <span>{films} films{series ? ` · ${series} series` : ""}</span>
                  <ArrowRight className="h-4 w-4 text-primary transition-transform duration-300 group-hover:translate-x-1" />
                </div>
              </button>
            );
          })}
        </div>

        {recent.length > 0 && (
          <section className="mt-14 border-t border-foreground/10 pt-8">
            <h2 className="font-mono text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Lists you opened on this device</h2>
            <ul className="mt-4 flex flex-wrap gap-2">
              {recent.map((r) => (
                <li key={r.id}>
                  <Link to={`/tiers/${r.id}`} className="inline-flex h-10 items-center gap-3 border border-foreground/15 px-4 text-sm transition hover:border-primary/60">
                    {franchiseById(r.franchise)!.name}
                    <span className="font-mono text-[10px] text-muted-foreground">{r.id.slice(0, 6)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
};

export default Tiers;
