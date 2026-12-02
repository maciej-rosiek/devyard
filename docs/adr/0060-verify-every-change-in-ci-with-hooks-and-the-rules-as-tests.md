# 0060. Verify every change in CI, with hooks, and with the rules as tests

Status: Accepted. Extends [0046](0046-the-architecture-rules-are-tests.md)

## Context

Devyard had strong local checks (`pnpm verify`, the acceptance tests, the architecture test) and nothing that ran them: no CI, no hooks. Agents write most changes, and an agent that skips a check, or reports one as passed that it did not run, leaves no trace. Most rules of `AGENTS.md` lived as prose only. kandev and agent-orchestrator both end their CI in one required gate job, enforce their rules as lint rules and tests (shrink-only baselines, a ledger of migrations, size limits of agent files), run format and lint hooks on staged files, and tell their agents to name every check they did not run.

## Decision

- `.github/workflows/ci.yml` runs `npx vp fmt --check` and `pnpm verify` in one job and `pnpm test:e2e` in another, and ends in one gate job, "CI passed", the only required check. Its actions are pinned to a commit.
- The repository is fully formatted. A pre-commit hook in `.githooks/` formats and lints the staged files; `pnpm install` points git at it. Claude Code formats each file it edits through a `PostToolUse` hook.
- Tests turn rules of `AGENTS.md` into checks: `src/repository-rules.test.ts` (exact versions, no emoji, the ADR index, acceptance steps without timers, no focused tests), `src/settings-docs.test.ts` (every setting and environment variable in the docs) and `src/store/migrations/ledger.test.ts` (a ledger of merged migrations). The exception lists of the architecture test are gone: an exception changes an assertion in plain sight.
- `AGENTS.md` has a definition of done: the narrow tests first, then `pnpm verify`, `pnpm test:e2e` for changes of the engine, the runner, the agents, the API, the sources or the triggers, and a named gap for every check that did not run.

## Consequences

- A pull request cannot merge red once "CI passed" is a required check in the settings of the repository; that setting lives on GitHub, not in the code.
- A change to a merged migration fails the tests; a new migration needs its ledger entry.
- The format hook changes the staged files; a file with unstaged changes is checked, not changed.
