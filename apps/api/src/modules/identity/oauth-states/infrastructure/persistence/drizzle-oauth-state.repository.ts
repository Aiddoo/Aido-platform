import { randomBytes } from "node:crypto";

import { TransactionHost } from "@nestjs-cls/transactional";
import { Injectable } from "@nestjs/common";
import { and, eq, gt, inArray, isNull, lt } from "drizzle-orm";

import { OAuthStateRepositoryPort } from "#api/modules/identity/oauth-states/application/ports/oauth-state.repository.port";
import { OAuthStateId } from "#api/modules/identity/oauth-states/domain/oauth-state-id.vo";
import type { OAuthState } from "#api/modules/identity/oauth-states/domain/oauth-state.aggregate";
import type { DrizzleTransactionalAdapter } from "#api/platform/database/database.client";
import { oAuthState } from "#api/platform/database/schema/index";
import { nextSequenceValue } from "#api/platform/database/sequence";
import { EncryptionService } from "#api/platform/encryption/encryption.service";

import { toOAuthState, toOAuthStateRow, toProgressColumns } from "./oauth-state-row.mapper.js";

type OAuthStateRow = typeof oAuthState.$inferSelect;

@Injectable()
export class DrizzleOAuthStateRepository extends OAuthStateRepositoryPort {
  readonly #transactionHost: TransactionHost<DrizzleTransactionalAdapter>;
  readonly #encryptionService: EncryptionService;

  constructor(
    transactionHost: TransactionHost<DrizzleTransactionalAdapter>,
    encryptionService: EncryptionService,
  ) {
    super();
    this.#transactionHost = transactionHost;
    this.#encryptionService = encryptionService;
  }

  async nextId(): Promise<OAuthStateId> {
    return OAuthStateId.reconstitute(await nextSequenceValue(this.#db, oAuthState.id));
  }

  async findByState(state: string, now: Temporal.Instant): Promise<OAuthState | null> {
    const row = await this.#db.query.oAuthState.findFirst({
      where: { state, expiresAt: { gt: now } },
    });
    return row == null ? null : this.#toOAuthState(row);
  }

  async findByExchangeCode(
    exchangeCode: string,
    now: Temporal.Instant,
  ): Promise<OAuthState | null> {
    const row = await this.#db.query.oAuthState.findFirst({
      where: { exchangeCode, exchangedAt: { isNull: true }, expiresAt: { gt: now } },
    });
    return row == null ? null : this.#toOAuthState(row);
  }

  async save(state: OAuthState): Promise<boolean> {
    if (!state.isPersisted()) {
      await this.#db.insert(oAuthState).values(this.#encryptTokens(toOAuthStateRow(state)));
      state.markPersisted();
      return true;
    }
    const { progress } = state.toPrimitives();
    if (progress.kind === "pending") {
      return false;
    }
    const saved = await this.#db
      .update(oAuthState)
      .set(this.#encryptTokens(toProgressColumns(progress)))
      .where(
        and(
          eq(oAuthState.id, state.id.value),
          isNull(oAuthState.exchangedAt),
          // 교환 코드·만료를 조건에 두어 같은 코드의 동시 교환 중 하나만 성공한다
          ...(progress.kind === "exchanged"
            ? [
                eq(oAuthState.exchangeCode, progress.exchangeCode),
                gt(oAuthState.expiresAt, progress.exchangedAt),
              ]
            : []),
        ),
      )
      .returning({ id: oAuthState.id });
    return saved.length === 1;
  }

  generateExchangeCode(): string {
    return randomBytes(32).toString("base64url");
  }

  async deleteExpiredBefore(cutoff: Temporal.Instant, limit: number): Promise<number> {
    const expiredStates = this.#db
      .select({ id: oAuthState.id })
      .from(oAuthState)
      .where(lt(oAuthState.expiresAt, cutoff))
      .limit(limit);
    const deleted = await this.#db
      .delete(oAuthState)
      .where(inArray(oAuthState.id, expiredStates))
      .returning({ id: oAuthState.id });
    return deleted.length;
  }

  get #db() {
    return this.#transactionHost.tx;
  }

  #encryptTokens<TRow extends { accessToken?: string | null; refreshToken?: string | null }>(
    row: TRow,
  ): TRow {
    const { accessToken, refreshToken } = row;
    if (accessToken == null || refreshToken == null) {
      return row;
    }
    return {
      ...row,
      accessToken: this.#encryptionService.encrypt(accessToken),
      refreshToken: this.#encryptionService.encrypt(refreshToken),
    };
  }

  // 저장한 토큰은 암호문이라 복원 전에 푼다
  #toOAuthState(row: OAuthStateRow): OAuthState {
    return toOAuthState({
      ...row,
      accessToken:
        row.accessToken != null && row.accessToken !== ""
          ? this.#encryptionService.decryptSafe(row.accessToken)
          : null,
      refreshToken:
        row.refreshToken != null && row.refreshToken !== ""
          ? this.#encryptionService.decryptSafe(row.refreshToken)
          : null,
    });
  }
}
