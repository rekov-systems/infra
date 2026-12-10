export type UsageOperation = "planner" | "advanced";

export async function checkUsage(operation: UsageOperation): Promise<"allowed" | "limit" | "unavailable"> {
  try {
    const response = await fetch("/api/billing/usage", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ operation, phase: "check" }),
      cache: "no-store",
    });
    if (!response.ok) return "unavailable";
    const data = await response.json() as { allowed?: boolean };
    return data.allowed ? "allowed" : "limit";
  } catch {
    return "unavailable";
  }
}

export async function commitUsage(operation: UsageOperation): Promise<"allowed" | "limit" | "unavailable"> {
  try {
    const response = await fetch("/api/billing/usage", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ operation, phase: "commit" }),
      cache: "no-store",
    });
    if (!response.ok && response.status !== 429) return "unavailable";
    const data = await response.json() as { allowed?: boolean };
    return data.allowed ? "allowed" : "limit";
  } catch {
    return "unavailable";
  }
}
