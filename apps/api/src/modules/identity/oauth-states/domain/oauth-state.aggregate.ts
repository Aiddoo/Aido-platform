import type { UserId } from "#api/shared/domain/identifiers/user-id.vo";
import { AggregateRoot } from "#api/shared/domain/model/aggregate-root";

import type { AccountProvider } from "../../linked-accounts/domain/linked-accounts.constants.js";
import type { ProviderAccountId } from "../../linked-accounts/domain/provider-account-id.vo.js";
import { isExpiredAt } from "../../shared/domain/expiry.domain-service.js";
import { OAuthStateId } from "./oauth-state-id.vo.js";
import { OAUTH_STATE_EXPIRY_MINUTES, type OAuthMode } from "./oauth-states.constants.js";
import { codeChallengeOf } from "./pkce.domain-service.js";

/** 앱이 교환 코드로 받을 로그인 결과 */
export interface OAuthLoginResult {
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly userId: string;
  readonly userName: string | null;
  readonly profileImage: string | null;
  readonly accountRestored: boolean | null;
  readonly isNewUser: boolean;
}

/** pending은 콜백을 기다리고, Ready는 앱의 교환을 기다린다. 교환하면 결과를 버린다 */
export type OAuthStateProgress =
  | { readonly kind: "pending" }
  | {
      readonly kind: "loginReady";
      readonly exchangeCode: string;
      readonly login: OAuthLoginResult;
    }
  | {
      readonly kind: "linkReady";
      readonly exchangeCode: string;
      readonly providerAccountId: string;
    }
  | {
      readonly kind: "exchanged";
      readonly exchangeCode: string;
      readonly exchangedAt: Temporal.Instant;
    };

export type OAuthExchangeResult =
  | { readonly kind: "login"; readonly login: OAuthLoginResult }
  | { readonly kind: "link"; readonly providerAccountId: string };

interface OAuthStateProps {
  readonly state: string;
  readonly provider: AccountProvider;
  readonly redirectUri: string;
  readonly mode: OAuthMode | null;
  readonly initiatingUserId: string | null;
  readonly codeChallenge: string | null;
  readonly expiresAt: Temporal.Instant;
  progress: OAuthStateProgress;
}

export interface OAuthStatePrimitives extends Readonly<OAuthStateProps> {
  readonly id: number;
}

/** 웹 OAuth 흐름의 CSRF state와, 콜백 뒤 앱에 넘길 일회용 교환 결과 */
export class OAuthState extends AggregateRoot<OAuthStateId, OAuthStateProps> {
  static create(params: {
    readonly id: OAuthStateId;
    readonly state: string;
    readonly provider: AccountProvider;
    readonly redirectUri: string;
    readonly mode: OAuthMode | null;
    readonly initiatingUserId: UserId | null;
    readonly codeChallenge: string | null;
    readonly now: Temporal.Instant;
  }): OAuthState {
    return new OAuthState(params.id, {
      state: params.state,
      provider: params.provider,
      redirectUri: params.redirectUri,
      mode: params.mode,
      initiatingUserId: params.initiatingUserId?.value ?? null,
      codeChallenge: params.codeChallenge,
      expiresAt: params.now.add({ minutes: OAUTH_STATE_EXPIRY_MINUTES }),
      progress: { kind: "pending" },
    });
  }

  static reconstitute(primitives: OAuthStatePrimitives): OAuthState {
    const { id, ...props } = primitives;
    const oauthState = new OAuthState(OAuthStateId.reconstitute(id), { ...props });
    oauthState.#isPersisted = true;
    return oauthState;
  }

  // 저장소가 새 state를 넣을지, 읽은 state의 전이만 쓸지 가르는 기준이다
  #isPersisted = false;

  get state(): string {
    return this.props.state;
  }

  get provider(): AccountProvider {
    return this.props.provider;
  }

  get redirectUri(): string {
    return this.props.redirectUri;
  }

  isPersisted(): boolean {
    return this.#isPersisted;
  }

  // 저장소가 넣은 뒤 부른다. 같은 객체를 다시 save하면 또 넣지 않고 전이만 쓴다
  markPersisted(): void {
    this.#isPersisted = true;
  }

  // 목적을 보내지 않은 시작은 로그인이다
  isLink(): boolean {
    return this.props.mode === "link";
  }

  // 1.15.0 이하 앱은 연결 시작에 user_hint를 보내지 않아 시작한 사용자가 비어 있다. 그 앱의 활성 비율이 기준 아래면 지운다(compatibility.md)
  canLinkFor(userId: string): boolean {
    return (
      this.isLink() &&
      (this.props.initiatingUserId == null ||
        this.props.initiatingUserId === "" ||
        this.props.initiatingUserId === userId)
    );
  }

  /** 교환 전에 콜백이 다시 오면 새 코드가 앞 코드를 대신한다. 이미 교환했거나 연결 목적이면 `false` */
  completeLogin(exchangeCode: string, login: OAuthLoginResult): boolean {
    if (this.isLink() || this.props.progress.kind === "exchanged") {
      return false;
    }
    this.props.progress = { kind: "loginReady", exchangeCode, login };
    return true;
  }

  /** 교환 전에 콜백이 다시 오면 새 코드가 앞 코드를 대신한다. 이미 교환했거나 로그인 목적이면 `false` */
  completeLink(exchangeCode: string, providerAccountId: ProviderAccountId): boolean {
    if (!this.isLink() || this.props.progress.kind === "exchanged") {
      return false;
    }
    this.props.progress = {
      kind: "linkReady",
      exchangeCode,
      providerAccountId: providerAccountId.value,
    };
    return true;
  }

  /** 한 번만 결과를 내준다. 콜백 전·이미 교환·만료·맞지 않는 verifier면 바꾸지 않고 `null` */
  exchange(params: {
    readonly codeVerifier: string | null;
    readonly now: Temporal.Instant;
  }): OAuthExchangeResult | null {
    const { progress, expiresAt } = this.props;
    if (progress.kind === "pending" || progress.kind === "exchanged") {
      return null;
    }
    if (isExpiredAt(expiresAt, params.now) || !this.#acceptsCodeVerifier(params.codeVerifier)) {
      return null;
    }
    this.props.progress = {
      kind: "exchanged",
      exchangeCode: progress.exchangeCode,
      exchangedAt: params.now,
    };
    return progress.kind === "loginReady"
      ? { kind: "login", login: progress.login }
      : { kind: "link", providerAccountId: progress.providerAccountId };
  }

  toPrimitives(): OAuthStatePrimitives {
    return { id: this.id.value, ...this.props };
  }

  // 출시 앱은 challenge를 보내지 않아 verifier 없이 교환한다.
  // challenge 없이 시작했는데 verifier가 오면 누군가 시작 요청에서 challenge를 뺀 것이라 거절한다(RFC 9700 4.8.2)
  #acceptsCodeVerifier(codeVerifier: string | null): boolean {
    if (this.props.codeChallenge == null || codeVerifier == null) {
      return this.props.codeChallenge == null && codeVerifier == null;
    }
    return codeChallengeOf(codeVerifier) === this.props.codeChallenge;
  }
}
