import type { LoadingPermissions, ProductCategorySchema } from "./schemas";
import type { z } from "zod";
import type { ShapeKind } from "./shapes";

export type ProductCategory = z.infer<typeof ProductCategorySchema>;

export interface SavedProduct {
  id: string;
  name: string;
  category: ProductCategory;
  shape: ShapeKind;
  lengthMm?: number;
  widthMm?: number;
  heightMm?: number;
  diameterMm?: number;
  weightG?: number;
  sku?: string;
  rowDefaults: Partial<LoadingPermissions>;
}