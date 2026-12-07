# Offgrid

## URL: https://offgrid-ashy.vercel.app/

A solar system sizer for homes, shops, schools and clinics without reliable grid power.

List what you need to run (there are presets for lights, fans, fridges, pumps, sewing machines, vaccine refrigerators and more), choose your location, and Offgrid returns the number of panels, battery capacity, inverter size, system voltage and charge controller rating, designed around the darkest month of the year.

## How it works

- **Sunlight**: monthly average peak sun hours for your location from NASA POWER, designed for the worst month by default so the system works year round. A manual override is available if the data cannot be loaded.
- **Energy**: daily watt-hours from your loads, plus 10% inverter losses.
- **Battery**: energy for the days of backup you choose, divided by usable depth of discharge (80% for LiFePO4, 50% for lead-acid).
- **Panels**: daily energy divided by sun hours and a 0.75 system derate (heat, dust, wiring, controller losses), adjusted for battery round-trip efficiency.
- **Inverter**: sized for the running load with 25% headroom, and for the biggest motor starting surge, then rounded up to a standard size.
- **System voltage**: 12 V for small systems, 24 V once the inverter passes 1 kW or the array passes 600 W, and 48 V beyond 3 kW or 1.8 kW of panels.
- **Share link**: your whole setup is encoded in the URL so you can send it to an installer.

The calculations are in `src/sizing.ts` with tests in `src/sizing.test.ts`, including a hand-checked example.

## Limits

This is a planning estimate. A qualified installer must confirm cable sizes, fusing, panel string wiring and exact products. Real-world results depend on tilt, shading and equipment quality.

## Data

Sunlight: [NASA POWER](https://power.larc.nasa.gov/). Place search: [Open-Meteo](https://open-meteo.com/).

## Stack

React, TypeScript and Vite.

## Run it locally

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # unit tests for the core logic
npm run build      # type-check and production build
```

## Deploy to Vercel

Push this folder to its own GitHub repository, then import it at [vercel.com/new](https://vercel.com/new). Vercel detects Vite automatically (build command `npm run build`, output directory `dist`), so no configuration is needed.

## Licence

MIT
