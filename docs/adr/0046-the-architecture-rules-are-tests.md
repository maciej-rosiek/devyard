# 0046. The architecture rules are tests

Status: Accepted

## Context

The rules of the code lived in AGENTS.md and the ADRs: the dependency direction, small modules that export through their index, one adapter per kind with a registry, no file over about 400 lines. A review of the code found them mostly kept, and found the places where they had slipped: a cycle between the composition root and the CLI, a git helper that three modules imported from inside the executors, two loose files at the root of `src/`, the migrations and the API contract over the line limit, the triggers dispatched by `if` on their kind, and a composition root that grew with every feature. Nothing kept them from slipping again but memory.

## Decision

- `src/architecture.test.ts` runs with `pnpm test` and checks the rules from the import graph: the domain and the ports stay pure, the adapters stay away from the core, no module cycle, other modules only through their `index.ts`, no file over 400 lines, and the web app imports only the domain, the contracts and the pure modules it shares with the server. Known exceptions are named in the test; the list is empty today.
- The findings of the review are fixed without a change of behavior: the git command helper and the cron parser move to `shared`; the personal preferences, the worktree inspector and the design mock boards get their own modules; the composition root becomes `src/app/`; the migrations and the API contract split into files; the triggers get a registry of their kinds.
- The phase kinds of a workflow (`agent`, `command`, `person`, `done`) stay a closed set inside the workflow module. Each has its own meaning to the engine, the loader and the runner, and a new kind changes how the engine moves an item, which [0005](0005-workflows-are-files-and-the-engine-moves-the-item.md) keeps in the engine. A team extends a workflow with phases, prompts, side steps and sandbox profiles, not with kinds.
- The `CodeHost` port was checked against GitLab: its methods map to merge requests, pipelines, approvals and the merge status, so a GitLab adapter is one file and one registry line.

## Consequences

- A pull request that breaks a rule fails `pnpm verify` and names the import or the file.
- A change that needs an exception names it in the test, so a reviewer sees it.
