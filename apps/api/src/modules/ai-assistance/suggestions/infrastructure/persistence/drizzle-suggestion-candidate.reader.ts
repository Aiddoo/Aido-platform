import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, asc, eq, gt } from "drizzle-orm";

import { flagAccessCondition } from "#api/modules/access/feature-grants/access-feature-grants-persistence.public";
import { userDeliveryPreference } from "#api/modules/identity/user-preferences/identity-user-preferences-persistence.public";
import { userAccessSubjects } from "#api/modules/identity/users/identity-users-persistence.public";
import { hasNonRepeatingTodoFrom } from "#api/modules/planning/todos/planning-todos-persistence.public";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { instantToDate } from "#api/shared/domain/time/instant";

import {
  SuggestionCandidateReaderPort,
  type SuggestionCandidatePage,
} from "../../application/ports/suggestion-candidate.reader.port.js";

@Injectable()
export class DrizzleSuggestionCandidateReader extends SuggestionCandidateReaderPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    super();
    this.#transactionHost = transactionHost;
  }

  async listCandidates(page: SuggestionCandidatePage) {
    const subject = userAccessSubjects({ activeOnly: true });
    const preference = userDeliveryPreference();
    const recipients = await this.#transactionHost.tx
      .select({ id: subject.id, timezone: preference.timezone })
      .from(subject)
      .leftJoin(preference, eq(preference.userId, subject.id))
      .where(
        and(
          page.afterUserId == null ? undefined : gt(subject.id, page.afterUserId.value),
          flagAccessCondition(subject, "AI_SUGGESTION", instantToDate(page.at)),
          hasNonRepeatingTodoFrom(subject.id, page.recentFrom),
        ),
      )
      .orderBy(asc(subject.id))
      .limit(page.limit);
    return recipients.map(({ id, ...recipient }) => ({
      userId: UserId.reconstitute(id),
      ...recipient,
    }));
  }
}
