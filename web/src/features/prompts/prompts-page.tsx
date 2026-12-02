import { useNavigate, useSearch } from '@tanstack/react-router';
import { FileText, Sparkles, Wand2 } from 'lucide-react';
import type { PromptView, PromptsResponse } from '../../../../src/api/prompt-contract.ts';
import { usePrompts, useTeamMutation } from '../../api/queries.ts';
import { PageHeader } from '../../components/layout/page-header.tsx';
import { formatScore, scoreTone } from '../../components/score-badge.tsx';
import { Badge } from '../../components/ui/badge.tsx';
import { Button } from '../../components/ui/button.tsx';
import { EmptyState, ErrorText } from '../../components/ui/field.tsx';
import { Spinner } from '../../components/ui/spinner.tsx';
import { cn } from '../../lib/cn.ts';
import { formatAge } from '../../lib/format.ts';
import { useNow } from '../../lib/use-now.ts';
import { ProposalPanel } from './proposal-panel.tsx';

function currentVersion(prompt: PromptView) {
  return prompt.versions.find((version) => version.current);
}

function PromptListRow({ prompt, selected, onSelect }: { prompt: PromptView; selected: boolean; onSelect: () => void }) {
  const version = currentVersion(prompt);
  const open = prompt.proposals.filter((proposal) => proposal.state === 'open').length;
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        'flex w-full cursor-pointer items-center gap-2 border-b border-border px-4 py-2.5 text-left hover:bg-hover/50',
        selected && 'bg-hover',
      )}
    >
      <FileText className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate font-mono text-[12px]">{prompt.promptFile}</span>
      {open > 0 ? (
        <Badge tone="violet">
          {open} proposal{open === 1 ? '' : 's'}
        </Badge>
      ) : null}
      {prompt.needsTuning && open === 0 ? <Badge tone="warning">needs tuning</Badge> : null}
      {version ? (
        <Badge tone={scoreTone(version.average)}>{formatScore(version.average)}</Badge>
      ) : (
        <span className="text-xs text-faint-foreground">-</span>
      )}
    </button>
  );
}

function Versions({ prompt, now }: { prompt: PromptView; now: number }) {
  return (
    <table className="w-full table-fixed text-[13px]">
      <thead>
        <tr className="text-left text-[11px] text-faint-foreground">
          <th className="px-4 py-2 font-medium">Version</th>
          <th className="w-16 px-2 py-2 text-right font-medium">Runs</th>
          <th className="w-20 px-2 py-2 text-right font-medium">Average</th>
          <th className="w-16 px-2 py-2 text-right font-medium">Low</th>
          <th className="w-28 px-4 py-2 text-right font-medium">Last run</th>
        </tr>
      </thead>
      <tbody>
        {prompt.versions.map((version) => (
          <tr key={version.hash} className="border-t border-border">
            <td className="px-4 py-2 font-mono text-[12px]">
              {version.hash.slice(0, 7)}
              {version.current ? (
                <Badge tone="outline" className="ml-2">
                  current
                </Badge>
              ) : null}
            </td>
            <td className="px-2 py-2 text-right tabular-nums">{version.runs}</td>
            <td className="px-2 py-2 text-right">
              <Badge tone={scoreTone(version.average)}>{formatScore(version.average)}</Badge>
            </td>
            <td className="px-2 py-2 text-right tabular-nums">{version.low}</td>
            <td className="px-4 py-2 text-right text-xs text-muted-foreground">{formatAge(version.lastAt, now)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function PromptDetail({ prompt, tuning, now }: { prompt: PromptView; tuning: PromptsResponse['tuning']; now: number }) {
  const tune = useTeamMutation('tunePrompt');
  const proposals = prompt.proposals.toSorted(
    (first, second) => Number(second.state === 'open') - Number(first.state === 'open') || second.createdAt.localeCompare(first.createdAt),
  );
  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-xl border border-border bg-surface">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <h2 className="font-mono text-[13px] font-semibold">{prompt.promptFile}</h2>
          {!prompt.exists ? <Badge tone="danger">missing</Badge> : null}
          <div className="flex-1" />
          {prompt.tuning || tune.isPending ? (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Spinner /> The tuner reads the scored runs
            </span>
          ) : null}
          <Button
            size="sm"
            disabled={!prompt.exists || prompt.tuning || tune.isPending}
            onClick={() => tune.mutate({ params: {}, body: { promptFile: prompt.promptFile } })}
          >
            <Wand2 />
            Tune now
          </Button>
        </div>
        <Versions prompt={prompt} now={now} />
        <ErrorText error={tune.error} />
      </section>
      {proposals.length === 0 ? (
        <EmptyState icon={<Sparkles />} title="No proposal yet">
          {tuning.enabled
            ? `Devyard proposes a change when the current version has ${tuning.minRuns} scored runs and scores under ${tuning.threshold}.`
            : 'Prompt tuning is off for this team. Tune now still works.'}
        </EmptyState>
      ) : (
        proposals.map((proposal) => <ProposalPanel key={proposal.id} proposal={proposal} apply={tuning.apply} now={now} />)
      )}
    </div>
  );
}

export function PromptsPage() {
  const prompts = usePrompts();
  const search = useSearch({ from: '/$org/$team/prompts' });
  const navigate = useNavigate({ from: '/$org/$team/prompts' });
  const now = useNow();
  const data = prompts.data;
  const selected = data?.prompts.find((prompt) => prompt.promptFile === search.prompt) ?? data?.prompts[0];
  return (
    <>
      <PageHeader title="Prompts">
        {data ? (
          <span className="text-xs text-muted-foreground">
            {data.tuning.enabled
              ? `Tuning ${data.tuning.cron}, as ${data.tuning.apply === 'pull-request' ? 'draft pull requests' : 'file changes'}`
              : 'Tuning off'}
          </span>
        ) : null}
      </PageHeader>
      <ErrorText error={prompts.error} />
      {data && data.prompts.length === 0 ? (
        <EmptyState icon={<FileText />} title="No scored prompt yet">
          {data.tuning.scoring
            ? 'The prompts show here once their runs are scored.'
            : 'Turn on scoring in team.yaml first: the proposals come from the scores.'}
        </EmptyState>
      ) : null}
      {data && selected ? (
        <div className="flex min-h-0 flex-1">
          <div className="w-72 shrink-0 overflow-y-auto border-r border-border">
            {data.prompts.map((prompt) => (
              <PromptListRow
                key={prompt.promptFile}
                prompt={prompt}
                selected={prompt.promptFile === selected.promptFile}
                onSelect={() => void navigate({ search: { prompt: prompt.promptFile }, replace: true })}
              />
            ))}
          </div>
          <div className="min-w-0 flex-1 overflow-y-auto px-6 py-5">
            <div className="mx-auto max-w-5xl">
              <PromptDetail prompt={selected} tuning={data.tuning} now={now} />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
