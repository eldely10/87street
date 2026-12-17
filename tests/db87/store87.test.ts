import { afterAll, describe, expect, it } from "vitest";
import { anon, as, createUser, owner, pool, rpc } from "../db/db";

// The 87 Street store on top of the core catalogue: the seed, what visitors
// can read, and what only an administrator can change.

interface Store87 {
  catalog: { products: { id: string; category: string; price: number; colorways: { id: string; media: { front?: string; gallery?: string[] } }[]; variants: { stock: number }[] }[]; settings: { name: string; rail: { placements: { productId: string; colorwayId: string }[] } } };
  extras: Record<string, { brand?: string; tags: string[]; es: string; fragrance?: { views: string[]; ml: number } }>;
}

afterAll(() => pool.end());

describe("87 Street seed", () => {
  it("serves every product, its extras and the rail to visitors", async () => {
    const store = await rpc<Store87>(anon, "storefront_87");
    expect(store.catalog.settings.name).toBe("87 Street");
    expect(store.catalog.products).toHaveLength(15);
    expect(Object.keys(store.extras)).toHaveLength(15);
    expect(store.catalog.settings.rail.placements).toHaveLength(11);
    expect(store.catalog.settings.rail.placements[0]).toEqual({ productId: "me1", colorwayId: "black" });
    const sweat = store.catalog.products.find((p) => p.id === "as1")!;
    expect(sweat.price).toBe(9800);
    expect(sweat.colorways.map((c) => c.id)).toEqual(["tan", "black", "olive"]);
    expect(sweat.colorways[1]!.media.front).toBe("m87-rail-as-sweat-black-front");
    expect(sweat.variants.every((v) => v.stock === 10)).toBe(true);
    expect(store.extras.as1).toMatchObject({ brand: "Almost Someday", tags: ["new", "best"] });
    expect(store.extras.as1!.es).toMatch(/^Felpa lavada/);
    expect(store.extras.f5!.fragrance).toMatchObject({ ml: 100, views: ["front", "side", "back", "top", "bottom"] });
  });

  it("is skipped when the store already has products", async () => {
    const { readFileSync } = await import("node:fs");
    await owner(readFileSync("supabase/seed-87.sql", "utf8"));
    expect((await owner<{ n: string }>("select count(*) as n from public.products"))[0]!.n).toBe("15");
  });
});

describe("product extras", () => {
  it("can be changed by an administrator only", async () => {
    const admin = await createUser("owner87@example.com", true);
    const shopper = await createUser("shopper87@example.com");
    await expect(as(anon, "update public.product_extras set brand = 'x' where product_id = 'as1'")).rejects.toThrow(/permission denied/);
    await as(shopper, "update public.product_extras set brand = 'x' where product_id = 'as1'");
    expect((await owner<{ brand: string }>("select brand from public.product_extras where product_id = 'as1'"))[0]!.brand).toBe("Almost Someday");
    await as(admin, "update public.product_extras set tags = '{limited}' where product_id = 'as1'");
    expect((await rpc<Store87>(anon, "storefront_87")).extras.as1!.tags).toEqual(["limited"]);
    await expect(as(admin, "update public.product_extras set tags = '{hot}' where product_id = 'as1'")).rejects.toThrow(/check/);
  });

  it("are hidden with their product when it is unpublished", async () => {
    await owner("update public.products set status = 'draft' where id = 'as5'");
    const store = await rpc<Store87>(anon, "storefront_87");
    expect(store.extras.as5).toBeUndefined();
    expect(store.catalog.products.some((p) => p.id === "as5")).toBe(false);
    await owner("update public.products set status = 'active' where id = 'as5'");
  });
});

describe("publishing", () => {
  it("accepts a shop photo, a rail photo, or a drawn fragrance bottle", async () => {
    const admin = await createUser("pub87@example.com", true);
    await as(admin, "select public.assert_publishable('as5')"); // shop photo only
    await as(admin, "select public.assert_publishable('me1')"); // rail photos
    await owner("delete from public.colorway_media where product_id = 'f6'");
    await as(admin, "select public.assert_publishable('f6')"); // no photo, drawn bottle
  });

  it("still refuses a piece of clothing with no photo at all", async () => {
    const admin = await createUser("pub87b@example.com", true);
    await owner("delete from public.colorway_media where product_id = 'as8'");
    await expect(as(admin, "select public.assert_publishable('as8')")).rejects.toThrow(/not_publishable/);
  });
});
