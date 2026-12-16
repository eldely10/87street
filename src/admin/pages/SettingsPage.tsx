import * as React from "react";
import type { StoreSettings } from "@/catalog/types";
import { useDocumentTitle } from "@/lib/hooks";
import { useAdminData } from "../AdminApp";
import { api, describeError, removeFiles } from "../api";
import { Button, Field, Input, PageHeader, Panel, useConfirm, useToast } from "../ui";

export default function SettingsPage() {
  useDocumentTitle("Settings — 87 Street admin");
  const { data, refresh } = useAdminData();
  const toast = useToast();
  const confirm = useConfirm();
  const [s, setS] = React.useState<StoreSettings>(() => structuredClone(data.settings));
  const [saving, setSaving] = React.useState(false);
  const [cleaning, setCleaning] = React.useState(false);
  const dirty = JSON.stringify(s) !== JSON.stringify(data.settings);

  // Everything else in the settings row belongs to the old storefront: it is
  // sent back unchanged (with safe defaults where a field was never set).
  const save = async () => {
    setSaving(true);
    try {
      await api.saveSettings(
        {
          name: s.name,
          description: s.description ?? "",
          currency: (s.currency || "USD").toUpperCase(),
          locale: s.locale,
          lowStockThreshold: s.lowStockThreshold,
          contact: s.contact ?? {},
          rail: { ...s.rail, placements: undefined },
          home: { ...(s.home ?? {}), featuredProductIds: undefined },
          footer: s.footer ?? {},
          checkout: { enabled: s.checkout?.enabled ?? false, methods: s.checkout?.methods ?? [] },
          shipping: { flatRate: s.shipping?.flatRate ?? 0, freeOver: s.shipping?.freeOver ?? null, note: s.shipping?.note ?? "" },
          policies: s.policies ?? {},
        },
        null,
      );
      await refresh();
      toast("Settings saved.");
    } catch (error) {
      toast(describeError(error), "negative");
    } finally {
      setSaving(false);
    }
  };

  const cleanUp = async () => {
    setCleaning(true);
    try {
      const unused = await api.unusedMedia();
      const uploaded = unused.filter((m) => m.storagePath);
      if (uploaded.length === 0) {
        toast("No unused images to remove.");
        return;
      }
      if (!(await confirm({ title: `Delete ${uploaded.length} unused ${uploaded.length === 1 ? "image" : "images"}?`, body: "These uploads aren’t used by any product. They will be deleted from storage.", confirm: "Delete images", danger: true }))) return;
      const removed = await api.deleteMedia(uploaded.map((m) => m.id));
      const paths = removed.flatMap((m) => [m.storagePath, ...(m.variants ?? []).map((v) => (v as { path?: string }).path)]).filter((p): p is string => Boolean(p));
      await removeFiles([...new Set(paths)]);
      await refresh();
      toast(`Removed ${removed.length} ${removed.length === 1 ? "image" : "images"}.`);
    } catch (error) {
      toast(describeError(error), "negative");
    } finally {
      setCleaning(false);
    }
  };

  return (
    <>
      <PageHeader title="Settings" description="Store details and housekeeping." actions={<Button variant="primary" onClick={save} loading={saving} disabled={!dirty}>Save settings</Button>} />
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel title="Store">
          <div className="grid gap-5">
            <Field label="Store name" htmlFor="s-name" hint="Shown in the admin."><Input id="s-name" maxLength={60} value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} /></Field>
            <Field label="Low stock alert" htmlFor="s-low" hint="The overview and product list flag a size when this many pieces or fewer are left."><Input id="s-low" inputMode="numeric" value={String(s.lowStockThreshold)} onChange={(e) => setS({ ...s, lowStockThreshold: Number(e.target.value.replace(/\D/g, "")) || 0 })} className="max-w-32" /></Field>
          </div>
        </Panel>

        <Panel title="Maintenance">
          <div className="flex flex-col items-start gap-3">
            <p className="text-[13px] leading-relaxed text-muted-foreground">Replaced or removed photos stay in storage until you clean them up. Only uploads that nothing uses are deleted.</p>
            <Button onClick={cleanUp} loading={cleaning}>Clean up unused images</Button>
          </div>
        </Panel>
      </div>
    </>
  );
}
