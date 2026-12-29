import { RELEASE_ID } from '@src/shared/constants/release-id';
import { dateKeySchema } from '@src/shared/date/date-key';

import { type ReleaseEntry, releaseEntryListSchema } from '../schemas/release-entry.schema';

// 버전과 날짜는 패치 노트(aido.kr/ko/patch-notes)에서 그 기능이 나온 출시를 따른다
export const RELEASE_2_0_0 = {
  id: RELEASE_ID.v2_0_0,
  version: '2.0.0',
  // 목표 공개일이다. 심사가 늦어 달라지면 패치 노트의 날짜와 함께 OTA로 고친다
  releasedOn: dateKeySchema.parse('2026-12-27'),
  campaignId: 'feature-discovery-2.0.0',
  titleKey: 'v2_0_0.release.title',
  descriptionKey: 'v2_0_0.release.description',
  // 어느 탭에서 와도 오늘 피드 위에서 듣기를 시작해 만든 할 일이 뒤에 보인다
  cta: {
    href: { pathname: '/feed', params: { action: 'add-voice-todo' } },
    feature: 'voice_quick',
  },
} satisfies ReleaseEntry;

export const RELEASE_1_19_0 = {
  id: RELEASE_ID.v1_19_0,
  version: '1.19.0',
  releasedOn: dateKeySchema.parse('2026-12-23'),
  campaignId: null,
  titleKey: 'v1_19_0.release.title',
  descriptionKey: 'v1_19_0.release.description',
  cta: { href: { pathname: '/feed', params: { action: 'add-todo' } }, feature: 'todo_creation' },
} satisfies ReleaseEntry;

export const RELEASE_1_18_0 = {
  id: RELEASE_ID.v1_18_0,
  version: '1.18.0',
  releasedOn: dateKeySchema.parse('2026-12-18'),
  campaignId: null,
  titleKey: 'v1_18_0.release.title',
  descriptionKey: 'v1_18_0.release.description',
  cta: { href: { pathname: '/feed', params: { action: 'add-todo' } }, feature: 'todo_creation' },
} satisfies ReleaseEntry;

export const RELEASE_1_17_0 = {
  id: RELEASE_ID.v1_17_0,
  version: '1.17.0',
  releasedOn: dateKeySchema.parse('2026-11-24'),
  campaignId: null,
  titleKey: 'v1_17_0.release.title',
  descriptionKey: 'v1_17_0.release.description',
  cta: { href: '/todo-import', feature: 'calendar_import' },
} satisfies ReleaseEntry;

export const RELEASE_1_16_0 = {
  id: RELEASE_ID.v1_16_0,
  version: '1.16.0',
  releasedOn: dateKeySchema.parse('2026-11-17'),
  campaignId: null,
  titleKey: 'v1_16_0.release.title',
  descriptionKey: 'v1_16_0.release.description',
  // 무료면 제안 화면이 결제 안내로 이어진다
  cta: { href: '/suggestions', feature: 'ai_suggestion' },
} satisfies ReleaseEntry;

export const RELEASE_1_15_0 = {
  id: RELEASE_ID.v1_15_0,
  version: '1.15.0',
  releasedOn: dateKeySchema.parse('2026-11-10'),
  campaignId: null,
  titleKey: 'v1_15_0.release.title',
  descriptionKey: 'v1_15_0.release.description',
  // 어느 탭에서 와도 오늘 할 일 화면의 고양이가 듣기 시작한다. `/todo/new?startVoice=1` 링크도 같은 곳으로 온다
  cta: {
    href: { pathname: '/feed', params: { action: 'add-voice-todo' } },
    feature: 'voice_quick',
  },
} satisfies ReleaseEntry;

/** 최신 출시가 앞이다 */
export const RELEASES = releaseEntryListSchema.parse([
  RELEASE_2_0_0,
  RELEASE_1_19_0,
  RELEASE_1_18_0,
  RELEASE_1_17_0,
  RELEASE_1_16_0,
  RELEASE_1_15_0,
]);
