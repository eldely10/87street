/** What the 87 Street page (index.html) shares with the rail through window.__87. */

export type Lang = "en" | "es";

export interface RailPhotos {
  key: string;
  back?: boolean;
  colour: string;
  hex: string;
  /** Photo addresses from the database. Without them the photos are found by key in /media/87/rail. */
  front?: string;
  backSrc?: string;
  side?: string;
}

export interface Product {
  id: string;
  brand: string;
  name: string;
  type: string;
  price: number;
  colors: string[];
  sizes: string[];
  tags: string[];
  d: Record<Lang, string>;
  rail?: RailPhotos;
  rails?: RailPhotos[];
  /** Stock per "colour|size", when the store runs from the database. */
  stock?: Record<string, number>;
}

export interface Store87 {
  PRODUCTS: Product[];
  RAG: Product[];
  /** The rail's order from the dashboard (piece ids), when the store runs from the database. */
  RAIL_ORDER?: string[];
  t: (key: string, vars?: Record<string, string | number>) => string;
  money: (n: number) => string;
  lang: () => Lang;
  /** Returns false when there isn't enough stock. */
  addToCart: (id: string, size: string, color: string, qty: number, from?: Element | null) => boolean | void;
  /** Pieces left of one size and colour (Infinity when stock isn't tracked). */
  left?: (id: string, size: string, color: string) => number;
  openProduct: (id: string) => void;
  setModalColor: (color: string) => void;
}

declare global {
  interface Window {
    __87?: Store87;
  }
}

export interface RailPiece {
  /** Unique per photo set: one product can hang in more than one colour. */
  id: string;
  product: Product;
  rail: RailPhotos;
}

export function railPhoto(rail: RailPhotos, view: "front" | "back" | "side") {
  const src = view === "front" ? rail.front : view === "back" ? rail.backSrc : rail.side;
  return src ?? `/media/87/rail/${rail.key}-${view}.webp`;
}

const BOTTOMS = new Set(["pants", "shorts"]);

/** Every product with hanger photos: in the dashboard's order, or else RAG first, tops before bottoms. */
export function railPieces(store: Store87): RailPiece[] {
  if (store.RAIL_ORDER?.length) {
    const all = store.PRODUCTS.flatMap((product) => (product.rails ?? []).map((rail) => ({ id: `${product.id}-${rail.key}`, product, rail })));
    return store.RAIL_ORDER.map((id) => all.find((p) => p.id === id)).filter((p): p is RailPiece => Boolean(p));
  }
  const ordered = [...store.RAG, ...store.PRODUCTS.filter((p) => !store.RAG.includes(p))];
  const pieces = ordered.flatMap((product) => (product.rails ?? (product.rail ? [product.rail] : [])).map((rail) => ({ id: `${product.id}-${rail.key}`, product, rail })));
  return [...pieces.filter((p) => !BOTTOMS.has(p.product.type)), ...pieces.filter((p) => BOTTOMS.has(p.product.type))];
}
