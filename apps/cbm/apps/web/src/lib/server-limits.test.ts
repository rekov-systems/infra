import { afterEach, describe, expect, it, vi } from "vitest";
import { getServerLimits } from "./server-limits";

describe("runtime request limits", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses hard technical defaults", () => {
    vi.stubEnv("CBM_MAX_CARGO_LINES", "");
    vi.stubEnv("CBM_MAX_IMPORT_BYTES", "");
    expect(getServerLimits()).toEqual({ maxCargoLines: 1000, maxImportBytes: 10 * 1024 * 1024 });
  });

  it("allows lower request caps and never raises the hard limits", () => {
    vi.stubEnv("CBM_MAX_CARGO_LINES", "250");
    vi.stubEnv("CBM_MAX_IMPORT_BYTES", "2097152");
    expect(getServerLimits()).toEqual({ maxCargoLines: 250, maxImportBytes: 2097152 });
    vi.stubEnv("CBM_MAX_CARGO_LINES", "50000");
    vi.stubEnv("CBM_MAX_IMPORT_BYTES", "50000000");
    expect(getServerLimits()).toEqual({ maxCargoLines: 1000, maxImportBytes: 10 * 1024 * 1024 });
  });

  it("ignores invalid and non-positive configuration", () => {
    vi.stubEnv("CBM_MAX_CARGO_LINES", "0");
    vi.stubEnv("CBM_MAX_IMPORT_BYTES", "not-a-number");
    expect(getServerLimits()).toEqual({ maxCargoLines: 1000, maxImportBytes: 10 * 1024 * 1024 });
  });
});
