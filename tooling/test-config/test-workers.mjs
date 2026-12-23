const POSITIVE_INTEGER = /^[1-9]\d*$/;
const PERCENTAGE = /^([1-9]\d?|100)%$/;
/** 두 러너가 함께 돌아도 코어 절반을 남긴다. 러너 기본값(코어 수 - 1)은 기기를 포화시킨다 */
const DEFAULT_WORKERS = '25%';

export function resolveTestWorkers(env) {
  const configured = env.AIDO_TEST_WORKERS;
  if (configured == null || configured === '') {
    return DEFAULT_WORKERS;
  }
  if (POSITIVE_INTEGER.test(configured)) {
    return Number(configured);
  }
  if (PERCENTAGE.test(configured)) {
    return configured;
  }
  throw new Error(
    `AIDO_TEST_WORKERS must be a positive integer or a percentage from 1% to 100%, received "${configured}"`,
  );
}
