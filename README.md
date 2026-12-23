# Lambda Layout Lab

<p align="center">
  <img src="assets/lambda-layout-mark.svg" width="88" alt="Lambda Layout mark">
</p>

<h1 align="center">A browser-first CMOS layout workbench</h1>

<p align="center">
  <strong>Draw masks, author schematics, generate analog PCells, route connections, inspect 3D silicon, and explore extracted performance — entirely in the browser.</strong>
</p>

<p align="center">
  <a href="https://a1vi.github.io/lambda-layout-lab/">Live GitHub Pages demo</a> ·
  <a href="https://lambda-layout-lab-k7m4.glitteringpaper8.chatgpt.site/">Hosted workbench preview</a> ·
  <a href="docs/Lambda%20Layout%20guide.html">Guided workbook</a>
</p>

![Lambda Layout workbench preview](assets/workbench-preview.png)

## Why this exists

Lambda Layout is an educational, interactive IC-design studio inspired by professional analog layout workflows. It is designed to help a beginner move through the same connected loop used by a real design team:

```text
Schematic → PCell / mask layout → extraction → verification → analog exploration → 3D/package review
```

Everything in the demo is local and inspectable. The project uses simplified teaching decks and browser models, so it is ideal for learning, demonstrations, and early architecture studies — not foundry sign-off.

## Explore the workbench

![Connected design flow](assets/design-flow.svg)

| Workspace | What you can do |
| --- | --- |
| Layout | Edit multi-layer masks, use guides, copy/array/transform shapes, place vias, probe nets, and route interactively. |
| Schematic editor | Build MOS/passive schematics, wire terminals, name ports, preview layout changes, and generate editable masks. |
| PCell generator | Create multi-finger MOSFETs, differential pairs, common-centroid mirrors, interdigitated devices, guard rings, MOM capacitors, and poly resistors. |
| Verification | Run teaching DRC/LVS-style checks, inspect extracted W/L and parasitics, and cross-probe layout ↔ schematic. |
| Analog lab | Run transient, DC, operating-point, truth-table, matching, RC, route-comparison, and waveform experiments. |
| Design analysis | Explore AC response, PVT corners, Monte Carlo mismatch, parameter sweeps, noise estimates, engineering constraints, and route assistance. |
| Silicon / Package | Orbit a 3D process stack, slice the die, inspect carrier-flow illustrations, and review a 3D IC package/padframe. |
| RTL / GDSII builder | Map supported Boolean/RTL blocks to transistor-level teaching layouts and export educational GDSII/SPICE streams. |

## A more professional connected flow

![Connected Lambda Layout architecture](assets/architecture.svg)

The right-hand schematic, extraction inspector, airwires, route assistant, silicon stack, package view, and project checkpoints all read the same project document. That keeps the demo coherent instead of presenting disconnected feature screens.

## Quick start

1. Open the [live demo](https://a1vi.github.io/lambda-layout-lab/).
2. Choose **Projects → Repair an inverter** for the guided route/verify lesson.
3. Open **Schematic editor** to draw or edit a circuit.
4. Choose **PCell generator** for a multi-finger MOS, differential pair, current mirror, guard ring, MOM capacitor, or poly resistor.
5. Open **Design analysis** to inspect health, AC, PVT, Monte Carlo, sweep, noise, constraints, and route-assistant tabs.
6. Use **Save layout** to export a JSON project. The standalone offline build and detailed workbook are also available in the [Releases/files section](https://github.com/a1vi/lambda-layout-lab).

## Run locally

The site is a static browser application. Clone the repository and serve the root folder with any static server:

```bash
git clone https://github.com/a1vi/lambda-layout-lab.git
cd lambda-layout-lab
python -m http.server 8000
```

Then open `http://localhost:8000`.

## Educational scope

The PDK decks, extraction, SPICE estimates, carrier animation, and GDSII stream are intentionally simplified and open for inspection. They do not replace qualified foundry decks, calibrated device models, sign-off DRC/LVS, parasitic extraction, timing closure, or tape-out review.

## Project assets

- `index.html` and the adjacent JavaScript/CSS files form the static workbench.
- `docs/Lambda Layout guide.html` is a printable guided workbook.
- `assets/` contains the README visuals used for the project landing page.

## License

MIT — see [LICENSE](LICENSE).
