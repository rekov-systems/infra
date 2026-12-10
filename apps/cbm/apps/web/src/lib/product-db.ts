import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { SavedProduct } from "@cbm/domain";

interface CbmDb extends DBSchema {
  products: {
    key: string;
    value: SavedProduct;
  };
  projects: {
    key: string;
    value: {
      id: string;
      name: string;
      tags: string[];
      customer?: string;
      updatedAt: number;
      payload: string;
    };
  };
}

export interface LocalProject {
  id: string;
  name: string;
  tags: string[];
  customer?: string;
  updatedAt: number;
  payload: string;
}

let dbPromise: Promise<IDBPDatabase<CbmDb>> | null = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<CbmDb>("cbm-platform", 1, {
      upgrade(db) {
        db.createObjectStore("products", { keyPath: "id" });
        db.createObjectStore("projects", { keyPath: "id" });
      },
    });
  }
  return dbPromise;
}

export async function listProducts(): Promise<SavedProduct[]> {
  return (await getDb()).getAll("products");
}

export async function saveProduct(product: SavedProduct): Promise<void> {
  await (await getDb()).put("products", product);
}

export async function deleteProduct(id: string): Promise<void> {
  await (await getDb()).delete("products", id);
}

export async function listProjects(): Promise<LocalProject[]> {
  return (await getDb()).getAll("projects");
}

export async function saveProject(project: LocalProject) {
  await (await getDb()).put("projects", project);
}

export async function deleteProject(id: string): Promise<void> {
  await (await getDb()).delete("projects", id);
}

export async function getProject(id: string) {
  return (await getDb()).get("projects", id);
}
