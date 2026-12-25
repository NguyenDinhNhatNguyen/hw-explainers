# HW Explainers

Author: Nguyen Dinh Nhat Nguyen

Four small browser tools for hardware work, and a VS Code extension that runs them next to your files. Everything runs locally: reports, logs and code never leave your machine.

The tools live in separate repositories, one per tool. This repository keeps the index, the [home page](https://nguyendinhnhatnguyen.github.io/hw-explainers/) and the VS Code extension built from those four repositories.

| Repository | What it does | Try it |
|---|---|---|
| [timing-path-explainer](https://github.com/NguyenDinhNhatNguyen/timing-path-explainer) | Explains Vivado, Quartus, Genus/Tempus and OpenSTA timing paths | [page](https://nguyendinhnhatnguyen.github.io/timing-path-explainer/) |
| [uvm-log-explainer](https://github.com/NguyenDinhNhatNguyen/uvm-log-explainer) | Groups and explains failures in UVM simulation logs | [page](https://nguyendinhnhatnguyen.github.io/uvm-log-explainer/) |
| [fw-register-check](https://github.com/NguyenDinhNhatNguyen/fw-register-check) | Checks FPGA test firmware against register headers and compares board runs; also a CLI | [page](https://nguyendinhnhatnguyen.github.io/fw-register-check/) |
| [pd-signoff-check](https://github.com/NguyenDinhNhatNguyen/pd-signoff-check) | Sign-off checklist and run comparison for Innovus, Tempus, Voltus, Pegasus and Conformal reports; also a CLI | [page](https://nguyendinhnhatnguyen.github.io/pd-signoff-check/) |

## VS Code extension

All four tools inside VS Code, with Open in editor and a Problems check. Source in [vscode](vscode). Download `hw-explainers-<version>.vsix` from [Releases](https://github.com/NguyenDinhNhatNguyen/hw-explainers/releases/latest), then:

```
code --install-extension hw-explainers-<version>.vsix
```

## Develop

Clone the four tool repositories next to this one; `vscode/scripts/sync.js` copies their `site/` folders into the extension before testing and packaging:

```
timing-path-explainer/  uvm-log-explainer/  fw-register-check/  pd-signoff-check/  hw-explainers/
```

CI (`.github/workflows/ci.yml`) does the same checkout, runs the extension tests (unit and inside a real VS Code), builds the `.vsix`, publishes the home page, and releases the `.vsix` on a `v*` tag. A weekly run picks up changes made in the tool repositories.

MIT licence. All sample files are made up or come from the author's public repositories.
