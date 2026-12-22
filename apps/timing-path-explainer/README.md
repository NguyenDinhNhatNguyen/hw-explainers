# Timing Path Explainer

Read FPGA and ASIC timing reports from Vivado, Quartus, Cadence Genus/Tempus and OpenSTA right in your browser. Each path is broken down to show where its delay goes, the worst registers are grouped into hotspots, and every failing path gets a likely fix. Reports never leave your machine.

![Timing Path Explainer analyzing a Vivado report with four failing paths](docs/screenshot-light.png)

**Try it:** https://nguyendinhnhatnguyen.github.io/hw-explainers/timing-path-explainer/

---

## Access

### Option 1: Online

Open https://nguyendinhnhatnguyen.github.io/hw-explainers/timing-path-explainer/ in any modern browser. Nothing to install, no sign-in.

### Option 2: Run it locally

You need Git and either Node.js 18+ or Python 3.

```bash
git clone https://github.com/NguyenDinhNhatNguyen/hw-explainers.git
cd hw-explainers/apps/timing-path-explainer

# with Node.js
npm start

# or with Python
python3 -m http.server 8000 --directory site
```

Then open http://localhost:8000.

> Opening `site/index.html` directly (a `file://` URL) still works for reports you paste in, but the **Samples** buttons will not load because browsers block reading local files. Use a local server as shown above.

### Option 3: Host your own copy on GitHub Pages

1. Fork this repository.
2. Go to **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.
3. Push a commit to `main`. The workflow in `.github/workflows/ci.yml` runs the tests, then publishes all four apps.
4. Your copy will be at `https://<your-username>.github.io/hw-explainers/timing-path-explainer/` (also shown under **Actions** and **Settings → Pages**).

## Usage

1. Pick a tool tab: **Vivado**, **Quartus**, **Cadence Genus / Tempus** or **OpenSTA / PrimeTime**.
2. Export a report with the command shown in that tab (there is a **Copy** button). For Vivado, on a routed checkpoint:
   ```tcl
   report_timing -delay_type max -max_paths 50 -nworst 1 -sort_by slack -file timing_paths.rpt
   ```
3. Paste the report, drop the file onto the text box, or click **Import file**, then click **Analyze**.
4. Read the results:
   - **Verdict**: how many paths fail, the worst slack, and the main causes.
   - **Summary figures**: WNS, TNS, WHS, Fmax against target (Quartus), design-rule violations (Tempus).
   - **Hotspots**: the start and end registers that appear most often among failing paths.
   - **Each path**: a bar splitting logic, routing and clock effects against the required time, suggested fixes, and **Step by step** with delay per cell, net and module.

### Link paths to your RTL and netlist

Each path can be opened in a three-pane view: the path's points from the report, the RTL that creates them, and the post-synthesis netlist cells they map to.

- **Load RTL (optional)**: Verilog HDL (`.v`), SystemVerilog (`.sv`) or VHDL (`.vhd`). Start and end registers appear as chips on each path; cells with no RTL name of their own (LUTs, generated gates) are shown as part of the logic driving the end register.
- **Load netlist (optional)**: a post-synthesis Verilog netlist, for example from Vivado `write_verilog -mode funcsim`, Genus `write_hdl`, Innovus `saveNetlist`, or Quartus `.vo`. Every cell on the path, generated gates included, is linked to its instance.
- Dropped `.v` files are sorted into RTL or netlist automatically. Large netlists are shown only around the lines that matter.

![Three-pane view: report points, RTL and post-synthesis netlist, with the selected LUT highlighted in both](docs/screenshot-viewer.png)

Linking follows the instance hierarchy and signal names: Vivado `u_uart/baud_cnt_reg[3]`, generate blocks such as `gen_lane[1].u_lane/...`, Quartus `fir:u_fir|tap_q[3]`, flattened Genus names such as `u_mac_acc_q_reg[15]`, and renamed registers (`_rep`, `_fret`, `_bret`, `~DUPLICATE`). A signal that the tool renamed in some other way may still not be found.

No report at hand? Use the **Samples** buttons (● failing, ● passing). Samples are made up and do not come from a real design; the ones marked **+RTL** / **+netlist** also load a matching RTL and netlist.

If you paste a report from a different tool than the selected tab, the page warns you and offers to switch instead of switching on its own. Switching tabs clears the previous result.

## Supported tools

| Tool | Input | Support |
|---|---|---|
| AMD Vivado | `report_timing`, `report_timing_summary` | Full: per-cell and per-net delays, placement, fanout, BRAM/DSP, carry chains, CDC, async reset |
| Intel Quartus | `<revision>.sta.rpt`, plain-text summary | Full at path-table level: Fmax vs. target, missing `.sdc`, minimum pulse width, per-corner slack |
| Cadence Genus | `report_timing` | Full: delay by module, ripple-carry adders, high-fanout cells, slow transitions |
| Cadence Tempus | `report_timing`, `report_constraint -all_violators` | Full: delay by module, buffers inserted by Innovus, design-rule violations |
| OpenSTA / OpenROAD, Synopsys PrimeTime | `report_checks`, `report_timing` | Beta: slack, start, end and clocks |
| Lattice, Gowin, Microchip Libero, Efinix, Design Compiler | | Not yet. Send a sample report to move a tool up the list |

Suggestions come from rules and are a starting point for investigation, not sign-off advice.

## Privacy

All parsing and analysis runs in JavaScript inside your browser. There is no backend: reports, RTL and netlists are never uploaded and their content is not stored. The page only remembers your language, light/dark choice and last tab.

## Project layout

```
site/
  index.html            markup and styles
  js/common.js          shared path model, module grouping, hotspots
  js/parsers/*.js       one parser per tool: vivado, quartus, cadence (Genus + Tempus), sta
  js/rules.js           fix-suggestion rules; each returns a key, the wording lives in i18n.js
  js/rtl.js             RTL index (modules, instances, declarations, assignments) and path-to-RTL mapping
  js/netlist.js         post-synthesis Verilog netlist index and path-to-cell mapping
  js/i18n.js            all user-facing text, in Vietnamese and English
  js/app.js             tool tabs, input handling, rendering
  samples/              made-up reports, one failing and one passing per tool
  samples/rtl/          made-up RTL that matches some of the sample reports
  samples/netlist/      made-up post-synthesis netlists for the same samples
tests/
  run.js                parses every sample, applies the rules, checks the results
  rtl/                  small SystemVerilog and VHDL designs for the RTL-mapping tests
```

No build step and no dependencies.

## Tests

```bash
npm test
```

To try your own reports, put them in `tests/fixtures/` (ignored by Git), add a check to `tests/run.js`, and run the tests again.

## Feedback and tool requests

- Open an [issue](https://github.com/NguyenDinhNhatNguyen/hw-explainers/issues/new/choose) (there are templates for reports that do not parse and for new tools), or email ndnnforwork@gmail.com (the **Request / Support** button on the page).
- For a report that does not parse, include the tool version and a sample report. Do not send reports containing confidential company data.

## License

[MIT](LICENSE)
