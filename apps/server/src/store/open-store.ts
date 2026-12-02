import type { Store } from '../ports/store.ts';
import { connect, migrateToLatest } from './connect.ts';
import { notificationRepository } from './notification-repository.ts';
import { attachmentRepository } from './attachment-repository.ts';
import { appendEvent, eventRepository } from './event-repository.ts';
import { intakeRepository } from './intake-repository.ts';
import { leaseRepository } from './lease-repository.ts';
import { stepRepository } from './step-repository.ts';
import { tenancyRepository } from './tenancy-repository.ts';
import { promptProposalRepository } from './prompt-proposal-repository.ts';
import { scoreRepository } from './score-repository.ts';
import { triggerRepository } from './trigger-repository.ts';
import { workRepository } from './work-repository.ts';

export async function openStore(url: string): Promise<Store> {
  const connection = connect(url);
  const { db, dialect } = connection;
  try {
    await migrateToLatest(connection);
  } catch (error) {
    await db.destroy();
    throw error;
  }
  return {
    tenancy: tenancyRepository(db),
    work: workRepository(db, dialect),
    steps: stepRepository(db),
    intake: intakeRepository(db),
    events: eventRepository(db),
    triggers: triggerRepository(db),
    scores: scoreRepository(db),
    proposals: promptProposalRepository(db),
    attachments: attachmentRepository(db),
    notifications: notificationRepository(db),
    leases: leaseRepository(db),
    appendEvent: (teamId, event) => appendEvent(db, teamId, event),
    close: () => db.destroy(),
  };
}
