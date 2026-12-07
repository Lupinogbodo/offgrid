import { describe, expect, it } from "vitest";
import { sizeSystem, type Appliance, type Settings } from "./sizing";

const app = (watts: number, hours: number, qty = 1, surge = 1): Appliance => ({
  id: String(Math.random()),
  name: "x",
  watts,
  hours,
  qty,
  surge,
});

const settings: Settings = { sunHours: 4, autonomyDays: 1, chemistry: "lifepo4", moduleWatts: 400, simultaneity: 1 };

describe("sizeSystem", () => {
  it("returns an empty system when there is nothing to power", () => {
    const s = sizeSystem([], settings);
    expect(s.modules).toBe(0);
    expect(s.batteryAh).toBe(0);
    expect(sizeSystem([app(0, 5), app(100, 0)], settings).dailyAcWh).toBe(0);
  });

  it("matches a hand calculation", () => {
    const s = sizeSystem([app(100, 10)], settings); // 1000 Wh/day
    expect(s.dailyAcWh).toBe(1000);
    expect(s.dailyDcWh).toBeCloseTo(1111.1, 1);
    expect(s.batteryNominalWh).toBeCloseTo(1388.9, 1); // 1111 / 0.8
    expect(s.panelsNeededW).toBeCloseTo(389.9, 0); // 1111 / 0.95 / (4 * 0.75)
    expect(s.modules).toBe(1);
    expect(s.arrayW).toBe(400);
    expect(s.systemVolts).toBe(12);
  });

  it("needs more panels where sunlight is poorer", () => {
    const load = [app(200, 10)];
    const sunny = sizeSystem(load, { ...settings, sunHours: 6 });
    const dull = sizeSystem(load, { ...settings, sunHours: 2.5 });
    expect(dull.arrayW).toBeGreaterThan(sunny.arrayW);
  });

  it("scales the battery with autonomy and chemistry", () => {
    const load = [app(150, 8)];
    const one = sizeSystem(load, settings);
    const three = sizeSystem(load, { ...settings, autonomyDays: 3 });
    expect(three.batteryNominalWh).toBeCloseTo(one.batteryNominalWh * 3, 5);
    const lead = sizeSystem(load, { ...settings, chemistry: "lead" });
    expect(lead.batteryNominalWh).toBeGreaterThan(one.batteryNominalWh * 1.5);
  });

  it("raises system voltage and inverter size for large loads", () => {
    const big = sizeSystem([app(1500, 1, 1, 3), app(100, 24, 5)], settings);
    expect(big.inverterW).toBeGreaterThanOrEqual(2000);
    expect(big.systemVolts).toBeGreaterThanOrEqual(24);
    const huge = sizeSystem([app(2000, 4, 4)], settings);
    expect(huge.systemVolts).toBe(48);
  });

  it("sizes the inverter for motor starts", () => {
    const pump = sizeSystem([app(370, 2, 1, 3)], settings);
    // running 370 W + 740 W surge extra = 1110 W; half of that is below the 1.25x running figure
    expect(pump.inverterW).toBeGreaterThanOrEqual(500);
    expect(pump.surgeW).toBe(1110);
  });

  it("ignores impossible input rather than producing NaN", () => {
    const s = sizeSystem([app(Number.NaN, 5), app(-50, 5), app(100, 48)], settings);
    expect(Number.isFinite(s.dailyAcWh)).toBe(true);
    expect(s.dailyAcWh).toBe(2400); // hours capped at 24
  });

  it("warns about low sunlight", () => {
    expect(sizeSystem([app(100, 5)], { ...settings, sunHours: 2 }).warnings.length).toBeGreaterThan(0);
  });
});
