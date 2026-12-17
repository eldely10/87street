import * as React from "react";
import { ClothingRailHero, type RailDetailContext, type RailGarment } from "@/components/ui/product-rail-gallery";
import { type Lang, type RailPiece, type Store87, railPhoto, railPieces } from "./store";

/** The rail's own words. Everything else comes from the page's dictionary (store.t). */
const EN = {
    eyebrow: "The rail · Bayside, Miami",
    onRail: "pieces on the rail",
    caption: "Run a hand along the rail. Click a piece to take it down.",
    touchCaption: "Swipe along the rail. Tap a piece to take it down.",
    shopAll: "Shop all pieces",
    takeDown: "Take it down",
    details: "Details",
    fullDetails: "Full details",
    close: "Back to the rail",
    show: "Show",
    onRailOf: "On the rail",
    of: "of",
};
const WORDS: Record<Lang, typeof EN> = {
  en: EN,
  es: {
    eyebrow: "El perchero · Bayside, Miami",
    onRail: "piezas en el perchero",
    caption: "Pasa la mano por el perchero. Haz clic en una pieza para bajarla.",
    touchCaption: "Desliza por el perchero. Toca una pieza para bajarla.",
    shopAll: "Ver toda la tienda",
    takeDown: "Bajarla",
    details: "Detalles",
    fullDetails: "Todos los detalles",
    close: "Volver al perchero",
    show: "Mostrar",
    onRailOf: "En el perchero",
    of: "de",
  },
};

/** The same type tabs as Shop all (index.html), with All last: page dictionary keys and product types. */
const TABS = [
  { cat: "tee", key: "cShirts" },
  { cat: "pants", key: "cPants" },
  { cat: "shorts", key: "cShorts" },
  { cat: "set", key: "cSets" },
  { cat: "", key: "all" },
] as const;

/** Bumps when the page has loaded the catalogue from the database. */
function useCatalogVersion() {
  const [version, setVersion] = React.useState(0);
  React.useEffect(() => {
    const update = () => setVersion((v) => v + 1);
    window.addEventListener("87:catalog", update);
    return () => window.removeEventListener("87:catalog", update);
  }, []);
  return version;
}

function useLang(store: Store87) {
  const [lang, setLang] = React.useState(store.lang);
  React.useEffect(() => {
    const update = () => setLang(store.lang());
    window.addEventListener("87:lang", update);
    return () => window.removeEventListener("87:lang", update);
  }, [store]);
  return lang;
}

/** Garments hang as tall as the viewport comfortably allows (as on the previous site). */
function useRailHeight() {
  const pick = () => Math.round(Math.min(540, Math.max(300, window.innerHeight * 0.52)));
  const [height, setHeight] = React.useState(pick);
  React.useEffect(() => {
    const onResize = () => setHeight(pick());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return height;
}

const GRAIN = `url("data:image/svg+xml,${encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.9 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")}")`;

function StudioLight() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
      <div className="absolute inset-0" style={{ background: "linear-gradient(100deg, rgb(255 255 255 / 0.55), rgb(255 255 255 / 0) 46%), radial-gradient(70% 55% at 72% 8%, rgb(255 255 255 / 0.3), transparent 70%), linear-gradient(to bottom, transparent 70%, rgb(70 55 40 / 0.07))" }} />
      <div className="absolute inset-0 opacity-[0.07] mix-blend-multiply" style={{ backgroundImage: GRAIN }} />
    </div>
  );
}

