import '@src/shared/i18n/init';
import { i18n } from '@src/shared/i18n';

import { getPurchaseResumeLabelKey } from './purchase-resume.view-model';

describe('getPurchaseResumeLabelKey', () => {
  it.each([
    ['AI_PARSE', '할 일 이어서 만들기'],
    ['VOICE_NOTE', '녹음 정리하러 가기'],
    ['CHEER', '응원하러 가기'],
    ['NUDGE', '콕 찌르러 가기'],
    ['FRIEND', '친구 추가하러 가기'],
    ['TODO_CATEGORY', '카테고리 만들러 가기'],
    ['AI_REPORT', 'AI 리포트 보러 가기'],
    ['AI_SUGGESTION', 'AI 제안 보러 가기'],
    ['CUSTOM_REMINDER_TIME', '리마인드 시간 바꾸러 가기'],
    ['APP_ICON', '앱 아이콘 바꾸러 가기'],
    ['CALENDAR_IMPORT', '일정 가져오러 가기'],
    [null, '확인'],
  ] as const)('%s에서 왔으면 버튼이 "%s"라고 말한다', (feature, expected) => {
    // When
    const label = i18n.t(getPurchaseResumeLabelKey(feature), { ns: 'subscription' });

    // Then
    expect(label).toBe(expected);
  });
});
