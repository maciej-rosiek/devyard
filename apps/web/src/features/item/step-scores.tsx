import { Gauge, Quote } from 'lucide-react';
import type { ScoreView } from '@devyard/server/api/score-contract.ts';
import { formatScore, ScoreBadge, scoreTone } from '../../components/score-badge.tsx';
import { Badge } from '../../components/ui/badge.tsx';
import { Spinner } from '../../components/ui/spinner.tsx';
import { formatDateTime } from '../../lib/format.ts';

function ScoreDetails({ score }: { score: ScoreView }) {
  if (score.state === 'queued') {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Spinner /> The scorer {score.scorerId} waits for a free slot.
      </div>
    );
  }
  if (score.state === 'running') {
    return (
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Spinner /> The scorer {score.scorerId} reads the run.
      </div>
    );
  }
  if (score.state === 'failed' || score.score === null) {
    return (
      <div className="text-xs text-danger">
        The scorer {score.scorerId} failed: {score.error}
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 text-xs">
        <ScoreBadge score={score.score} title={`Score of the scorer ${score.scorerId}`} />
        <span className="text-muted-foreground">{score.scorerId}</span>
        {score.summary !== '' ? <span>{score.summary}</span> : null}
      </div>
      {score.criteria.length > 0 ? (
        <ul className="grid grid-cols-[auto_auto_1fr] gap-x-3 gap-y-1 text-xs">
          {score.criteria.map((criterion) => (
            <li key={criterion.name} className="contents">
              <span className="text-muted-foreground">{criterion.name}</span>
              <Badge tone={scoreTone(criterion.score)}>{formatScore(criterion.score)}</Badge>
              <span>{criterion.note}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {score.promptIssues.map((issue) => (
        <div key={issue.quote} className="rounded-md border border-border px-3 py-2 text-xs">
          <div className="flex items-start gap-1.5 font-mono text-[11px] text-muted-foreground">
            <Quote className="mt-0.5 size-3 shrink-0" />
            {issue.quote}
          </div>
          <div className="mt-1">{issue.problem}</div>
          {issue.suggestion !== '' ? <div className="mt-1 text-muted-foreground">Suggestion: {issue.suggestion}</div> : null}
        </div>
      ))}
    </div>
  );
}

export function StepScores({ scores, promptFile }: { scores: ScoreView[]; promptFile: string }) {
  if (scores.length === 0) return null;
  const newest = scores.at(-1);
  const earlier = scores.slice(0, -1).toReversed();
  return (
    <div className="flex flex-col gap-3 rounded-md bg-muted px-3 py-2">
      <div className="flex items-center gap-1.5 text-xs font-semibold">
        <Gauge className="size-3.5" />
        Score of the run{promptFile !== '' ? <span className="font-mono font-normal text-muted-foreground">{promptFile}</span> : null}
      </div>
      {newest ? <ScoreDetails score={newest} /> : null}
      {earlier.length > 0 ? (
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">
            {earlier.length === 1 ? 'One earlier score' : `${earlier.length} earlier scores`}
          </summary>
          <div className="mt-2 flex flex-col gap-3">
            {earlier.map((score) => (
              <div key={score.id} className="flex flex-col gap-1.5 border-l-2 border-border pl-3">
                <span className="text-[11px] text-muted-foreground">
                  {formatDateTime(score.startedAt)} · prompt version <span className="font-mono">{score.promptHash.slice(0, 8) || '-'}</span>
                </span>
                <ScoreDetails score={score} />
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}
