# 0032. Triggers start and steer items without a ticket

Status: Accepted. The handled events of `pull-request` are superseded by [0039](0039-pull-request-cursors-from-the-moment-the-item-got-the-pull-request.md)

## Context

Work reached Devyard only through a source poll and the inbox: every item had to be an issue in a tracker first. Much work never gets a ticket: a dependency update each week, a crash that an error tracker reports, a pull request whose checks fail or whose reviewer asks for changes after the item reached code review. A person had to notice each of these and start or move the item by hand.

## Decision

- A team folder can hold `triggers.yaml`. A trigger has an `id`, a `name`, a `kind`, a `workflow` and `enabled`, plus the keys of its kind. Devyard seeds it like `sources.yaml` and keeps the state of each trigger in the database.
- `schedule` creates an item from a 5-field cron expression in a time zone. It fires at most once per check, for the newest due minute, so a restart or a long sleep never fires the missed times one by one. Its first check only records the time.
- `webhook` creates an item from `POST /api/hooks/<organization>/<team>/<trigger>`. The header `X-Devyard-Secret` must equal the environment variable that `secretEnv` names; without that variable the hook answers 404. `match` rules on the JSON body filter deliveries, and a `dedupe` value skips a delivery while the item of an earlier delivery with the same value is not archived.
- `pull-request` watches the pull requests of active items: the taken-over ones and the open ones of the item branch. On a failed check, requested changes, a comment, a merge or a close it posts a Devyard message on the item, and when the item waits in one of the `from` phases it moves the item to `to`, resetting the named counters. It remembers each handled event per item; on the first look at a pull request it takes the existing comments as handled.
- An item that a trigger creates has no source issue. Its creator is `trigger:<id>`, and the board and the item page show the trigger.

## Consequences

- Triggers run only in `serve` without `--view-only`, once a minute. A webhook needs a public address: a laptop needs a tunnel.
- A move by a `pull-request` trigger skips the person: it uses the phase and counters of the config, not a person action, and only from a person phase while no step runs.
- The code host gets two methods: the open pull requests of a branch and the activity of a pull request.
