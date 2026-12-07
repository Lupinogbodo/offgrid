import { useEffect, useMemo, useState } from "react";
import { decodeState, encodeState, type Saved } from "./share";
import {
  CHEMISTRY,
  formatWh,
  PRESETS,
  sizeSystem,
  type Appliance,
  type Chemistry,
  type Settings,
} from "./sizing";
import { currentPosition, fetchSunHours, MONTHS, placeLabel, searchPlaces, type Place } from "./sun";

const STORE = "offgrid:v1";
const uid = () => Math.random().toString(36).slice(2, 9);
const fromPreset = (i: number): Appliance => {
  const p = PRESETS[i];
  return { id: uid(), name: p.name, watts: p.watts, hours: p.hours, qty: 1, surge: p.surge };
};

const DEFAULT: Saved = {
  appliances: [fromPreset(0), fromPreset(3), fromPreset(7)],
  settings: { sunHours: 4.5, autonomyDays: 1, chemistry: "lifepo4", moduleWatts: 400, simultaneity: 0.7 },
  manualSun: true,
  monthly: null,
  placeLabel: "",
};

function init(): Saved {
  const fromUrl = decodeState(window.location.hash);
  if (fromUrl) return fromUrl;
  try {
    const raw = localStorage.getItem(STORE);
    if (raw) return { ...DEFAULT, ...(JSON.parse(raw) as Saved) };
  } catch {
    /* ignore */
  }
  return DEFAULT;
}

