import type { ErrorReportFeature } from '@src/core/observability/telemetry-keys';
import type { DefaultError, MutationMeta, QueryMeta } from '@tanstack/react-query';
import type { DefaultNamespace, FlatNamespace, ParseKeysWithoutVariables } from 'i18next';
import { z } from 'zod';

/** 전역 `t`가 받는 키 모양(기본 네임스페이스는 접두사 없이, 나머지는 `ns:key`) */
type AppNamespaces = [DefaultNamespace, ...Exclude<FlatNamespace, DefaultNamespace>[]];

export const appQueryMetaSchema = z.object({
  /** 기기에 저장해 오프라인으로 앱을 다시 열어도 마지막 데이터를 보여 준다 */
  persist: z.boolean().optional(),
  /** 프리미엄 여부에 따라 서버가 한도·사용량·접근을 다르게 주는 조회. 프리미엄이 바뀌면 다시 불러온다 */
  refreshOnPremiumChange: z.boolean().optional(),
  /** 할 일이 바뀌면 보이는 값이 달라지는 조회(콕 상태 등). 할 일을 바꾼 뒤 다시 불러온다 */
  refreshOnTodoChange: z.boolean().optional(),
  /** 차단·해제에 따라 서버가 가리는 사람이 달라지는 조회(친구, 댓글, 콕). 차단을 바꾼 뒤 다시 불러온다 */
  refreshOnBlockChange: z.boolean().optional(),
  /** 초대로 친구가 되면 달라지는 조회(친구, 요청, 검색). 초대를 수락했거나 초대 알림을 받은 뒤 다시 불러온다 */
  refreshOnInviteChange: z.boolean().optional(),
  /** 사람마다 콕 상태(`id`, `remindNudgeAvailability`)를 싣는 쪽 목록(친구, 초대한 친구). 콕을 보내면 그 사람의 상태를 고치고, 보낸 뒤와 날이 바뀐 뒤 다시 불러온다 */
  refreshOnRemindNudge: z.boolean().optional(),
  /** AI 데이터 제공 동의에 따라 서버가 상태를 다르게 주는 조회(AI 제안). 동의를 바꾼 뒤 다시 불러온다 */
  refreshOnAiConsentChange: z.boolean().optional(),
});

export type AppQueryMeta = z.infer<typeof appQueryMetaSchema>;

export type MutationErrorFeedbackMeta = {
  /** 예측하지 못한 오류를 보고할 때 붙는 기능 */
  feature: ErrorReportFeature;
  /** 사용자 문구가 없는 오류(파싱·SDK 실패)에 보일 토스트 문구. 없으면 `errors:fallback` */
  fallbackKey?: ParseKeysWithoutVariables<AppNamespaces>;
  /** 기능이 직접 보이는 오류면 true. 캐시 단계 전역 처리가 기능 콜백보다 먼저 돌아 미리 알아야 한다 */
  isHandledByFeature?: (error: unknown) => boolean;
  /** 토스트 둘째 줄에 붙일 기능만의 설명(AI가 차감하지 않았다는 안내 등). 붙일 것이 없으면 undefined */
  describe?: (error: unknown) => string | undefined;
};

export type AppMutationMeta = {
  /** 실패를 전역 햅틱·토스트·보고 한 번으로 알린다. `false`는 기능이 실패를 직접 보이거나 화면 뒤 작업이라 알리지 않는다 */
  errorFeedback?: MutationErrorFeedbackMeta | false;
};

declare module '@tanstack/react-query' {
  interface Register {
    queryMeta: AppQueryMeta;
    mutationMeta: AppMutationMeta;
    // queryFn·mutationFn은 Error가 아닌 값도 던질 수 있어 경계·재시도 판정처럼 좁혀 읽게 한다
    defaultError: unknown;
  }
}

type AssertClosedQueryMeta<Key extends keyof AppQueryMeta> = Key;
/** QueryMeta가 Record<string, unknown>으로 돌아가면 컴파일 오류가 난다 */
export type AppQueryMetaGuard = AssertClosedQueryMeta<keyof QueryMeta>;

type AssertClosedMutationMeta<Key extends keyof AppMutationMeta> = Key;
/** MutationMeta가 Record<string, unknown>으로 돌아가면 컴파일 오류가 난다 */
export type AppMutationMetaGuard = AssertClosedMutationMeta<keyof MutationMeta>;

type AssertUnknownDefaultError<IsUnknown extends true> = IsUnknown;
/** DefaultError가 Error로 돌아가면(Register 보강이 풀리면) 컴파일 오류가 난다 */
export type AppDefaultErrorGuard = AssertUnknownDefaultError<
  unknown extends DefaultError ? true : false
>;
