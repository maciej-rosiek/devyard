import type { StepView } from '../../../../src/api/contract.ts';
import { failureText } from '../../lib/failure-text.ts';

export function StepSummary({ step }: { step: StepView }) {
  return (
    <>
      {step.failure ? (
        <div className="rounded-md bg-danger-soft px-3 py-2 text-xs text-danger">
          {failureText(step.failure)}
          {step.outcome === 'failed' ? '' : `. Outcome: ${step.outcome}`}
        </div>
      ) : null}
      {step.summary.length > 0 ? (
        <ul className="list-disc space-y-1 pl-4">
          {step.summary.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      {step.reviewPoints.length > 0 ? (
        <div className="rounded-md bg-warning-soft px-3 py-2">
          <div className="mb-1 text-xs font-semibold text-warning">Review points</div>
          <ol className="list-decimal space-y-1 pl-4">
            {step.reviewPoints.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ol>
        </div>
      ) : null}
    </>
  );
}
