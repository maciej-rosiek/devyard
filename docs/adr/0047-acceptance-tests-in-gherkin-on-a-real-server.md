# 0047. Acceptance tests in Gherkin, on a real server with fake agents

Status: Accepted

## Context

No test ran Devyard the way a team runs it. The runner test called `tick()` and `act()` directly, with a stub executor and no HTTP; the API test wired the services by hand and ran no agent. Loading a config folder, the `git-worktree` executor with real branches, the inbox, the triggers, the Server-Sent Events and a restart in the middle of a step had no test together.

## Decision

- A few acceptance tests, one happy path per flow, written in Gherkin in `e2e/features/`. They read like the docs and use the terms of Devyard only.
- Three layers: the feature files; a small shared vocabulary of steps in `e2e/steps/`; and a typed driver in `e2e/driver/` that starts `serve` and talks HTTP and Server-Sent Events only. The steps are thin; the driver does not depend on the runner.
- QuickPickle runs the features as tests of the test runner of Vite+. A spike showed that its Vite plugin works under Vite+, and it lets every feature share one set of steps, which `@amiceli/vitest-cucumber` does not.
- The mocks sit at the transport: a fake agent script that reads the table of the scenario and plays the Linear plugin, local bare repositories behind a git `insteadOf` so the team keeps its GitHub URLs, and a fake `gh` first on `PATH`. The server, the store, the executor, the runner and the triggers are real.
- `pnpm test:e2e` runs them; they are not part of `pnpm verify` yet. Scenarios tagged `@ui` drive the web app in Chromium with Playwright and run with `pnpm test:e2e:ui`.
- Two settings make the timers fast enough for a test and are useful for a demo: `DEVYARD_TRIGGER_SECONDS`, and a `pollMinutes` of a trigger that may be a fraction.

## Consequences

- The first run found a bug the unit tests did not: the source write-back wrote the status of the phase the item was in when the write-back ran, not of the phase the move went to, so an item that passed quickly through a phase never sent its status. The write-back now uses the target of the move, and it runs every 5 seconds instead of 30.
- The flows take seconds, not minutes; they can join `pnpm verify` when the team wants.
- Later, the same steps could let a team test its own workflow files with fake outcomes.
