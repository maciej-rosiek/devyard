# 0057. One Devyard runs the items of a store, under a lease

Status: Accepted. Amends [0040](0040-a-restart-stops-the-agents-that-a-crash-left-running.md)

## Context

`serve` runs the workflow runner, the watches, the triggers, the write-back, the notifications, the scoring, the prompt tuning and the worktree cleanup in its process. Within one process the runner never starts an item twice. Two processes on one store did: two `serve` started by mistake on the same SQLite file, two servers on one Postgres, or a `tick` next to a `serve`. Both ran the same items, started the same agents and wrote back twice. The docs only asked people not to do it.

## Decision

- The store keeps a lease per name in the table `leases`: the holder (a random id per process), its host and pid, and the time it runs out. The runner lease is named `runner`.
- `acquire(name, holder, ttl, now)` takes the lease when it is free, ran out, or is already held by the same holder, and then extends it. It is one statement in a transaction, the same on SQLite and Postgres, and the row it leaves says who holds the lease:

  ```sql
  insert into leases (name, holder, host, pid, expires_at) values (?, ?, ?, ?, now + ttl)
  on conflict (name) do update set holder = excluded.holder, host = excluded.host, pid = excluded.pid, expires_at = excluded.expires_at
  where leases.holder = excluded.holder or leases.expires_at <= now;
  select * from leases where name = ?;
  ```

- `serve` acquires the runner lease before it starts the loops that act, the ones that `--view-only` turns off, and renews it every 10 seconds with a time to live of 30 seconds.
  - Held by another live Devyard: `serve` starts like `--view-only`, logs `devyard: another Devyard (<host>, pid <pid>) runs the items of this store; this one serves the board only until it stops`, and keeps trying. Once it gets the lease, it starts the loops.
  - A renewal finds another holder: the loops stop at once and the line says so. A renewal that fails, for example while the database is down, stops the loops one renewal before the lease would run out.
  - On shutdown `serve` stops the loops and then releases the lease, so the next one takes it at once.
- A lease held by a process on the same host whose pid is gone is taken over at once (`takeOver`: an update that only matches that holder), so a restart after a crash or a second Ctrl-C does not wait for the lease to run out. A holder on another host waits for its lease to run out.
- `tick` acquires the runner lease too. While another Devyard holds it, `tick` does nothing; when it loses it in the middle of a pass, it stops its agents and exits.

## Consequences

- At most one process runs the items of a store at a time, without an extra service. The others serve the board and record the actions of people in the store; the holder finds them on its next poll. Like `--view-only`, a waiting server does not see the live agents of the holder, so it cannot stop or steer them.
- A crashed holder on another host blocks the loops for up to 30 seconds.
- The time comes from the clock of each process. Servers on different hosts need clocks that agree to well under the margin of 10 seconds.
- The lease is not a fence on each write: a holder that froze for longer than 30 seconds keeps acting until its next renewal, at most 10 seconds after it wakes. Since the runner settles the steps that another process left running only when it starts ([0040](0040-a-restart-stops-the-agents-that-a-crash-left-running.md)), and it starts only under the lease, servers that share a store no longer fail each other's running steps on start.
- A host name shared by two machines or containers with separate pid spaces would let one take the lease of a live other one. Give each a distinct host name.
