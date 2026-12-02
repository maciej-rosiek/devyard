import { GitPullRequest } from 'lucide-react';
import type { ItemDetail } from '../../../../src/api/contract.ts';

export function TakenOverPullRequests({ pullRequests }: { pullRequests: ItemDetail['takenOver'] }) {
  if (pullRequests.length === 0) {
    return null;
  }
  return (
    <div className="mt-2">
      <div className="mb-1 text-xs text-muted-foreground">Took over {pullRequests.length} pull requests</div>
      <ul className="flex flex-col gap-0.5">
        {pullRequests.map((pullRequest) => (
          <li key={pullRequest.url} className={pullRequest.stackedOn === null ? 'truncate' : 'truncate pl-4'}>
            <a
              href={pullRequest.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-accent hover:underline"
              title={`${pullRequest.title} (${pullRequest.branch})`}
            >
              <GitPullRequest className="size-3 shrink-0" />
              {pullRequest.repository} #{pullRequest.number}
            </a>
            {pullRequest.stackedOn === null ? null : <span className="text-xs text-muted-foreground"> on #{pullRequest.stackedOn}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
