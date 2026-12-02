import { Gauge } from 'lucide-react';
import { LOW_SCORE } from '@devyard/server/domain/scores.ts';
import { Badge } from './ui/badge.tsx';
import type { BadgeTone } from './ui/badge.tsx';

const GOOD_SCORE = 0.8;

export function scoreTone(score: number): BadgeTone {
  if (score < LOW_SCORE) return 'danger';
  return score < GOOD_SCORE ? 'warning' : 'success';
}

export function formatScore(score: number): string {
  return score.toFixed(2);
}

export function ScoreBadge({ score, title }: { score: number | null; title?: string }) {
  if (score === null) return null;
  return (
    <Badge tone={scoreTone(score)} title={title ?? 'Score of the run'}>
      <Gauge />
      {formatScore(score)}
    </Badge>
  );
}
