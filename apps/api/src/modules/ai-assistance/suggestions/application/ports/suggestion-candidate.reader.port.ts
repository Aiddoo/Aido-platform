import type { RecipientPage } from "#api/shared/application/recipient-page";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export interface SuggestionCandidatePage extends RecipientPage {
  readonly at: Temporal.Instant;
  readonly recentFrom: Temporal.PlainDate;
}

interface SuggestionCandidate {
  readonly userId: UserId;
  readonly timezone: string | null;
}

export abstract class SuggestionCandidateReaderPort {
  abstract listCandidates(page: SuggestionCandidatePage): Promise<SuggestionCandidate[]>;
}
