import type { OAuthStateId } from "../../domain/oauth-state-id.vo.js";
import type { OAuthState } from "../../domain/oauth-state.aggregate.js";

export abstract class OAuthStateRepositoryPort {
  abstract nextId(): Promise<OAuthStateId>;
  /** 만료 전 state. 교환을 마쳤어도 준다(콜백 리다이렉트 주소를 찾을 때 쓴다) */
  abstract findByState(state: string, now: Temporal.Instant): Promise<OAuthState | null>;
  /** 교환하지 않았고 만료 전인 교환 코드. 저장한 토큰은 평문으로 돌려준다 */
  abstract findByExchangeCode(
    exchangeCode: string,
    now: Temporal.Instant,
  ): Promise<OAuthState | null>;
  /**
   * 새 state는 넣고, 읽은 state는 콜백 결과나 교환만 쓴다. 쓸 전이가 없거나, 이미 교환한 행이거나,
   * 교환인데 그 사이 만료·코드가 바뀌었으면 false다
   */
  abstract save(state: OAuthState): Promise<boolean>;
  abstract generateExchangeCode(): string;
  abstract deleteExpiredBefore(cutoff: Temporal.Instant, limit: number): Promise<number>;
}
