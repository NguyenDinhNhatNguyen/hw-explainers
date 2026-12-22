# HW Explainers for VS Code

Four browser tools for hardware work, inside VS Code. Right-click a file and the tool opens beside it with that file loaded. Nothing is sent anywhere: the pages run in a webview with no network access.

| Tool | Command | Right-click on |
|---|---|---|
| [Timing Path Explainer](https://nguyendinhnhatnguyen.github.io/timing-path-explainer/) | Timing Path Explainer: Explain timing report | `.rpt`, `.txt`, `.log`, `.timing` (select `.v`/`.sv`/`.vhd` too to map paths to RTL) |
| [UVM Log Explainer](https://nguyendinhnhatnguyen.github.io/uvm-log-explainer/) | UVM Log Explainer: Explain UVM log | `.log` (the workspace's `.sv`/`.svh` files are sent along, up to 300 files or 5 MB) |
| [FW Register Check](https://nguyendinhnhatnguyen.github.io/fw-register-check/) | FW Register Check: Check access / Compare headers / Compare board logs | `.c`, `.h`, folders, `.log` |
| [PD Signoff Check](https://nguyendinhnhatnguyen.github.io/pd-signoff-check/) | PD Signoff Check: Sign-off checklist / Compare two runs | report folders, `.rpt`, `.sum`, `.summary`, `.cls`, `.gz` (select two folders to compare without a dialog) |

In the viewer, click a line number, or press **Open in editor**, to jump to that line in the source file.

## Problems tab

FW Register Check can check the workspace's C files against the register headers and list what it finds in the Problems tab: must-fix findings as warnings, the rest as information. It never marks errors, since its rules are heuristics, not the compiler.

It is off by default. Run **FW Register Check: Refresh problems** to check once, or set `"fwRegisterCheck.problems": true` in a project's `.vscode/settings.json` to check on open and on every save of a `.c` or `.h` file.

| Setting | Default | |
|---|---|---|
| `fwRegisterCheck.problems` | `false` | Turn the Problems check on or off |
| `fwRegisterCheck.headers` | `**/*_regs.h` | Register headers |
| `fwRegisterCheck.sources` | `**/*.c` | C test files |

Access rules need the access type in a comment next to each `#define`, for example `/* RO */` or `/* W1C */`.

## Install

Download the `.vsix` from Releases, then in VS Code: Extensions view, `...` menu, **Install from VSIX...**. Or:

```
code --install-extension hw-explainers-0.2.1.vsix
```

## Limits

- The checks read text, they are not a compiler. See each tool's own README for what it can and cannot follow.
- Compare headers asks for the old and new header folders; Compare board logs treats the older log file as run A.
- The pages use the system font in VS Code; the web versions use Schibsted Grotesk.

## Develop

```
npm install
npm run sync       # copy site/ from the four app repos, cloned next to hw-explainers, into media/ (also runs before tests and packaging)
npm test           # helper tests
npm run test:e2e   # runs a real VS Code on the sample files
npm run package    # builds the .vsix
```

MIT licence. The sample files are made up or come from the author's public UVM repositories.

## Release

The repository CI (`.github/workflows/ci.yml`) checks out the four app repos, tests this extension (unit tests and a real VS Code), then builds the `.vsix` (download it from the run's artifacts).

To publish: set `version` in `vscode/package.json`, commit, then push a matching tag:

```
git tag v0.2.1 && git push origin v0.2.1
```

The tag run attaches `hw-explainers-<version>.vsix` to a new release.
