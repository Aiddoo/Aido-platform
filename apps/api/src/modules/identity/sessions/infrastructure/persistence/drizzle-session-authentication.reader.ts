import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";

import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { UserId } from "#api/shared/domain/identifiers/user-id.vo";

import type { SessionAuthenticationReaderPort } from "../../application/ports/session-authentication.reader.port.js";
import type { SessionAuthenticationReadModel } from "../../application/read-models/session-authentication.read-model.js";
import type { SessionId } from "../../domain/session-id.vo.js";

@Injectable()
export class DrizzleSessionAuthenticationReader implements SessionAuthenticationReaderPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;

  constructor(transactionHost: TransactionHost<DrizzleTransactionalAdapter>) {
    this.#transactionHost = transactionHost;
  }

  async findById(sessionId: SessionId): Promise<SessionAuthenticationReadModel | null> {
    const row = await this.#transactionHost.tx.query.session.findFirst({
      columns: { userId: true, expiresAt: true, revokedAt: true },
      where: { id: sessionId.value },
      with: { user: { columns: { status: true, deletedAt: true } } },
    });
    return row == null
      ? null
      : {
          userId: UserId.reconstitute(row.userId),
          expiresAt: row.expiresAt,
          revokedAt: row.revokedAt,
          userStatus: row.user.status,
          userDeletedAt: row.user.deletedAt,
        };
  }
}