function Detail({ store, lang, piece, context }: { store: Store87; lang: Lang; piece: RailPiece; context: RailDetailContext }) {
  const w = WORDS[lang];
  const { product, rail } = piece;
  const oneSize = product.sizes.length === 1;
  const [size, setSize] = React.useState(oneSize ? (product.sizes[0] ?? "") : "");
  const [error, setError] = React.useState("");
  const [added, setAdded] = React.useState(false);
  const addRef = React.useRef(null as HTMLButtonElement | null);
  const colour = product.colors.includes(rail.colour) ? rail.colour : (product.colors[0] ?? "");

  const add = () => {
    if (!size) { setError(store.t("pickSize")); return; }
    if (store.addToCart(product.id, size, colour, 1, addRef.current) === false) return;
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1400);
  };
  const fullDetails = () => {
    context.close();
    window.setTimeout(() => { store.openProduct(product.id); if (colour) store.setModalColor(colour); }, 620);
  };

  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-5 text-left md:mx-0 md:gap-6">
      <div className="flex flex-col gap-2 md:gap-3">
        <p className="label text-muted-foreground">
          {w.onRailOf} · <span className="tabular">{context.index + 1} {w.of} {context.total}</span>
        </p>
        <div className="flex items-baseline justify-between gap-4">
          <h3 id={context.titleId} className="type-wide text-[1.6rem] font-extralight leading-[1.1] tracking-[-0.01em] md:text-[1.9rem]">
            {product.name}
          </h3>
          <p className="tabular shrink-0 text-lg font-light">{store.money(product.price)}</p>
        </div>
        <p className="label text-muted-foreground">{product.brand ? `${product.brand} · ` : ""}{store.t(rail.colour)}</p>
      </div>
      <p className="text-[14px] leading-relaxed text-muted-foreground max-md:order-last">{product.d[lang]}</p>
      {context.hasBack && (
        <div role="group" aria-label={`${store.t("vFront")} / ${store.t("vBack")}`} className="flex gap-6">
          {(["front", "back"] as const).map((face) => (
            <button key={face} type="button" aria-pressed={context.side === face} onClick={() => context.turnTo(face)} className={`label relative pb-1.5 transition-colors ${context.side === face ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
              {face === "front" ? store.t("vFront") : store.t("vBack")}
              <span aria-hidden="true" className={`absolute inset-x-0 bottom-0 h-px origin-left bg-foreground transition-transform duration-300 motion-reduce:transition-none ${context.side === face ? "scale-x-100" : "scale-x-0"}`} />
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-3">
        {!oneSize && (
          <div role="radiogroup" aria-label={store.t("size")} className="flex flex-wrap gap-2">
            {product.sizes.map((s) => {
              const soldOut = (store.left?.(product.id, s, colour) ?? Infinity) <= 0;
              return (
                <button key={s} type="button" role="radio" aria-checked={size === s} disabled={soldOut} title={soldOut ? store.t("soldOut") : undefined} onClick={() => { setSize(s); setError(""); }} className={`tabular h-10 min-w-12 border px-3 text-[13px] transition-colors disabled:cursor-not-allowed disabled:line-through disabled:opacity-35 ${size === s ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground"}`}>
                  {s}
                </button>
              );
            })}
          </div>
        )}
        <p aria-live="polite" className="min-h-4 text-[13px] text-[#9e2a1c]">{error}</p>
        <button ref={addRef} type="button" onClick={add} className="label h-12 w-full bg-foreground text-background transition-opacity hover:opacity-85">
          {added ? `${store.t("added")} ✓` : store.t("add")}
        </button>
      </div>
      <button type="button" onClick={fullDetails} className="label link-draw self-start py-1 max-md:order-last">
        {w.fullDetails}
      </button>
    </div>
  );
}

