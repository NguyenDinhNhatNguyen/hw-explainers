# UVM Log Explainer

Read UVM simulation logs in your browser. Identical failures are grouped, placed on a time line and linked to the testbench line that reported them. Logs never leave your machine.

**Try it:** https://nguyendinhnhatnguyen.github.io/hw-explainers/uvm-log-explainer/

![UVM Log Explainer analyzing a failing UART receiver log and reporting that the bit order is reversed](docs/screenshot-light.png)

## Use it

Use the online page, open `site/index.html`, or run `npm start` and go to http://localhost:8000. Pick a sample, or paste, drop or import a log.

- **Verdict**: pass, fail, or a log that stops before the UVM Report Summary.
- **Figures**: UVM errors, fatals, warnings, assertion failures, first failure, simulated time.
- **Failure groups**: count, first and last time, expected against actual bits, and a likely cause such as reversed bits, a one-bit shift or a stuck bit.
- **Viewer**: load your `.sv` files to see every occurrence next to the source line and the log around it. Files are matched by the name in the log.
- **Copy summary**: plain text for a bug report.

![Three-pane view: every occurrence, the testbench line that reported it, and the log around it](docs/screenshot-viewer.png)

## What it reads

| Simulator | Support |
|---|---|
| Questa | UVM messages and `** Error` lines. Checked on 90 logs from Questa 10.2c |
| Xcelium | UVM messages and `ASRTST` assertion failures. Checked on 11 public logs, versions 18.09 to 25.03 |
| VCS | UVM messages and `Offending` assertion failures. Checked on 7 public UVM logs, versions 2011.12 to 2019.06, and 5 assertion logs |

Expected and actual values are read from messages written as `EXPECTED ... ACTUAL ...` or `ref=... act=...`. Other messages are still grouped. Suggestions are rule-based starting points.

## Layout

```
site/js/parse.js      log text to failure groups
site/js/patterns.js   guess(): how the actual bits were corrupted
site/js/rules.js      likely causes for a group
site/js/i18n.js       all text, in Vietnamese and English
site/js/app.js        page and viewer
site/js/samples.js    real logs and testbench files used as samples
```

No build step and no dependencies. `npm test` checks the parser, the rules, the bit patterns and the text.

## License

[MIT](LICENSE)
