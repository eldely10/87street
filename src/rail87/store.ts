/** What the 87 Street page (index.html) shares with the rail through window.__87. */

export type Lang = "en" | "es";

export interface RailPhotos {
  key: string;
  back?: boolean;
  colour: string;
  hex: string;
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
}

export interface Store87 {
  PRODUCTS: Product[];
  RAG: Product[];
  t: (key: string, vars?: Record<string, string | number>) => string;
  money: (n: number) => string;
  lang: () => Lang;
  addToCart: (id: string, size: string, color: string, qty: number, from?: Element | null) => void;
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

export const railPhoto = (key: string, view: "front" | "back" | "side") => `/media/87/rail/${key}-${view}.webp`;

const BOTTOMS = new Set(["pants", "shorts"]);

/** Every product with hanger photos: RAG first, tops before bottoms, in list order. */
export function railPieces(store: Store87): RailPiece[] {
  const ordered = [...store.RAG, ...store.PRODUCTS.filter((p) => !store.RAG.includes(p))];
  const pieces = ordered.flatMap((product) => (product.rails ?? (product.rail ? [product.rail] : [])).map((rail) => ({ id: `${product.id}-${rail.key}`, product, rail })));
  return [...pieces.filter((p) => !BOTTOMS.has(p.product.type)), ...pieces.filter((p) => BOTTOMS.has(p.product.type))];
}
