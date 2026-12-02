# 0003. A platform for many organizations and teams

Status: Accepted

## Context

A dispatcher built for one team ends up with the names, the repositories and the rules of that team in its code. Another team then has to fork it.

## Decision

Organizations and teams are rows. Everything a team needs is data of that team: sources, watches, workflows, prompts, repositories, gate commands, executor and agent profiles. `devyard.yaml` lists the organizations and their teams, and each team has a folder with its files. Every command seeds them.

## Consequences

- No value of a team lives in the code. The example team is in `example/`.
- Every row has a team or an organization, and every query filters by the team of the path and the role of the user.
- A team that leaves `devyard.yaml` keeps its data in the database.
