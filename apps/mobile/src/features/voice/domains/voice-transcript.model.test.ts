import { createDateKey } from '@src/testing/date-key';

import { createTranscript } from '../__tests__/voice.fixtures';
import {
  createVoiceTranscript,
  getLowConfidenceWords,
  isSpokenText,
  VoiceTranscriptPolicy,
} from './voice-transcript.model';

// 수요일이고 해가 바뀌기 이틀 전이다
const MOMENT = {
  todayKey: createDateKey('2026-12-30'),
  nowTime: '10:00',
  startDate: createDateKey('2026-12-30'),
};

describe('getLowConfidenceWords', () => {
  const segment = (text: string, confidence: number) => ({
    text,
    startMs: 0,
    endMs: 1,
    confidence,
  });

  it('기준보다 낮은 단어만 고른다', () => {
    // Given
    const segments = [segment('높음', 0.9), segment('낮음', 0.2), segment('경계', 0.5)];

    // When
    const words = getLowConfidenceWords(segments);

    // Then
    expect(words).toEqual(['낮음']);
  });

  it.each([-1, 0])('신뢰도 %d은 값이 없는 것이라 고르지 않는다', (confidence) => {
    // Given
    const segments = [segment('단어', confidence)];

    // When
    const words = getLowConfidenceWords(segments);

    // Then
    expect(words).toEqual([]);
  });
});

describe('isSpokenText', () => {
  it.each([
    { text: '장보기', expected: true },
    { text: ' 장 ', expected: true },
    { text: '', expected: false },
    { text: ' \n ', expected: false },
  ])('"$text"가 말인지는 $expected다', ({ text, expected }) => {
    // When
    const result = isSpokenText(text);

    // Then
    expect(result).toBe(expected);
  });
});

