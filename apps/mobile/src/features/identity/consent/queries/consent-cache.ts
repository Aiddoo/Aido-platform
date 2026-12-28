import { AI_DATA_SHARING_DECISION } from '@aido/api/vocabulary';
import { patchQueryData } from '@src/shared/query/patch-queries-data';
import { invalidateAfterMutations } from '@src/shared/query/refetch-after-mutations';
import {
  beginOverlappingWrite,
  settleOverlappingWrite,
} from '@src/shared/query/settle-overlapping-write';
import { hashKey } from '@tanstack/react-query';
import type {
  DefaultError,
  QueryExecuteOptions,
  MutationKey,
  Query,
  QueryClient,
} from '@tanstack/react-query';

import type { Consent } from '../domains/consent.model';
import { CONSENT_MUTATION_KEYS } from './consent-mutation-keys';
import { CONSENT_QUERY_KEYS } from './consent-query-keys';

/** 조회 함수가 DI Api를 써서 `useGetConsentQueryOptions`가 만든다 */
type ConsentQueryOptions = QueryExecuteOptions<
  Consent,
  DefaultError,
  Consent,
  Consent,
  ReturnType<typeof CONSENT_QUERY_KEYS.detail>
>;

/** 훅 밖에서 이미 받은 동의 상태만 읽는다. 받지 않았으면 없다 */
export function getCachedConsent(queryClient: QueryClient) {
  return queryClient.getQueryData(CONSENT_QUERY_KEYS.detail());
}

/** 훅 밖에서 동의 상태가 바뀐 것을 안다. 반환 함수로 구독을 끝낸다 */
export function subscribeConsent(queryClient: QueryClient, listener: () => void) {
  const consentHash = hashKey(CONSENT_QUERY_KEYS.detail());
  return queryClient.getQueryCache().subscribe(({ type, query }) => {
    if (type === 'updated' && query.queryHash === consentHash) {
      listener();
    }
  });
}

export function ensureConsent(queryClient: QueryClient, options: ConsentQueryOptions) {
  return queryClient.query({ ...options, staleTime: 'static' });
}

/** 동의 하나를 낙관적으로 쓰기 전에 부른다. 돌려준 값을 `settleConsentResponse`에 넘긴다 */
export function beginConsentWrite(
  queryClient: QueryClient,
  { mutationKey }: { mutationKey: MutationKey },
) {
  return beginOverlappingWrite(queryClient, {
    mutationKey,
    queryKey: CONSENT_QUERY_KEYS.detail(),
  });
}

/** 받은 동의 상태가 있을 때만 바꾼다. 받기 전이면 그대로 둬 다음 조회가 서버 값을 쓴다 */
export function setConsentInCache(queryClient: QueryClient, update: (consent: Consent) => Consent) {
  patchQueryData<Consent>(queryClient, CONSENT_QUERY_KEYS.detail(), (consent) =>
    consent == null ? consent : update(consent),
  );
}

/** AI_1311은 다른 기기에서 철회했거나 안내 버전이 바뀐 경우라 캐시를 서버 기준으로 맞춰 다음 AI 동작 전에 다시 묻는다 */
export function markAiDataSharingConsentRequired(queryClient: QueryClient) {
  setConsentInCache(queryClient, (consent) => ({
    ...consent,
    aiDataSharingDecision: AI_DATA_SHARING_DECISION.UNDECIDED,
    aiDataSharingAgreedAt: null,
  }));
}

/** 동의 하나를 바꾼 응답을 쓴다. 같은 동의를 겹쳐 바꿨으면 응답 대신 마지막에 서버 값을 다시 받는다 */
export function settleConsentResponse(
  queryClient: QueryClient,
  {
    mutationKey,
    needsRefetch,
    writeResponse,
  }: { mutationKey: MutationKey; needsRefetch: boolean; writeResponse: () => void },
) {
  return settleOverlappingWrite(queryClient, {
    mutationKey,
    queryKey: CONSENT_QUERY_KEYS.detail(),
    needsRefetch,
    writeResponse,
  });
}

export function invalidateConsent(queryClient: QueryClient) {
  return invalidateAfterMutations(queryClient, {
    mutationKeys: [CONSENT_MUTATION_KEYS.writes()],
    queryKey: CONSENT_QUERY_KEYS.detail(),
  });
}

/** 조회 옵션이 `meta.refreshOnAiConsentChange`로 AI 동의에 따라 서버 상태가 달라진다고 밝힌 쿼리 */
function isAiConsentDependentQuery(query: Pick<Query, 'meta'>) {
  return query.meta?.refreshOnAiConsentChange === true;
}

export function invalidateAiConsentDependentQueries(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ predicate: isAiConsentDependentQuery });
}
