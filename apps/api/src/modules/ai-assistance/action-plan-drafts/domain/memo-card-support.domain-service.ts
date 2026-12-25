import { isSemanticVersionAtLeast } from "@aido/api/vocabulary";

const MEMO_REMOVED_APP_VERSION = "2.0.0";

/** 메모가 있는 앱인지. 버전을 보내지 않은 요청은 출시된 앱으로 보고 지금처럼 메모 카드를 준다. */
export function supportsMemoCard(appVersion: string | undefined): boolean {
  return !isSemanticVersionAtLeast(appVersion, MEMO_REMOVED_APP_VERSION);
}