describe('VoiceTranscriptPolicy', () => {
  describe('applyResult', () => {
    it('Android처럼 문장마다 final이 오면 문장으로 쌓고 다음 interim은 꼬리로 보여준다', () => {
      // Given
      let transcript = createTranscript();

      // When
      transcript = VoiceTranscriptPolicy.applyResult(transcript, {
        transcript: '매일 아침 8시에 영양제',
        isFinal: true,
      });
      transcript = VoiceTranscriptPolicy.applyResult(transcript, {
        transcript: '월수금',
        isFinal: false,
      });

      // Then
      expect(VoiceTranscriptPolicy.getFinalText(transcript)).toBe('매일 아침 8시에 영양제');
      expect(transcript.interim).toBe('월수금');
      expect(VoiceTranscriptPolicy.getTranscriptText(transcript)).toBe(
        '매일 아침 8시에 영양제 월수금',
      );
    });

    it('iOS처럼 interim이 누적되면 꼬리를 통째로 바꾸고 마지막 final 하나로 확정한다', () => {
      // Given
      let transcript = createTranscript();

      // When
      for (const text of ['내일', '내일 회의', '내일 회의 준비']) {
        transcript = VoiceTranscriptPolicy.applyResult(transcript, {
          transcript: text,
          isFinal: false,
        });
      }
      transcript = VoiceTranscriptPolicy.applyResult(transcript, {
        transcript: '내일 회의 준비',
        isFinal: true,
      });

      // Then
      expect(transcript.sentences).toEqual(['내일 회의 준비']);
      expect(transcript.interim).toBe('');
    });
  });

  describe('appendFinalResult', () => {
    it('같은 문장이 final로 두 번 오면 한 번만 쌓는다', () => {
      // Given
      const transcript = createTranscript({ sentences: ['장보기'] });

      // When
      const result = VoiceTranscriptPolicy.appendFinalResult(transcript, ' 장보기 ');

      // Then
      expect(result.sentences).toEqual(['장보기']);
    });

    it('빈 final은 꼬리만 비우고 문장을 늘리지 않는다', () => {
      // Given
      const transcript = createTranscript({ sentences: ['장보기'], interim: '우유' });

      // When
      const result = VoiceTranscriptPolicy.appendFinalResult(transcript, '  ');

      // Then
      expect(result).toEqual({ sentences: ['장보기'], interim: '' });
    });
  });

  describe('withInterimFinalized', () => {
    it('멈출 때 남은 꼬리를 문장으로 확정해 잃지 않는다', () => {
      // Given
      const transcript = createTranscript({ sentences: ['장보기'], interim: '우유 계란' });

      // When
      const result = VoiceTranscriptPolicy.withInterimFinalized(transcript);

      // Then
      expect(result.sentences).toEqual(['장보기', '우유 계란']);
    });
  });

  describe('isTranscriptEmpty', () => {
    it('글자가 없으면 비어 있다고 판단한다', () => {
      // When
      const isEmpty = VoiceTranscriptPolicy.isTranscriptEmpty(createTranscript());

      // Then
      expect(isEmpty).toBe(true);
    });

    it('아직 확정되지 않은 글자만 있어도 비어 있지 않다', () => {
      // Given
      const transcript = createTranscript({ interim: '장보기' });

      // When
      const isEmpty = VoiceTranscriptPolicy.isTranscriptEmpty(transcript);

      // Then
      expect(isEmpty).toBe(false);
    });
  });

  describe('getQuickPlanKind', () => {
    it.each([
      { text: '장 보고 세탁소 가기', expected: 'multiple' },
      { text: '7시에 헬스장 갔다가 8시에 장보기', expected: 'multiple' },
      { text: '내일 치과, 모레 미용실', expected: 'multiple' },
      { text: '내일 치과 모레 미용실', expected: 'multiple' },
      { text: '빨래하고 청소하기', expected: 'multiple' },
      { text: '오후 3시에 치과 갔다가 저녁에 장보기', expected: 'multiple' },
      { text: '밥 먹고 약 먹기', expected: 'multiple' },
      { text: '9시 출근 6시 퇴근', expected: 'multiple' },
      { text: '설거지한 다음 분리수거', expected: 'multiple' },
      { text: '은행 가고 우체국 들르기', expected: 'multiple' },
      { text: '빨래하기 장보기', expected: 'multiple' },
      { text: '월요일에 운동 수요일에 피아노', expected: 'multiple' },
      { text: '우유 사고, 세탁물 찾기', expected: 'multiple' },
      { text: '청소하고 나서 산책하기', expected: 'multiple' },
      { text: '주간 보고 자료 만들기', expected: 'single' },
      { text: '3시부터 5시까지 회의', expected: 'single' },
      { text: '광고 시안 보내기', expected: 'single' },
      { text: '냉장고 정리하기', expected: 'single' },
      { text: '창고 정리', expected: 'single' },
      { text: '내일 오후 3시 치과', expected: 'single' },
      { text: '매주 월요일, 수요일 운동', expected: 'single' },
      { text: '매일 아침 8시에 영양제', expected: 'single' },
      { text: '엄마하고 통화하기', expected: 'single' },
      { text: '강아지 데리고 병원 가기', expected: 'single' },
      { text: '고맙다고 전화하기', expected: 'single' },
      { text: '버스 타고 출근하기', expected: 'single' },
      { text: '쉬고 싶은 날 정하기', expected: 'single' },
      { text: '운동하기 전에 물 마시기', expected: 'single' },
      { text: '장보기', expected: 'single' },
      { text: '12월 31일 3시에 송년회', expected: 'single' },
      { text: '2시간 뒤에 약 먹기', expected: 'single' },
      { text: '크리스마스 선물 사기', expected: 'single' },
      { text: '우유랑 계란 사기', expected: 'single' },
      { text: '글쓰기 숙제하기', expected: 'single' },
      { text: '커피 말고 차 사기', expected: 'single' },
      { text: '오늘 저녁 7시에 저녁 약속', expected: 'single' },
      { text: '다음 주 월요일 오전 10시 반 면접', expected: 'single' },
      { text: '읽고 있는 책 반납하기', expected: 'single' },
      { text: '회의 3시간 준비', expected: 'single' },
      { text: '보름 뒤 여권 갱신', expected: 'single' },
      { text: '추석 기차표 예매하기', expected: 'single' },
      { text: '오늘 밤 1시 축구 보기', expected: 'single' },
      { text: '오전 9시부터 11시 반까지 워크숍', expected: 'single' },
      { text: '금요일까지 보고서 내기', expected: 'unreadable-date' },
      { text: '다음 주에 병원 가기', expected: 'unreadable-date' },
      { text: '지난주 회의록 정리', expected: 'unreadable-date' },
      { text: '내일 6시 회의', expected: 'unreadable-date' },
      { text: '크리스마스에 케이크 찾기', expected: 'unreadable-date' },
      { text: '12월에 김장하기', expected: 'unreadable-date' },
      { text: '내년에 이사하기', expected: 'unreadable-date' },
      { text: '월요일부터 수요일까지 휴가', expected: 'unreadable-date' },
      { text: '내일 3시부터 5시까지 회의', expected: 'unreadable-date' },
      { text: '다음 달에 여권 갱신', expected: 'unreadable-date' },
      { text: '이번 주말에 등산', expected: 'unreadable-date' },
      { text: '아침마다 물 마시기', expected: 'unreadable-date' },
      { text: '월수금 운동', expected: 'unreadable-date' },
      { text: '다음 주에 3시부터 5시까지 회의', expected: 'unreadable-date' },
      { text: '매주 금요일 밤 1시 축구', expected: 'unreadable-date' },
      { text: '월말에 정산하기', expected: 'unreadable-date' },
      { text: '3일 안에 답장하기', expected: 'unreadable-date' },
    ] as const)('한국어로 "$text"라고 말하면 $expected다', ({ text, expected }) => {
      // Given
      const transcript = createVoiceTranscript({ sentences: [text] });

      // When
      const kind = VoiceTranscriptPolicy.getQuickPlanKind(transcript, MOMENT);

      // Then
      expect(kind).toBe(expected);
    });

    it.each([
      { text: 'buy milk and eggs', expected: 'multiple' },
      { text: 'call mom, then go to the gym', expected: 'multiple' },
      { text: 'go to the bank then buy stamps', expected: 'multiple' },
      { text: 'gym at 7am and dentist at 3pm', expected: 'multiple' },
      { text: 'dentist tomorrow haircut on Friday', expected: 'multiple' },
      { text: 'pick up laundry, water the plants', expected: 'multiple' },
      { text: 'do laundry and then vacuum', expected: 'multiple' },
      { text: 'dentist tomorrow at 3pm', expected: 'single' },
      { text: 'call mom', expected: 'single' },
      { text: 'gym every Monday and Wednesday', expected: 'single' },
      { text: 'meeting from 3 to 5pm', expected: 'single' },
      { text: 'submit report on December 31, 2026 at 5pm', expected: 'single' },
      { text: 'buy Christmas gifts', expected: 'single' },
      { text: 'team lunch next Tuesday at noon', expected: 'single' },
      { text: 'take vitamins every day at 8am', expected: 'single' },
      { text: 'pay rent on Friday', expected: 'single' },
      { text: 'read a book tonight', expected: 'single' },
      { text: 'renew passport in 2 weeks', expected: 'single' },
      { text: 'standup from 9 to 9:30 am', expected: 'single' },
      { text: 'finish the report by Friday', expected: 'unreadable-date' },
      { text: 'visit grandma next week', expected: 'unreadable-date' },
      { text: 'clean the garage this weekend', expected: 'unreadable-date' },
      { text: 'call the bank in January', expected: 'unreadable-date' },
      { text: 'dinner on Christmas Eve', expected: 'unreadable-date' },
      { text: 'water plants every 3 days', expected: 'unreadable-date' },
      { text: 'vacation from Monday to Wednesday', expected: 'unreadable-date' },
      { text: 'meeting tomorrow from 3 to 5pm', expected: 'unreadable-date' },
      { text: 'trip over the weekend', expected: 'unreadable-date' },
    ] as const)('영어로 "$text"라고 말하면 $expected다', ({ text, expected }) => {
      // Given
      const transcript = createVoiceTranscript({ sentences: [text] });

      // When
      const kind = VoiceTranscriptPolicy.getQuickPlanKind(transcript, MOMENT);

      // Then
      expect(kind).toBe(expected);
    });

    it('들은 말이 없거나 공백뿐이면 empty다', () => {
      // Given
      const transcript = createVoiceTranscript({ interim: '  ' });

      // When
      const kind = VoiceTranscriptPolicy.getQuickPlanKind(transcript, MOMENT);

      // Then
      expect(kind).toBe('empty');
    });
  });

  describe('endsMidSentence', () => {
    it.each([
      { text: '치과 가고', expected: true },
      { text: '헬스장 갔다가', expected: true },
      { text: 'call mom and', expected: true },
      { text: 'call mom, then', expected: true },
      { text: '치과 가기', expected: false },
      { text: 'buy a stand', expected: false },
      { text: '', expected: false },
    ])('"$text"로 멈췄을 때 더 기다릴지는 $expected다', ({ text, expected }) => {
      // Given
      const transcript = createVoiceTranscript({ interim: text });

      // When
      const result = VoiceTranscriptPolicy.endsMidSentence(transcript);

      // Then
      expect(result).toBe(expected);
    });
  });
});
