# pi-claude-code, vendored

The Claude Code provider of the pi maintainers: a pi-ai provider that sends each model request through `claude -p` with stream JSON, so a Claude Pro or Max plan reaches the agent that Devyard hosts. Claude Code only answers; the agent loop and the tools stay in Devyard.

- Upstream: https://github.com/earendil-works/pi-claude-code
- Commit: `d5b5e04c314d3452d357174d16d10dda34daa2d2` (2026-11-05, "fix: rebuild user messages from Pi history to drop native reminders (#27)")
- License: MIT, see [LICENSE](LICENSE). The design of upstream: [ARCHITECTURE.md](ARCHITECTURE.md).

It is not on npm, so Devyard keeps a copy as the pnpm workspace package `@earendil-works/pi-claude-code` and depends on it with `workspace:*`. Its peer `@earendil-works/pi-ai` resolves to the one copy of Devyard.

## What differs from upstream

The files of `src/` are those of the commit, unchanged. Only `package.json` differs:

- `exports` names `./provider` (`src/provider.ts`), the one module Devyard loads.
- The peer `@earendil-works/pi-coding-agent`, the `devDependencies`, the `scripts`, the `pi` extension entry and `publishConfig` are gone, and the package is `private`. Devyard does not load the extension entry `src/index.ts`, and does not run the upstream tests (`tests/` is not copied).

The provider uses TypeScript parameter properties, which Node does not run in its default strip-only mode. Devyard starts its agent worker with `--experimental-transform-types`, so the files stay as upstream wrote them. Devyard's type check, lint and formatting leave this folder out.

## Update

1. Copy `src/`, `LICENSE` and `ARCHITECTURE.md` of the new commit over this folder.
2. Keep the `package.json` changes above, and write the new commit in this file.
3. Run `pnpm install`, `pnpm verify` and one real run on a Claude plan.
