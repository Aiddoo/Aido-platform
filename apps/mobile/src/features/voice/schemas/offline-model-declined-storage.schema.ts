import type { SpeechLocale } from '@src/core/ports/speech-recognizer';
import { accountStorageScope, defineStoredValue } from '@src/shared/storage/define-stored-value';
import { z } from 'zod';

const scope = accountStorageScope('aido_offline_model_declined_v1');

/** 기기 인식 모델 받기를 거절한 언어. 다시 묻지 않는다 */
export const offlineModelDeclinedStoredValue = defineStoredValue({
  ...scope,
  key: ({ accountId, locale }: { accountId: string; locale: SpeechLocale }) =>
    `${scope.key(accountId)}:${locale}`,
  schema: z.literal('declined'),
  fallback: null,
});
