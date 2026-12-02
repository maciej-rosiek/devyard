# 0077. One decisions file per item

Status: Accepted. Supersedes the record files of [0007](0007-decision-records-of-an-item.md); amends [0024](0024-item-docs-in-a-shared-folder.md)

## Context

[0007](0007-decision-records-of-an-item.md) has the agent write one file per decision, `decisions/NNN-<slug>.md`. The agents recorded every choice that way, and one ticket got 23 files, most of them details of the spec: a look, a text, a small behavior. A person who opens the item folder finds the few decisions that matter between them, and a reviewer reads the same choice in the spec and in its record.

The alternatives:

- **Keep one file per decision, and only ask for fewer records.** The prompt alone fixes the number, but the folder stays a list of files to open one by one.
- **Keep the decisions in the spec.** One file less, but Devyard would count the sections of a document that the agent rewrites on every run, and the records would not stand apart from the plan.

## Decision

- **One file per item.** The agent keeps the records of an item as the sections of `<itemDocsDir>/<item folder>/decisions.md`: a section `## NNN: <title>` with the lines `- Status:`, `- Confidence:` and `- Source:`, then `### Question` and `### Answer`. Devyard counts one record per `## NNN:` section, by its `- Status:` line, for the `noOpenDecisions` guard and the counts of the item. A model does not always keep the colon, so a `.`, `-`, `–`, `)` or a space after the number starts a section as well.
- **The old files still count.** Devyard reads the record files of `decisions/NNN-*.md` as before and adds them to the sections, so an item that started with them keeps its counts.
- **`itemRecordLine` works per section.** In a shared folder, `decisions.md` holds the records of every item of the group; a section counts for an item only when its record line names the item. The file shows for every item of the group, as the other files of the folder do. An old record file still shows only for its item.
- **Fewer records.** The example prompts record a decision only when a person must answer it or it constrains later work: a contract or an API that another service uses, a migration or a deletion of data, security or access rights, a new dependency or service, the scope of the item, or a visible change that the item does not describe. The agent makes every other choice and the spec states it as a plain sentence.

## Consequences

- An item has a few records in one file, and the item page lists it as one more doc of the item.
- A record of the example prompts is `Open` until a person answers it; `Assumed` stays for the records of earlier runs.
- The choices that the agent makes alone are in the spec only. A person who disagrees with one says so in a message or in the review, not by changing a record.
