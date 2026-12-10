import type { SavedFreightQuote } from "@/lib/freight-quotes";
import { cloudApi } from "@/lib/cloud-api";

export interface AccountUser { id: string; email: string }
export interface CloudProject { id: string; name: string; tags: string[]; customer?: string; updatedAt: number; payload: string }
export interface CloudTariffScenario { id: string; mode: "sea" | "air" | "road" | "rail"; label: string; ratePerWM: number; rateBasis: "wm" | "chargeable_kg"; divisor: number; currency: string; savedAt: number; validFrom?: string; validTo?: string }
export type CloudFreightQuote = SavedFreightQuote;

async function accountApi<T>(path: string, userId: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("x-cbm-owner-id", userId);
  const response = await cloudApi(path, { ...init, headers });
  const data = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(data.error ?? "ACCOUNT_STORAGE_UNAVAILABLE");
  return data;
}

export async function findAccountSession(token: string): Promise<AccountUser | null> {
  const response = await cloudApi("/v1/accounts/session", { headers: { "x-cbm-session-token": token } });
  if (!response.ok) throw new Error("ACCOUNT_STORAGE_UNAVAILABLE");
  const data = await response.json() as { user?: AccountUser | null };
  return data.user ?? null;
}

export async function listCloudProjects(userId: string): Promise<CloudProject[]> {
  return (await accountApi<{ projects: CloudProject[] }>("/v1/accounts/projects", userId)).projects;
}
export async function getCloudProject(userId: string, id: string): Promise<CloudProject | null> {
  try { return (await accountApi<{ project: CloudProject }>(`/v1/accounts/projects/${encodeURIComponent(id)}`, userId)).project; }
  catch (error) { if (error instanceof Error && error.message === "PROJECT_NOT_FOUND") return null; throw error; }
}
export async function saveCloudProject(userId: string, project: CloudProject): Promise<boolean> {
  await accountApi("/v1/accounts/projects", userId, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(project) });
  return true;
}
export async function deleteCloudProject(userId: string, id: string): Promise<boolean> {
  try { await accountApi(`/v1/accounts/projects/${encodeURIComponent(id)}`, userId, { method: "DELETE" }); return true; }
  catch (error) { if (error instanceof Error && error.message === "PROJECT_NOT_FOUND") return false; throw error; }
}
export async function updateCloudProjectTags(userId: string, id: string, tags: string[]): Promise<boolean> {
  await accountApi(`/v1/accounts/projects/${encodeURIComponent(id)}`, userId, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ tags }) });
  return true;
}

export async function listTariffScenarios(userId: string): Promise<CloudTariffScenario[]> {
  return (await accountApi<{ scenarios: CloudTariffScenario[] }>("/v1/accounts/scenarios", userId)).scenarios;
}
export async function saveTariffScenario(userId: string, scenario: CloudTariffScenario): Promise<boolean> {
  await accountApi("/v1/accounts/scenarios", userId, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(scenario) });
  return true;
}
export async function deleteTariffScenario(userId: string, id: string): Promise<boolean> {
  await accountApi(`/v1/accounts/scenarios/${encodeURIComponent(id)}`, userId, { method: "DELETE" });
  return true;
}
export async function listFreightQuotes(userId: string): Promise<CloudFreightQuote[]> {
  return (await accountApi<{ quotes: CloudFreightQuote[] }>("/v1/accounts/quotes", userId)).quotes;
}
export async function saveFreightQuote(userId: string, quote: CloudFreightQuote): Promise<void> {
  await accountApi("/v1/accounts/quotes", userId, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ quote }) });
}
export async function deleteFreightQuote(userId: string, id: string): Promise<boolean> {
  await accountApi(`/v1/accounts/quotes/${encodeURIComponent(id)}`, userId, { method: "DELETE" });
  return true;
}
