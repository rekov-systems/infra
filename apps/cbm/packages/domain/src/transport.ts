import type { TransportModeSchema } from "./schemas";
import type { z } from "zod";

export type TransportMode = z.infer<typeof TransportModeSchema>;

/** kg per 1 m³ for chargeable weight */
export function volumetricKgPerM3(mode: TransportMode): number {
  switch (mode) {
    case "sea":
      return 1000;
    case "air":
      return 167;
    case "road":
      return 333;
    case "rail":
      return 1000;
    default:
      return 1000;
  }
}

export function transportModeLabel(mode: TransportMode): string {
  switch (mode) {
    case "sea":
      return "Sea Freight (1 m³ = 1,000 kg)";
    case "air":
      return "Air Freight (1 m³ = 167 kg)";
    case "road":
      return "Road (1 m³ = 333 kg)";
    case "rail":
      return "Rail (1 m³ = 1,000 kg)";
  }
}