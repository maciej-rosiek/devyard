import type { PullRequestStatusView } from '@devyard/server/api/contract.ts';
import { PullRequestStateIcon, PullRequestStatusLine } from '../../components/pull-requests.tsx';
import { fullPullRequestLabel, pullRequestSummary } from '../../lib/pull-request-text.ts';

export function PullRequestList({ pullRequests }: { pullRequests: PullRequestStatusView[] }) {
  if (pullRequests.length === 0) {
    return null;
  }
  return (
    <section>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold text-muted-foreground">Pull requests</h3>
        <span className="text-xs text-muted-foreground">{pullRequestSummary(pullRequests)}</span>
      </div>
      <ul className="flex flex-col gap-0.5">
        {pullRequests.map((pullRequest) => (
          <li key={pullRequest.url}>
            <a
              href={pullRequest.url}
              target="_blank"
              rel="noreferrer"
              className="group flex items-start gap-2 rounded-md px-1.5 py-1 hover:bg-hover"
              title={pullRequest.title}
            >
              <PullRequestStateIcon state={pullRequest.state} className="mt-0.5 size-3.5" />
              <span className="flex min-w-0 flex-col">
                <span className="text-[13px] leading-snug">
                  <span className="mr-1.5 font-mono text-[12px] text-muted-foreground">{fullPullRequestLabel(pullRequest)}</span>
                  <span className="group-hover:text-accent group-hover:underline">{pullRequest.title}</span>
                </span>
                <PullRequestStatusLine pullRequest={pullRequest} className="text-xs" />
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
