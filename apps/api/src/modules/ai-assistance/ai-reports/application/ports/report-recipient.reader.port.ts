import type { RecipientPage } from "#api/shared/application/recipient-page";
import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";

export interface ReportRecipientPage extends RecipientPage {
  readonly at: Temporal.Instant;
}

interface ReportRecipient {
  readonly userId: UserId;
  readonly timezone: string | null;
  readonly locale: string | null;
}

export abstract class ReportRecipientReaderPort {
  abstract listRecipients(page: ReportRecipientPage): Promise<ReportRecipient[]>;
}
