import { type DateFormatContext } from '@src/shared/date/format/date-format';
import type { ResolvedLanguage } from '@src/shared/preferences/language.preference';
import { memoize, round } from 'es-toolkit';
import { LRUCache } from 'lru-cache';
import { match } from 'ts-pattern';

/** 이보다 크면 자릿수가 계속 늘어 옆 요소를 밀어낸다 */
export const COUNT_BADGE_MAX = 99;

/** 할 일 개수를 세어 보이는 곳(하루, 카테고리, 리포트)이 함께 쓴다. 넘으면 "999+"라 옆 글자가 밀리지 않는다 */
const TODO_COUNT_MAX = 999;

/** 최대를 넘으면 "99+"처럼 접어, 숫자가 아무리 커져도 폭이 정해진 글자를 넘지 않는다 */
export function formatCappedCount(count: number, max: number = COUNT_BADGE_MAX): string {
  return count > max ? `${max}+` : `${count}`;
}

export function formatTodoCount(count: number): string {
  return formatCappedCount(count, TODO_COUNT_MAX);
}

const ONE_DECIMAL = 10;

/** 소수 첫째 자리까지 버림해 표시한다. 소수가 0이면 정수만 쓴다 (19 → "1.9", 10 → "1") */
function formatTenths(tenths: number): string {
  const whole = Math.floor(tenths / ONE_DECIMAL);
  const decimal = tenths % ONE_DECIMAL;
  return decimal === 0 ? `${whole}` : `${whole}.${decimal}`;
}

function formatKoreanCompactCount(count: number): string {
  if (count < 10_000) {
    return `${formatTenths(Math.floor(count / 100))}천`;
  }
  if (count < 100_000) {
    return `${formatTenths(Math.floor(count / 1_000))}만`;
  }
  if (count < 100_000_000) {
    return `${Math.floor(count / 10_000)}만`;
  }
  return `${formatTenths(Math.floor(count / 10_000_000))}억`;
}

function formatEnglishCompactCount(count: number): string {
  if (count < 10_000) {
    return `${formatTenths(Math.floor(count / 100))}K`;
  }
  if (count < 1_000_000) {
    return `${Math.floor(count / 1_000)}K`;
  }
  if (count < 10_000_000) {
    return `${formatTenths(Math.floor(count / 100_000))}M`;
  }
  return `${Math.floor(count / 1_000_000)}M`;
}

/** Hermes가 Intl compact 표기를 보장하지 않아 직접 계산하고, 반올림하면 실제보다 커 보여 버림한다 */
export function formatCompactCount(count: number, language: ResolvedLanguage): string {
  if (count < 1_000) {
    return `${count}`;
  }
  return match(language)
    .with('ko', () => formatKoreanCompactCount(count))
    .with('en', () => formatEnglishCompactCount(count))
    .exhaustive();
}

type PercentSignDisplay = 'auto' | 'exceptZero';

interface PercentFormatOptions {
  signDisplay?: PercentSignDisplay;
}

type NumberFormatterParameters = [
  locale: DateFormatContext['locale'],
  options: Intl.NumberFormatOptions,
];

const numberFormatter = memoize(
  ([locale, options]: NumberFormatterParameters) => new Intl.NumberFormat(locale, options),
  {
    cache: new LRUCache<string, Intl.NumberFormat>({ max: 32 }),
    getCacheKey: JSON.stringify,
  },
);

function getNumberFormat(...parameters: NumberFormatterParameters): Intl.NumberFormat {
  return numberFormatter(parameters);
}

// 값은 0~100이다. 먼저 반올림해야 100으로 나눌 때 생기는 부동소수 오차가 자리를 바꾸지 않는다(83.45 → 83.5%)
export function formatPercent(
  value: number,
  locale: DateFormatContext['locale'],
  { signDisplay = 'auto' }: PercentFormatOptions = {},
): string {
  return getNumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 1,
    signDisplay,
  }).format(round(value, 1) / 100);
}

export function formatCount(value: number, locale: DateFormatContext['locale']): string {
  return getNumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
}

const BYTES_PER_UNIT = 1_000;

/** 숫자와 단위가 줄바꿈으로 갈라지지 않는 공백(SI 표기) */
const NUMBER_UNIT_SPACE = '\u00A0';

/** 휴대폰 저장 공간과 같은 1,000 단위다 */
export function formatFileSize(bytes: number, locale: DateFormatContext['locale']): string {
  const megabytes = bytes / BYTES_PER_UNIT ** 2;
  if (megabytes < 1) {
    return `${formatCount(Math.ceil(bytes / BYTES_PER_UNIT), locale)}${NUMBER_UNIT_SPACE}KB`;
  }
  return megabytes < BYTES_PER_UNIT
    ? `${formatDecimal(megabytes, locale)}${NUMBER_UNIT_SPACE}MB`
    : `${formatDecimal(megabytes / BYTES_PER_UNIT, locale)}${NUMBER_UNIT_SPACE}GB`;
}

export function formatDecimal(value: number, locale: DateFormatContext['locale']): string {
  return getNumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(value);
}
