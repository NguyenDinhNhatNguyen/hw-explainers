# HW Explainers

Four small browser tools for hardware work, and a VS Code extension that runs them next to your files. Everything runs locally: reports, logs and code never leave your machine.

**Home page:** https://nguyendinhnhatnguyen.github.io/hw-explainers/

| Tool | What it does | Folder |
|---|---|---|
| [Timing Path Explainer](https://nguyendinhnhatnguyen.github.io/hw-explainers/timing-path-explainer/) | Explains Vivado, Quartus, Genus/Tempus and OpenSTA timing paths | [apps/timing-path-explainer](apps/timing-path-explainer) |
| [UVM Log Explainer](https://nguyendinhnhatnguyen.github.io/hw-explainers/uvm-log-explainer/) | Groups and explains failures in UVM simulation logs | [apps/uvm-log-explainer](apps/uvm-log-explainer) |
| [FW Register Check](https://nguyendinhnhatnguyen.github.io/hw-explainers/fw-register-check/) | Checks FPGA test firmware against register headers, compares board runs; also a CLI | [apps/fw-register-check](apps/fw-register-check) |
| [PD Signoff Check](https://nguyendinhnhatnguyen.github.io/hw-explainers/pd-signoff-check/) | Sign-off checklist and run comparison for Innovus, Tempus, Voltus, Pegasus and Conformal reports | [apps/pd-signoff-check](apps/pd-signoff-check) |
| VS Code extension | All four tools inside VS Code, with Open in editor and a Problems check | [vscode](vscode) |

## Install the VS Code extension

Download `hw-explainers-<version>.vsix` from [Releases](https://github.com/NguyenDinhNhatNguyen/hw-explainers/releases/latest), then:

```
code --install-extension hw-explainers-<version>.vsix
```

## FW Register Check from the command line

Needs Node.js 18 or newer, no packages:

```
git clone https://github.com/NguyenDinhNhatNguyen/hw-explainers
node hw-explainers/apps/fw-register-check/cli.js check --hdr <header folder> --app <app folder>
```

## Develop

Each app is a static page in `apps/<app>/site` with its own tests (`npm test` in its folder). The extension copies those pages into `vscode/media` before testing and packaging. One workflow, `.github/workflows/ci.yml`, tests everything, publishes the four pages to GitHub Pages, and releases the `.vsix` on a `v*` tag.

These four tools used to live in their own repositories; those are archived and point here.

MIT licence. All sample files are made up or come from the author's public repositories.
