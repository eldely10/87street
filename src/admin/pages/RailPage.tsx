import * as React from "react";
import { useDocumentTitle } from "@/lib/hooks";
import { useAdminData } from "../AdminApp";
import { api, describeError } from "../api";
import { RailPreview } from "../components/RailPreview";
import { garmentFor, mediaSrc } from "../garments";
import { Badge, Button, EmptyState, Notice, PageHeader, Panel, Select, useToast } from "../ui";
import { STATUS_LABEL } from "../format";

type Placement = { productId: string; colorwayId: string };
const key = (p: Placement) => `${p.productId}:${p.colorwayId}`;

/** The store's rail tabs. Each piece hangs in the section of its product's category. */
const SECTIONS = [
  { id: "tee", label: "Shirts" },
  { id: "pants", label: "Pants" },
  { id: "shorts", label: "Shorts" },
  { id: "set", label: "Sets" },
  { id: "other", label: "Other", note: "Jackets, hoodies, caps and the rest. In the store they show under All only." },
] as const;
type SectionId = (typeof SECTIONS)[number]["id"];
const sectionOf = (category: string | undefined): SectionId => (SECTIONS.find((s) => s.id === category && s.id !== "other")?.id ?? "other");

export default function RailPage() {
  useDocumentTitle("Rail — 87 Street admin");
  const { data, refresh } = useAdminData();
  const toast = useToast();
  // Pieces stay grouped by section (Shirts, Pants, Shorts, Sets, Other), which is
  // also the order the store's All tab shows them in.
  const grouped = React.useCallback(
    (placements: Placement[]) => {
      const rank = (p: Placement) => SECTIONS.findIndex((s) => s.id === sectionOf(data.products.find((x) => x.id === p.productId)?.category));
      return placements.map((p, i) => ({ p, i })).sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i).map(({ p }) => p);
    },
    [data.products],
  );
  const saved = React.useMemo(() => grouped(data.settings.rail.placements), [grouped, data.settings.rail.placements]);
  const [order, setOrder] = React.useState<Placement[]>(saved);
  const [saving, setSaving] = React.useState(false);
  const [dragging, setDragging] = React.useState<number | null>(null);
  const [adding, setAdding] = React.useState("");
  const [showing, setShowing] = React.useState<SectionId | "all">("tee");
  const dirty = JSON.stringify(order) !== JSON.stringify(saved);

  const entries = order.flatMap((placement) => {
    const product = data.products.find((p) => p.id === placement.productId);
    const colorway = product?.colorways.find((c) => c.id === placement.colorwayId);
    return product && colorway ? [{ placement, product, colorway, section: sectionOf(product.category) }] : [];
  });
  const available = data.products.flatMap((product) =>
    product.status === "archived" ? [] : product.colorways.filter((c) => c.media.front && !order.some((p) => p.productId === product.id && p.colorwayId === c.id)).map((c) => ({ product, colorway: c })),
  );
  const price = new Intl.NumberFormat(data.settings.locale, { style: "currency", currency: data.settings.currency, maximumFractionDigits: 0 });
  const garments = entries.filter((e) => showing === "all" || e.section === showing).map(({ product, colorway }) => garmentFor(data.media, `${product.id}:${colorway.id}`, product.name, colorway.swatch, colorway.media, price.format(product.price / 100), product.summary));

  /** Moves a piece within its own section; positions are indexes into order. */
  const move = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to || entries[from]?.section !== entries[to]?.section) return;
    setOrder((current) => {
      const next = [...current];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item!);
      return next;
    });
  };

  const save = async () => {
    setSaving(true);
    try {
      await api.setRail(order);
      await refresh();
      toast("Rail saved. The store shows the new order.");
    } catch (error) {
      toast(describeError(error), "negative");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        title="The rail"
        description="The pieces hanging on the homepage, from left to right, in the store's Shirts, Pants, Shorts and Sets tabs. The rail opens on Shirts; All shows every section in this order."
        actions={
          <>
            {dirty && <Button variant="ghost" onClick={() => setOrder(saved)}>Undo changes</Button>}
            <Button variant="primary" onClick={save} loading={saving} disabled={!dirty}>Save rail</Button>
          </>
        }
      />
      <div className="flex flex-col gap-6">
        <Panel title="Preview" description="Exactly how each tab of the rail will look and move. Drafts show here but stay hidden in the store until published.">
          <div role="tablist" aria-label="Rail tab" className="mb-4 flex flex-wrap gap-x-6 gap-y-2">
            {[...SECTIONS.filter((s) => s.id !== "other"), { id: "all" as const, label: "All" }].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={showing === tab.id}
                onClick={() => setShowing(tab.id)}
                className={`border-b-2 pb-1 text-[13px] font-semibold uppercase tracking-wide ${showing === tab.id ? "border-ink text-ink" : "border-transparent text-muted-foreground hover:text-ink"}`}
              >
                {tab.label} <span className="tabular font-normal">{tab.id === "all" ? entries.length : entries.filter((e) => e.section === tab.id).length}</span>
              </button>
            ))}
          </div>
          {garments.length ? (
            <RailPreview pieces={garments} neighbours={[]} height={320} />
          ) : (
            <EmptyState title={entries.length ? "Nothing in this tab yet." : "The rail is empty."}>Add pieces below. Each needs a front photo.</EmptyState>
          )}
        </Panel>

        <Panel title={`On the rail · ${entries.length}`} description="Each section is one tab of the rail in the store. Drag a piece, or use the arrows, to set its place in its section. A piece's section comes from its category in Products.">
          <div className="flex flex-col gap-6">
            {SECTIONS.map((section) => {
              const rows = entries.map((entry, i) => ({ ...entry, i })).filter((e) => e.section === section.id);
              if (section.id === "other" && rows.length === 0) return null;
              return (
                <section key={section.id} aria-label={section.label}>
                  <h3 className="mb-2 flex items-baseline gap-2 text-[13px] font-semibold uppercase tracking-wide">
                    {section.label} <span className="tabular font-normal text-muted-foreground">{rows.length}</span>
                  </h3>
                  {"note" in section && <p className="mb-2 text-[12px] text-muted-foreground">{section.note}</p>}
                  {rows.length === 0 ? (
                    <p className="border border-dashed border-ink/15 px-3 py-3 text-[13px] text-muted-foreground">Nothing here yet. Add a piece below and it lands in this section.</p>
                  ) : (
                    <ol className="flex flex-col gap-2">
                      {rows.map(({ placement, product, colorway, i }, n) => (
                        <li
                          key={key(placement)}
                          draggable
                          onDragStart={() => setDragging(i)}
                          onDragOver={(event) => {
                            if (dragging === null || entries[dragging]?.section !== section.id) return;
                            event.preventDefault();
                            if (dragging !== i) {
                              move(dragging, i);
                              setDragging(i);
                            }
                          }}
                          onDragEnd={() => setDragging(null)}
                          className={`flex cursor-grab items-center gap-3 border bg-white/50 px-3 py-2 active:cursor-grabbing sm:gap-4 ${dragging === i ? "border-ink" : "border-ink/10"}`}
                        >
                          <span aria-hidden="true" className="hidden select-none text-muted-foreground sm:inline">⋮⋮</span>
                          <span className="tabular w-5 text-[12px] text-muted-foreground">{n + 1}</span>
                          <img src={mediaSrc(data.media, colorway.media.front)} alt="" className="h-12 w-8 object-contain object-top" />
                          <span className="min-w-0 flex-1 text-[14px] leading-snug sm:truncate">
                            {product.name} <span className="text-muted-foreground">· {colorway.name}</span>
                          </span>
                          {product.status !== "active" && <Badge tone="muted">{STATUS_LABEL[product.status]}</Badge>}
                          {!colorway.media.back && <span className="hidden text-[12px] text-muted-foreground sm:inline">front only</span>}
                          <span className="flex items-center gap-1">
                            <Button variant="ghost" className="!h-8 !px-2" aria-label={`Move ${product.name} left`} onClick={() => move(i, i - 1)} disabled={n === 0}>←</Button>
                            <Button variant="ghost" className="!h-8 !px-2" aria-label={`Move ${product.name} right`} onClick={() => move(i, i + 1)} disabled={n === rows.length - 1}>→</Button>
                            <Button variant="ghost" className="!h-8 !px-2" aria-label={`Take ${product.name} off the rail`} onClick={() => setOrder((current) => current.filter((p) => key(p) !== key(placement)))}>
                              <span aria-hidden="true" className="sm:hidden">✕</span>
                              <span className="hidden sm:inline">Remove</span>
                            </Button>
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              );
            })}
          </div>
          {entries.length > 12 && <div className="mt-4"><Notice tone="attention">More than twelve pieces can look crowded on smaller laptops.</Notice></div>}
          <div className="mt-6 flex flex-col gap-2 border-t border-ink/10 pt-5 sm:flex-row sm:items-end">
            <label className="flex flex-1 flex-col gap-1.5 text-[13px] font-medium">
              Add a piece
              <Select value={adding} onChange={(e) => setAdding(e.target.value)}>
                <option value="">Choose a product and colour…</option>
                {available.map(({ product, colorway }) => (
                  <option key={`${product.id}:${colorway.id}`} value={`${product.id}:${colorway.id}`}>
                    {product.name} · {colorway.name}{product.status !== "active" ? ` (${STATUS_LABEL[product.status]})` : ""}
                  </option>
                ))}
              </Select>
            </label>
            <Button
              disabled={!adding || order.length >= 24}
              onClick={() => {
                const [productId, colorwayId] = adding.split(":");
                setOrder((current) => grouped([...current, { productId: productId!, colorwayId: colorwayId! }]));
                setAdding("");
              }}
            >
              Add to its section
            </Button>
          </div>
          {available.length === 0 && <p className="mt-2 text-[12px] text-muted-foreground">Every product with a front photo is already on the rail.</p>}
        </Panel>
      </div>
    </>
  );
}
