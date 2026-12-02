import { Spinner } from './ui/spinner.tsx';

export function ScoringNote() {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground" title="A scorer is grading this run">
      <Spinner />
      Scoring
    </span>
  );
}
