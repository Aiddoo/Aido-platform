import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, asc, eq, gt } from "drizzle-orm";

import { flagAccessCondition } from "#api/modules/access/feature-grants/access-feature-grants-persistence.public";
import { userDeliveryPreference } from "#api/modules/identity/user-preferences/identity-user-preferences-persistence.public";
import { userAccessSubjects } from "#api/modules/identity/users/identity-users-persistence.public";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { instantToDate } from "#api/shared/domain/time/instant";

import {
  ReportRecipientReaderPort,
  type ReportRecipientPage,
} from "../../application/ports/report-recipient.reader.port.js";

@Injectable()
export class DrizzleReportRecipientReader extends ReportRecipientReaderPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    super();
    this.#transactionHost = transactionHost;
  }

  async listRecipients(page: ReportRecipientPage) {
    const subject = userAccessSubjects({ activeOnly: true });
    const preference = userDeliveryPreference();
    const recipients = await this.#transactionHost.tx
      .select({ id: subject.id, timezone: preference.timezone, locale: preference.locale })
      .from(subject)
      .leftJoin(preference, eq(preference.userId, subject.id))
      .where(
        and(
          page.afterUserId == null ? undefined : gt(subject.id, page.afterUserId.value),
          flagAccessCondition(subject, "AI_REPORT", instantToDate(page.at)),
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
