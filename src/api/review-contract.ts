import type { GuideState } from '../domain/review-guide.ts';
import type { CheckoutSync, ReviewScopeKind } from '../domain/review-scopes.ts';
import type { ChangedFileView } from './contract.ts';

export interface CheckoutChangesView {
  repository: string;
  base: string;
  files: ChangedFileView[];
}

export interface ReviewScopeView {
  id: string;
  kind: ReviewScopeKind;
  label: string;
  title: string;
  url: string;
  draft: boolean;
  files: number;
  added: number;
  removed: number;
  sync: CheckoutSync | null;
  guide: { state: GuideState; outdated: boolean };
}

export interface ChangesView {
  scope: string;
  scopes: ReviewScopeView[];
  checkouts: CheckoutChangesView[];
}

export interface ScopeRequest {
  scope: string;
}

export interface SyncResponse {
  message: string;
}
