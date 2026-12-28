/** AI가 할 일을 주지 못한 까닭 */
export type AiMiss =
  | { cause: 'quota-used-up' | 'consent-put-off' | 'offline' }
  /** AI는 읽었지만 할 일이 없었다 */
  | { cause: 'nothing-found'; isFreeOfCharge: boolean }
  /** `canRetry`는 같은 말을 다시 보내면 될 수 있는지다 */
  | { cause: 'failed'; isFreeOfCharge: boolean; canRetry: boolean };
