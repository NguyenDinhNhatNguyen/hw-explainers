# FW Register Check

Check firmware test apps for FPGA IP bring-up against their register headers, and compare board runs. Runs in the browser or on the command line. Files never leave your machine.

**Try it:** https://nguyendinhnhatnguyen.github.io/hw-explainers/fw-register-check/

![FW Register Check finding a write to a read-only field and a read-modify-write that clears W1C flags in a sample app](docs/screenshot-check.png)

## What it checks

- **Header change**: load the old and new headers, `soc_map.h` included, and the app code. It lists every macro that was removed, changed value, changed access type or reset value, and each C line that uses it. Removed macros and access changes are marked must fix, the rest review.
- **Access check**: load the headers and the app code. It finds
  - writes to `RO` or `RC` fields,
  - `|=` and other read-modify-write on registers with `W1C` or `W0C` flags, which clear flags you did not mean to clear,
  - reads of `WO` registers,
  - reads of `RC` registers, which consume data,
  - macros with a header prefix that no loaded header defines, usually a rename.
- **Board logs**: read one log to list the failing steps, or two logs (before and after an RTL, bitstream or app change) to see which steps broke, got fixed, still fail, changed, appeared or disappeared.

![Three-pane view: every C line that uses a removed macro, the line itself, and the macro in the old header](docs/screenshot-viewer.png)

## Use it in the browser

Use the online page or open `site/index.html`. Press **Load sample SoC** for a made-up SoC with planted mistakes, or load, drop or paste your own files.

## Use it on the command line

Needs Node.js only, no packages, no network.

```sh
node cli.js diff  --old regs_v1 --new regs_v2 --app app
node cli.js check --hdr app/regs --app app
node cli.js runs  run_v1.log run_v2.log
node cli.js runs  run.log --re 'case=(?<step>\d+) verdict=(?<result>\w+)'
```

More options:

```sh
node cli.js --help | --version
node cli.js check --hdr app/regs --app app --json        # machine-readable output, same exit code
node cli.js runs  run.log --re 'case=(?<n>...)' --pass ok --fail bad   # words that mean pass and fail
minicom ... | node cli.js runs -                         # "-" reads the log from stdin
```

Logs from a serial capture may carry ANSI colour codes and a leading `[00:00:01.234]` stamp. Both are ignored by the built-in formats (a stamp is not removed when you give your own `--re`). Unknown options are an error, exit code 2.

Folders are read recursively: `.h` for headers, `.c` and `.h` for app code. Exit code 0 means nothing to fix, 1 means something to fix, a step broke or a step failed, 2 means a usage or file error, so it fits in a `make` target.

## What it reads

| Input | Form |
|---|---|
| Headers | `#define NAME value`, values built from other macros, lines continued with `\`. Access type and reset come from the comment on the same line: `/* RO */`, `// W1C`, `/* RW, reset 0x0 */` |
| App code | `REG32(BASE + X_OFFSET) = v`, `\|=`, `write32(addr, v)`, `read32(addr)`, `FW_REG_READ(BASE, X)`. A register is a macro ending in `_OFFSET`, `_OFS`, `_ADDR` or `_REG`. A field is a macro ending in `_MSK`, `_MASK` or `_BIT` that starts with the register name |
| Board logs | `[T02] step 3 FAIL reason`, `T04.5 PASS`, `[FW] TEST id PASS`, or your own regex with `step` and `result` groups |

## Limits

- It reads code as text, it is not a C compiler. Nested macros, wrappers with other names, or addresses computed at run time can be missed. Without access comments in the headers, only unknown macros are checked.
- It does not run anything. The board result is still the final word.

## Layout

```
site/js/core.js      header, C and log readers, the checks
site/js/app.js       page and viewer
site/js/i18n.js      all text, in Vietnamese and English
site/js/samples.js   the made-up sample SoC
cli.js               command line
```

No build step and no dependencies. `npm test` checks the readers, the rules and the command line against the spec.

## License

[MIT](LICENSE)