export function Rail87({ store }: { store: Store87 }) {
  const lang = useLang(store);
  const w = WORDS[lang];
  const maxHeight = useRailHeight();
  const [coarse] = React.useState(() => window.matchMedia("(hover: none)").matches);
  const version = useCatalogVersion();
  // The rail opens on Shirts (or on All when no shirt hangs on it) until a tab is picked.
  const [picked, setCat] = React.useState<string | null>(null);
  const allPieces = React.useMemo(() => railPieces(store), [store, version]); // eslint-disable-line react-hooks/exhaustive-deps
  const cat = picked ?? (allPieces.some((p) => p.product.type === "tee") ? "tee" : "");
  const pieces = React.useMemo(() => (cat ? allPieces.filter((p) => p.product.type === cat) : allPieces), [allPieces, cat]);
  const byId = React.useMemo(() => new Map(pieces.map((p) => [p.id, p])), [pieces]);
  const garments = React.useMemo<RailGarment[]>(() => pieces.map(({ id, product, rail }) => ({
    id,
    name: `${product.name}, ${store.t(rail.colour)}`,
    description: product.d[lang],
    color: rail.hex,
    tag: store.money(product.price),
    image: railPhoto(rail, "front"),
    backImage: rail.back ? railPhoto(rail, "back") : undefined,
    sideImage: railPhoto(rail, "side"),
  })), [pieces, store, lang]);
  const total = String(pieces.length).padStart(2, "0");
  const heading = `${store.t("ragA")} ${store.t("ragB")}`;
  const header = (
    <div className="relative z-10 mx-auto flex w-full max-w-[1600px] flex-col gap-5 px-4 pt-6 sm:px-6 lg:px-10">
      <div className="flex items-baseline justify-between gap-6">
        <p className="label">{w.eyebrow}</p>
        <p className="label hidden text-muted-foreground sm:block">
          <span className="tabular">{total}</span> {w.onRail}
        </p>
      </div>
      <div role="tablist" aria-label={store.t("cat")} className="flex gap-6 overflow-x-auto [scrollbar-width:none] sm:gap-9">
        {TABS.map((tab) => (
          <button key={tab.cat} type="button" role="tab" aria-selected={cat === tab.cat} onClick={() => setCat(tab.cat)} className={`label relative shrink-0 pb-2 transition-colors ${cat === tab.cat ? "text-foreground" : "text-muted-foreground hover:text-foreground"}`}>
            {store.t(tab.key)}
            <span aria-hidden="true" className={`absolute inset-x-0 bottom-0 h-0.5 origin-left bg-foreground transition-transform duration-300 motion-reduce:transition-none ${cat === tab.cat ? "scale-x-100" : "scale-x-0"}`} />
          </button>
        ))}
      </div>
    </div>
  );

  // Nothing of this type hangs on the rail yet (e.g. Sets): keep the tabs and say so.
  if (!pieces.length) {
    return (
      <section id="the-rail" aria-label={heading} className="r87 relative isolate flex w-full flex-col overflow-hidden bg-background pt-10 text-foreground md:min-h-[calc(100svh-var(--navh,122px))]">
        <StudioLight />
        {header}
        <p className="relative z-10 mx-auto my-auto w-full max-w-[1600px] px-4 py-28 text-center text-[15px] text-muted-foreground sm:px-6 lg:px-10">
          {cat === "set" ? store.t("setsSoon") : store.t("none")}
        </p>
      </section>
    );
  }

  return (
    <ClothingRailHero
      key={cat || "all"}
      id="the-rail"
      className="r87 flex flex-col pt-10 md:min-h-[calc(100svh-var(--navh,122px))] md:justify-center"
      items={garments}
      hanger="none"
      aria-label={heading}
      maxHeight={maxHeight}
      labels={{ front: store.t("vFront"), back: store.t("vBack"), close: w.close, show: w.show }}
      backdrop={<StudioLight />}
      header={header}
      aside={
        <h2 className="type-wide order-last text-balance text-[clamp(2.4rem,5.6vw,5.75rem)] font-extralight leading-[0.95] tracking-[-0.035em] md:order-none">{heading}</h2>
      }
      footerClassName="relative z-10 mx-auto grid w-full max-w-[1600px] items-end gap-x-10 gap-y-8 px-4 pb-10 pt-2 sm:px-6 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:pb-12 lg:px-10"
      renderCaption={(item, context) => {
        const piece = item ? byId.get(item.id) : null;
        if (!piece || context.index === null) {
          return (
            <div className="flex flex-col gap-4 border-t border-border pt-4">
              <p className="text-[14px] leading-relaxed text-muted-foreground">{coarse ? w.touchCaption : w.caption}</p>
              <a href="#shop" className="label link-draw self-start py-1">{w.shopAll}</a>
            </div>
          );
        }
        return (
          <div key={item?.id} className="animate-in fade-in flex flex-col gap-2 border-t border-foreground pt-4 [animation-duration:400ms] motion-reduce:animate-none">
            <div className="flex items-baseline justify-between gap-4">
              <p className="label tabular text-muted-foreground">{String(context.index + 1).padStart(2, "0")} / {total}</p>
              <p className="tabular text-[15px] font-light">{store.money(piece.product.price)}</p>
            </div>
            <p className="text-[17px] font-medium leading-snug">
              {piece.product.name} <span className="font-light text-muted-foreground">— {store.t(piece.rail.colour)}</span>
            </p>
            <p className="text-[13px] leading-relaxed text-muted-foreground">{piece.product.brand ? `${piece.product.brand} · ` : ""}{store.t(piece.product.type)}</p>
            <div className="mt-2 flex items-center gap-6">
              <button type="button" onClick={context.open} className="label link-draw py-1">{w.takeDown}</button>
              <button type="button" onClick={() => { store.openProduct(piece.product.id); store.setModalColor(piece.rail.colour); }} className="label py-1 text-muted-foreground hover:text-foreground">{w.details}</button>
            </div>
          </div>
        );
      }}
      renderDetail={(item, context) => {
        const piece = byId.get(item.id);
        return piece ? <Detail key={item.id} store={store} lang={lang} piece={piece} context={context} /> : null;
      }}
    />
  );
}
