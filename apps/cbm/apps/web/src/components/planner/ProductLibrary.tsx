"use client";

import { useLocale } from "@/components/shell/locale";
import { deleteProduct, listProducts, saveProduct } from "@/lib/product-db";
import { usePlannerStore } from "@/stores/planner-store";
import { newLineId, type SavedProduct } from "@cbm/domain";
import { useEffect, useState } from "react";

const CATEGORIES = ["all", "electronics", "furniture", "clothing", "food", "industrial", "other"] as const;

export function ProductLibrary() {
  const { t, td  } = useLocale();
  const filter = usePlannerStore((s) => s.libraryFilter);
  const setFilter = usePlannerStore((s) => s.setLibraryFilter);
  const addLine = usePlannerStore((s) => s.addLine);
  const setLine = usePlannerStore((s) => s.setLine);
  const lines = usePlannerStore((s) => s.lines);
  const [products, setProducts] = useState<SavedProduct[]>([]);
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    void listProducts().then(setProducts).catch(() => setMessage("products.loadError"));
  }, [t]);

  const visible = products.filter((p) => filter === "all" || p.category === filter);

  function insertProduct(p: SavedProduct) {
    addLine();
    const id = usePlannerStore.getState().lines.at(-1)?.lineId;
    if (!id) return;
    setLine(id, {
      lineId: id,
      name: p.name,
      category: p.category,
      sku: p.sku,
      shape: p.shape,
      lengthMm: p.lengthMm ?? 0,
      widthMm: p.widthMm ?? 0,
      heightMm: p.heightMm ?? 0,
      diameterMm: p.diameterMm,
      quantity: 1,
      unitWeightG: p.weightG,
      permissions: { ...usePlannerStore.getState().lines.find((l) => l.lineId === id)!.permissions, ...p.rowDefaults },
    });
  }

  async function saveFromRow(lineId: string) {
    const line = lines.find((l) => l.lineId === lineId);
    if (!line?.name.trim()) {
      setMessage("products.nameRequired");
      return;
    }
    setBusyId(lineId);
    setMessage("");
    const product: SavedProduct = {
      id: `prod_${newLineId()}`,
      name: line.name,
      category: line.category,
      shape: line.shape,
      lengthMm: line.lengthMm,
      widthMm: line.widthMm,
      heightMm: line.heightMm,
      diameterMm: line.diameterMm,
      weightG: line.unitWeightG,
      sku: line.sku,
      rowDefaults: line.permissions,
    };
    try {
      await saveProduct(product);
      setProducts(await listProducts());
      setMessage("products.saved");
    } catch {
      setMessage("products.saveError");
    } finally {
      setBusyId(null);
    }
  }

  async function removeProduct(id: string) {
    try {
      await deleteProduct(id);
      setProducts(await listProducts());
      setMessage("products.deleted");
    } catch {
      setMessage("products.deleteError");
    }
  }

  return (
    <div>
      <label>
        {t("products.filter")}
        <select className="ml-2" value={filter} onChange={(e) => setFilter(e.target.value)}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c === "all" ? t("products.all") : t(`cargo.${({ electronics: "electronics", furniture: "furniture", clothing: "textiles", food: "food", industrial: "industrial", other: "other" } as const)[c]}`)}
            </option>
          ))}
        </select>
      </label>
      {visible.length === 0 ? <p className="mt-2">{t("products.empty")}</p> : null}
      <ul className="mt-2 space-y-1">
        {visible.map((p) => (
          <li key={p.id} className="flex justify-between gap-2">
            <span>{p.name}</span>
            <div className="flex gap-2">
              <button type="button" className="btn btn-ghost text-sm" onClick={() => insertProduct(p)}>{t("products.add")}</button>
              <button type="button" className="btn btn-ghost text-sm" onClick={() => void removeProduct(p.id)}>{t("products.delete")}</button>
            </div>
          </li>
        ))}
      </ul>
      {lines.length ? <div className="mt-3 grid gap-2">
        <strong className="text-sm">{t("products.saveRow")}</strong>
        {lines.map((line, index) => <div key={line.lineId} className="flex items-center justify-between gap-2 text-sm">
          <span className="truncate">{line.name || `${t("products.rowFallback")} ${index + 1}`}</span>
          <button type="button" className="btn btn-primary" disabled={busyId === line.lineId} onClick={() => void saveFromRow(line.lineId)}>{busyId === line.lineId ? t("products.saving") : t("products.save")}</button>
        </div>)}
      </div> : null}
      {message ? <p className="mt-2 text-sm" role="status">{td(message)}</p> : null}
    </div>
  );
}
