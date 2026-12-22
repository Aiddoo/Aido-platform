import { OAUTH_MODES } from "@aido/api/vocabulary";
import { match } from "ts-pattern";

import type { oAuthState as oAuthStateTable } from "#api/platform/database/schema/index";

import { OAuthState, type OAuthStateProgress } from "../../domain/oauth-state.aggregate.js";

type OAuthStateRow = typeof oAuthStateTable.$inferSelect;
type OAuthStateInsert = typeof oAuthStateTable.$inferInsert;

export function toOAuthState(row: OAuthStateRow): OAuthState {
  return OAuthState.reconstitute({
    id: row.id,
    state: row.state,
    provider: row.provider,
    redirectUri: row.redirectUri,
    mode: toMode(row.mode),
    initiatingUserId: row.initiatingUserId,
    codeChallenge: row.codeChallenge,
    expiresAt: row.expiresAt,
    progress: toProgress(row),
  });
}

/** 새 state를 넣는 행. 토큰은 저장소가 암호화해 쓴다 */
export function toOAuthStateRow(state: OAuthState): OAuthStateInsert {
  const { progress, ...started } = state.toPrimitives();
  return { ...started, ...toProgressColumns(progress) };
}

export function toProgressColumns(progress: OAuthStateProgress): Partial<OAuthStateInsert> {
  return match(progress)
    .with({ kind: "pending" }, () => ({}))
    .with({ kind: "loginReady" }, ({ exchangeCode, login }) => ({ exchangeCode, ...login }))
    .with({ kind: "linkReady" }, ({ exchangeCode, providerAccountId }) => ({
      exchangeCode,
      // 연결 교환은 공급자 계정 id를 userId 칸에 저장해 왔다
      userId: providerAccountId,
    }))
    .with({ kind: "exchanged" }, ({ exchangeCode, exchangedAt }) => ({
      exchangeCode,
      exchangedAt,
      accessToken: null,
      refreshToken: null,
    }))
    .exhaustive();
}

function toMode(mode: string | null) {
  return OAUTH_MODES.find((candidate) => candidate === mode) ?? null;
}

// 결과 칸이 빠진 행은 내줄 것이 없어 콜백 전(pending)으로 본다. 교환은 USER_0602로 거절되고, 만료 전이면 콜백이 다시 채운다
function toProgress(row: OAuthStateRow): OAuthStateProgress {
  const { exchangeCode, userId, accessToken, refreshToken } = row;
  if (!exchangeCode) {
    return { kind: "pending" };
  }
  if (row.exchangedAt != null) {
    return { kind: "exchanged", exchangeCode, exchangedAt: row.exchangedAt };
  }
  if (!userId) {
    return { kind: "pending" };
  }
  if (toMode(row.mode) === "link") {
    return { kind: "linkReady", exchangeCode, providerAccountId: userId };
  }
  if (!accessToken || !refreshToken) {
    return { kind: "pending" };
  }
  return {
    kind: "loginReady",
    exchangeCode,
    login: {
      accessToken,
      refreshToken,
      userId,
      userName: row.userName,
      profileImage: row.profileImage,
      accountRestored: row.accountRestored,
      isNewUser: row.isNewUser ?? false,
    },
  };
}
