export interface Appliance {
  id: string;
  name: string;
  watts: number;
  qty: number;
  hours: number;
  /** Starting surge as a multiple of running watts (motors and compressors need more). */
  surge: number;
}

export type Chemistry = "lifepo4" | "lead";

export interface Settings {
  /** Peak sun hours (kWh/m²/day) used for the design. */
  sunHours: number;
  autonomyDays: number;
  chemistry: Chemistry;
  moduleWatts: number;
  /** Share of listed loads expected to run at the same moment, 0-1. */
  simultaneity: number;
}

export interface Sizing {
  dailyAcWh: number;
  dailyDcWh: number;
  runningW: number;
  surgeW: number;
  inverterW: number;
  systemVolts: 12 | 24 | 48;
  batteryUsableWh: number;
  batteryNominalWh: number;
  batteryAh: number;
  panelsNeededW: number;
  modules: number;
  arrayW: number;
  controllerA: number;
  controllers: number;
  warnings: string[];
}

export const CHEMISTRY = {
  lifepo4: { label: "Lithium iron phosphate (LiFePO4)", dod: 0.8, roundTrip: 0.95 },
  lead: { label: "Deep-cycle lead-acid (AGM or flooded)", dod: 0.5, roundTrip: 0.8 },
} as const;

export const INVERTER_EFFICIENCY = 0.9;
export const SYSTEM_DERATE = 0.75; // temperature, dust, wiring and controller losses
const INVERTER_SIZES = [300, 500, 800, 1000, 1500, 2000, 3000, 4000, 5000, 8000, 10000];
const CONTROLLER_SIZES = [10, 20, 30, 40, 50, 60, 80, 100];

const finite = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
const roundUpTo = (n: number, steps: number[]) => steps.find((s) => s >= n) ?? Math.ceil(n / 1000) * 1000;

export function sizeSystem(appliances: Appliance[], s: Settings): Sizing {
  const warnings: string[] = [];
  const loads = appliances.map((a) => ({
    running: finite(a.watts) * finite(a.qty),
    daily: finite(a.watts) * finite(a.qty) * Math.min(24, finite(a.hours)),
    surgeExtra: finite(a.watts) * (Math.max(1, a.surge) - 1), // extra for one unit starting
  }));

  const dailyAcWh = loads.reduce((t, l) => t + l.daily, 0);
  const totalRunning = loads.reduce((t, l) => t + l.running, 0);
  const runningW = totalRunning * Math.min(1, Math.max(0.1, s.simultaneity));
  const biggestSurge = loads.reduce((m, l) => Math.max(m, l.surgeExtra), 0);
  const surgeW = runningW + biggestSurge;

  const empty = dailyAcWh === 0;
  if (empty) {
    return {
      dailyAcWh: 0, dailyDcWh: 0, runningW: 0, surgeW: 0, inverterW: 0, systemVolts: 12,
      batteryUsableWh: 0, batteryNominalWh: 0, batteryAh: 0, panelsNeededW: 0, modules: 0, arrayW: 0,
      controllerA: 0, controllers: 0, warnings,
    };
  }

  // Inverter must carry the running load with headroom and ride through the largest motor start.
  const inverterW = roundUpTo(Math.max(runningW * 1.25, surgeW / 2), INVERTER_SIZES);
  const dailyDcWh = dailyAcWh / INVERTER_EFFICIENCY;
  const chem = CHEMISTRY[s.chemistry];

  const sun = Math.max(0.5, s.sunHours);
  const panelsNeededW = dailyDcWh / chem.roundTrip / (sun * SYSTEM_DERATE);
  const moduleWatts = Math.max(50, s.moduleWatts);
  const modules = Math.max(1, Math.ceil(panelsNeededW / moduleWatts));
  const arrayW = modules * moduleWatts;

  // A higher voltage keeps currents, cable sizes and losses manageable as the system grows.
  const byInverter = inverterW <= 1000 ? 12 : inverterW <= 3000 ? 24 : 48;
  const byArray = arrayW <= 600 ? 12 : arrayW <= 1800 ? 24 : 48;
  const systemVolts = Math.max(byInverter, byArray) as 12 | 24 | 48;

  const batteryUsableWh = dailyDcWh * Math.max(0.5, s.autonomyDays);
  const batteryNominalWh = batteryUsableWh / chem.dod;
  const batteryAh = batteryNominalWh / systemVolts;

  const controllerA = (arrayW / systemVolts) * 1.25;
  const controllers = Math.ceil(controllerA / CONTROLLER_SIZES[CONTROLLER_SIZES.length - 1]);

  if (s.sunHours < 3) warnings.push("Sunlight is low at this location in the design month. Consider designing for a shorter dark season, adding a generator input, or reducing loads.");
  if (inverterW > 5000) warnings.push("This is a large system. Have a qualified installer check cabling, fusing and protection before you buy.");
  if (s.chemistry === "lead" && s.autonomyDays > 2) warnings.push("Lead-acid banks this size are heavy and cycle poorly when often deeply discharged. LiFePO4 usually costs less over its lifetime.");
  if (loads.some((l) => l.surgeExtra > 0) && biggestSurge > inverterW) warnings.push("The largest motor load may not start on this inverter. Consider a soft starter or a DC pump.");

  return {
    dailyAcWh, dailyDcWh, runningW, surgeW, inverterW, systemVolts,
    batteryUsableWh, batteryNominalWh, batteryAh,
    panelsNeededW, modules, arrayW,
    controllerA: roundUpTo(controllerA / Math.max(1, controllers), CONTROLLER_SIZES),
    controllers: Math.max(1, controllers),
    warnings,
  };
}

