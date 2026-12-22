# Changelog

## 0.2.0
- CLI: `--help`, `--version`, `--json`, `--pass`/`--fail`, read a log from stdin with `-`.
- CLI: unknown options and unreadable files exit with code 2 (before, an unreadable file exited 1 with a stack trace, and an unknown option was ignored).
- CLI: a flag before the log file (`runs --re '...' run.log`) no longer swallows the file name.
- Logs: ANSI colour codes and a leading `[hh:mm:ss.mmm]` stamp are ignored by the built-in formats.
- Package: `engines`, `files`, `repository`, `keywords`, a `lint` script (`node --check`).
- CI: tests run on Node 18 and 24.

## 0.1.0
First release.
