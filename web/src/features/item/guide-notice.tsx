import { TriangleAlert } from 'lucide-react';
import type { ReviewGuideView } from '../../../../src/api/contract.ts';
import { useTeamMutation } from '../../api/queries.ts';
import { Button } from '../../components/ui/button.tsx';
import { ErrorText } from '../../components/ui/field.tsx';
import { cn } from '../../lib/cn.ts';

export function useGuideWriter(itemKey: string, scope: string) {
  const request = useTeamMutation('requestGuide');
  return { write: () => request.mutate({ params: { key: itemKey }, body: { scope } }), writing: request.isPending, error: request.error };
}

export function isOutdated(guide: ReviewGuideView | undefined): boolean {
  return guide !== undefined && guide.state !== 'running' && guide.outdated.length > 0;
}

export function OutdatedMark() {
  return <span aria-label="out of date" className="ml-1 inline-block size-1.5 rounded-full bg-warning align-middle" />;
}

interface OutdatedGuideProps {
  itemKey: string;
  scope: string;
  guide: ReviewGuideView;
  className?: string;
}

export function OutdatedGuide({ itemKey, scope, guide, className }: OutdatedGuideProps) {
  const writer = useGuideWriter(itemKey, scope);
  if (!isOutdated(guide)) return null;
  return (
    <div className={cn('flex flex-col gap-1.5 rounded-md border border-warning/40 bg-warning-soft px-2.5 py-2 text-[12px]', className)}>
      <span className="flex items-center gap-1.5 font-medium text-warning">
        <TriangleAlert className="size-3.5" />
        The review guide is out of date
      </span>
      <ul className="flex flex-col gap-0.5 text-foreground">
        {guide.outdated.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      {guide.canGenerate ? (
        <Button size="sm" variant="primary" className="self-start" disabled={writer.writing} onClick={writer.write}>
          Update the guide
        </Button>
      ) : null}
      <ErrorText error={writer.error} />
    </div>
  );
}