export default function App() {
  const [state, setState] = useState<Saved>(init);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [designMonth, setDesignMonth] = useState<"worst" | "average">("worst");
  const [copied, setCopied] = useState(false);

  const { appliances, settings, monthly } = state;

  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(state));
    } catch {
      /* optional */
    }
  }, [state]);

  const patchSettings = (p: Partial<Settings>) => setState((s) => ({ ...s, settings: { ...s.settings, ...p } }));
  const patchApp = (id: string, p: Partial<Appliance>) =>
    setState((s) => ({ ...s, appliances: s.appliances.map((a) => (a.id === id ? { ...a, ...p } : a)) }));

  const applyMonthly = (m: number[], label: string, mode = designMonth) => {
    const sun = mode === "worst" ? Math.min(...m) : m.reduce((a, b) => a + b, 0) / 12;
    setState((s) => ({
      ...s,
      monthly: m,
      manualSun: false,
      placeLabel: label,
      settings: { ...s.settings, sunHours: Math.round(sun * 100) / 100 },
    }));
  };

  const pickPlace = async (p: Place, labelOverride?: string) => {
    setBusy(true);
    setError(null);
    setResults([]);
    try {
      applyMonthly(await fetchSunHours(p.lat, p.lon), labelOverride ?? placeLabel(p));
    } catch (e) {
      setError(`${(e as Error).message} You can type the peak sun hours yourself below.`);
    } finally {
      setBusy(false);
    }
  };

  const search = async () => {
    setBusy(true);
    setError(null);
    try {
      const found = await searchPlaces(query);
      setResults(found);
      if (!found.length) setError("No places found. Try a nearby town.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const locate = async () => {
    try {
      const { lat, lon } = await currentPosition();
      await pickPlace({ name: "Your location", region: "", country: "", lat, lon }, "Your location");
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const changeMode = (mode: "worst" | "average") => {
    setDesignMonth(mode);
    if (monthly) applyMonthly(monthly, state.placeLabel, mode);
  };

  const sizing = useMemo(() => sizeSystem(appliances, settings), [appliances, settings]);
  const maxSun = monthly ? Math.max(...monthly, 1) : 1;
  const grouped = useMemo(() => {
    const out = new Map<string, number[]>();
    PRESETS.forEach((p, i) => out.set(p.group, [...(out.get(p.group) ?? []), i]));
    return [...out.entries()];
  }, []);

  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}#${encodeState(state)}`;
    window.history.replaceState(null, "", url);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      /* the address bar now holds the link anyway */
    }
  };

  const none = sizing.dailyAcWh === 0;

  return (
    <div className="app">
      <header>
        <div>
          <p className="tag">Solar sizing for homes, shops, schools and clinics</p>
          <h1>Offgrid</h1>
          <p className="lede">List what you need to power. Get the panels, battery, inverter and controller to run it, sized for the
            darkest month at your location.</p>
        </div>
      </header>

      <div className="cols">
        <div className="left">
          <section className="card">
            <h2>1 · Location</h2>
            <form onSubmit={(e) => { e.preventDefault(); void search(); }} className="row">
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a town" aria-label="Search a town" />
              <button type="submit" disabled={busy || query.trim().length < 2}>{busy ? "…" : "Find"}</button>
              <button type="button" className="ghost" onClick={locate}>Locate me</button>
            </form>
            {results.length > 0 && (
              <ul className="results">
                {results.map((p) => (
                  <li key={`${p.lat},${p.lon}`}><button type="button" onClick={() => void pickPlace(p)}>{placeLabel(p)}</button></li>
                ))}
              </ul>
            )}
            {error && <p className="error" role="alert">{error}</p>}
            {monthly && (
              <>
                <p className="sub">{state.placeLabel}</p>
                <div className="bars" role="img" aria-label="Peak sun hours by month">
                  {monthly.map((v, i) => (
                    <div key={i} className="bar-col" title={`${MONTHS[i]}: ${v.toFixed(1)} sun hours`}>
                      <div className={v === Math.min(...monthly) ? "bar low" : "bar"} style={{ height: `${(v / maxSun) * 100}%` }} />
                      <span>{MONTHS[i][0]}</span>
                    </div>
                  ))}
                </div>
                <div className="seg" role="group" aria-label="Design month">
                  <button type="button" className={designMonth === "worst" ? "on" : ""} onClick={() => changeMode("worst")}>Darkest month</button>
                  <button type="button" className={designMonth === "average" ? "on" : ""} onClick={() => changeMode("average")}>Yearly average</button>
                </div>
              </>
            )}
            <label className="field">
              Peak sun hours per day {monthly ? "(from the data above)" : "(enter yours or search above)"}
              <input type="number" min={0.5} max={9} step={0.1} value={settings.sunHours}
                onChange={(e) => { patchSettings({ sunHours: e.target.valueAsNumber || 0.5 }); setState((s) => ({ ...s, manualSun: true })); }} />
            </label>
          </section>

          <section className="card">
            <h2>2 · What you need to power</h2>
            <div className="add">
              <select aria-label="Add an appliance" value="" onChange={(e) => {
                if (e.target.value === "") return;
                setState((s) => ({ ...s, appliances: [...s.appliances, fromPreset(Number(e.target.value))] }));
              }}>
                <option value="">+ Add from a list…</option>
                {grouped.map(([g, idx]) => (
                  <optgroup key={g} label={g}>
                    {idx.map((i) => <option key={i} value={i}>{PRESETS[i].name} · {PRESETS[i].watts} W</option>)}
                  </optgroup>
                ))}
              </select>
              <button type="button" className="ghost" onClick={() => setState((s) => ({ ...s, appliances: [...s.appliances, { id: uid(), name: "Custom item", watts: 50, hours: 4, qty: 1, surge: 1 }] }))}>Custom</button>
            </div>
            <div className="appliances">
              <div className="head"><span>Item</span><span>Watts</span><span>Qty</span><span>Hours/day</span><span /></div>
              {appliances.map((a) => (
                <div className="arow" key={a.id}>
                  <input value={a.name} aria-label="Name" onChange={(e) => patchApp(a.id, { name: e.target.value })} />
                  <input type="number" min={0} value={a.watts} aria-label="Watts" onChange={(e) => patchApp(a.id, { watts: e.target.valueAsNumber || 0 })} />
                  <input type="number" min={0} value={a.qty} aria-label="Quantity" onChange={(e) => patchApp(a.id, { qty: e.target.valueAsNumber || 0 })} />
                  <input type="number" min={0} max={24} step={0.5} value={a.hours} aria-label="Hours per day" onChange={(e) => patchApp(a.id, { hours: e.target.valueAsNumber || 0 })} />
                  <button type="button" className="x" aria-label={`Remove ${a.name}`} onClick={() => setState((s) => ({ ...s, appliances: s.appliances.filter((x) => x.id !== a.id) }))}>×</button>
                </div>
              ))}
              {appliances.length === 0 && <p className="sub">Nothing added yet.</p>}
            </div>
            <p className="hint">Check each label for real wattage. Fridges and freezers cycle on and off, so the list uses an average draw, not the nameplate figure.</p>
          </section>

          <section className="card">
            <h2>3 · Preferences</h2>
            <label className="field">
              Battery type
              <select value={settings.chemistry} onChange={(e) => patchSettings({ chemistry: e.target.value as Chemistry })}>
                {Object.entries(CHEMISTRY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </label>
            <label className="field">
              Days of backup with no sun: <b>{settings.autonomyDays}</b>
              <input type="range" min={1} max={4} step={0.5} value={settings.autonomyDays} onChange={(e) => patchSettings({ autonomyDays: Number(e.target.value) })} />
            </label>
            <label className="field">
              Share of items running at the same time: <b>{Math.round(settings.simultaneity * 100)}%</b>
              <input type="range" min={0.2} max={1} step={0.05} value={settings.simultaneity} onChange={(e) => patchSettings({ simultaneity: Number(e.target.value) })} />
            </label>
            <label className="field">
              Panel size you can buy
              <select value={settings.moduleWatts} onChange={(e) => patchSettings({ moduleWatts: Number(e.target.value) })}>
                {[100, 200, 300, 400, 450, 550].map((w) => <option key={w} value={w}>{w} W</option>)}
              </select>
            </label>
          </section>
        </div>

        <div className="right">
          <section className="card result" aria-live="polite">
            <div className="rhead">
              <h2>Your system</h2>
              <button type="button" className="ghost" onClick={share}>{copied ? "Link copied" : "Copy share link"}</button>
            </div>
            {none ? (
              <p className="sub">Add at least one item with watts and hours to see a system.</p>
            ) : (
              <>
                <div className="tiles">
                  <div className="tile"><span>Solar panels</span><b>{sizing.modules} × {settings.moduleWatts} W</b><small>{(sizing.arrayW / 1000).toFixed(2)} kW total</small></div>
                  <div className="tile"><span>Battery</span><b>{formatWh(sizing.batteryNominalWh)}</b><small>{Math.ceil(sizing.batteryAh)} Ah at {sizing.systemVolts} V</small></div>
                  <div className="tile"><span>Inverter</span><b>{sizing.inverterW} W</b><small>pure sine wave, {sizing.systemVolts} V input</small></div>
                  <div className="tile"><span>Charge controller</span><b>{sizing.controllers > 1 ? `${sizing.controllers} × ` : ""}{sizing.controllerA} A</b><small>MPPT, {sizing.systemVolts} V battery</small></div>
                </div>
                <dl className="figs">
                  <div><dt>Energy used per day</dt><dd>{formatWh(sizing.dailyAcWh)}</dd></div>
                  <div><dt>Including inverter losses</dt><dd>{formatWh(sizing.dailyDcWh)}</dd></div>
                  <div><dt>Running load (all items)</dt><dd>{Math.round(sizing.runningW)} W</dd></div>
                  <div><dt>Peak with biggest motor start</dt><dd>{Math.round(sizing.surgeW)} W</dd></div>
                  <div><dt>Sun hours used</dt><dd>{settings.sunHours.toFixed(1)} h/day</dd></div>
                </dl>
                {sizing.warnings.map((w) => <p key={w} className="warn">{w}</p>)}
                <p className="hint">
                  A planning estimate. Have a qualified installer confirm cable sizes, fuses, panel wiring and the exact
                  products before buying. Panels should face the equator and be tilted close to your latitude.
                </p>
              </>
            )}
          </section>
          <p className="credit">Sunlight data: NASA POWER (surface solar radiation climatology). Place search: Open-Meteo.</p>
        </div>
      </div>
    </div>
  );
}