export interface Preset {
  name: string;
  watts: number;
  hours: number;
  surge: number;
  group: "Home" | "Business" | "Clinic & school" | "Farm";
}

export const PRESETS: Preset[] = [
  { name: "LED bulb", watts: 8, hours: 5, surge: 1, group: "Home" },
  { name: "Ceiling or table fan", watts: 50, hours: 8, surge: 1.5, group: "Home" },
  { name: "Phone charging", watts: 10, hours: 3, surge: 1, group: "Home" },
  { name: "Laptop", watts: 60, hours: 5, surge: 1, group: "Home" },
  { name: "LED television", watts: 50, hours: 4, surge: 1, group: "Home" },
  { name: "Radio", watts: 10, hours: 4, surge: 1, group: "Home" },
  { name: "Wi-Fi router", watts: 12, hours: 24, surge: 1, group: "Home" },
  { name: "Fridge (efficient, average draw)", watts: 100, hours: 10, surge: 3, group: "Home" },
  { name: "Chest freezer (average draw)", watts: 120, hours: 10, surge: 3, group: "Business" },
  { name: "Sewing machine", watts: 100, hours: 4, surge: 2, group: "Business" },
  { name: "Hair clippers", watts: 15, hours: 3, surge: 1, group: "Business" },
  { name: "Blender", watts: 350, hours: 0.3, surge: 2, group: "Business" },
  { name: "Grain mill (small)", watts: 1500, hours: 1, surge: 3, group: "Farm" },
  { name: "Water pump (0.5 hp)", watts: 370, hours: 2, surge: 3, group: "Farm" },
  { name: "Electric fence energiser", watts: 10, hours: 24, surge: 1, group: "Farm" },
  { name: "Vaccine refrigerator (average draw)", watts: 60, hours: 12, surge: 2, group: "Clinic & school" },
  { name: "Oxygen concentrator", watts: 300, hours: 10, surge: 2, group: "Clinic & school" },
  { name: "Medical LED exam light", watts: 20, hours: 6, surge: 1, group: "Clinic & school" },
  { name: "Projector", watts: 200, hours: 3, surge: 1, group: "Clinic & school" },
  { name: "Desktop computer", watts: 120, hours: 6, surge: 1, group: "Clinic & school" },
];

export function formatWh(wh: number): string {
  return wh >= 1000 ? `${(wh / 1000).toFixed(wh >= 10000 ? 1 : 2)} kWh` : `${Math.round(wh)} Wh`;
}
