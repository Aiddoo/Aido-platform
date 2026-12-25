import { type TodoImportOffer, TodoImportOfferPolicy } from './todo-import-offer.model';

const NEW_ACCOUNT: TodoImportOffer = {
  closedReason: null,
  calendarAccess: 'ask',
  hasTodayTodo: false,
  hasTodoRecord: false,
};

interface PolicyCase {
  scenario: string;
  offer: TodoImportOffer;
  expected: boolean;
}

describe('TodoImportOfferPolicy', () => {
  describe('shouldAskTodoRecord', () => {
    const cases: PolicyCase[] = [
      { scenario: '권한을 아직 묻지 않았으면 묻는다', offer: NEW_ACCOUNT, expected: true },
      {
        scenario: '이미 허용했어도 묻는다',
        offer: { ...NEW_ACCOUNT, calendarAccess: 'granted' },
        expected: true,
      },
      {
        scenario: '오늘 할 일이 보이면 이미 할 일이 있어 묻지 않는다',
        offer: { ...NEW_ACCOUNT, hasTodayTodo: true },
        expected: false,
      },
      {
        scenario: '사용자가 닫았으면 묻지 않는다',
        offer: { ...NEW_ACCOUNT, closedReason: 'dismissed' },
        expected: false,
      },
      {
        scenario: '할 일이 있는 계정으로 남겼으면 다시 묻지 않는다',
        offer: { ...NEW_ACCOUNT, closedReason: 'hasTodo' },
        expected: false,
      },
      {
        scenario: '설정에서만 켤 수 있게 거절했으면 묻지 않는다',
        offer: { ...NEW_ACCOUNT, calendarAccess: 'settings' },
        expected: false,
      },
    ];

    it.each(cases)('$scenario', ({ offer, expected }) => {
      // When
      const shouldAsk = TodoImportOfferPolicy.shouldAskTodoRecord(offer);

      // Then
      expect(shouldAsk).toBe(expected);
    });
  });

  describe('isOffered', () => {
    const cases: PolicyCase[] = [
      { scenario: '서버 기록에 할 일이 없으면 권한다', offer: NEW_ACCOUNT, expected: true },
      {
        scenario: '서버 기록에 할 일이 있으면 권하지 않는다',
        offer: { ...NEW_ACCOUNT, hasTodoRecord: true },
        expected: false,
      },
      {
        scenario: '서버 기록을 아직 모르면 권하지 않는다',
        offer: { ...NEW_ACCOUNT, hasTodoRecord: null },
        expected: false,
      },
      {
        scenario: '닫은 계정은 할 일이 없어도 권하지 않는다',
        offer: { ...NEW_ACCOUNT, closedReason: 'dismissed' },
        expected: false,
      },
      {
        scenario: '오늘 할 일이 보이면 예전 기록이 비어 있어도 권하지 않는다',
        offer: { ...NEW_ACCOUNT, hasTodayTodo: true },
        expected: false,
      },
    ];

    it.each(cases)('$scenario', ({ offer, expected }) => {
      // When
      const isOffered = TodoImportOfferPolicy.isOffered(offer);

      // Then
      expect(isOffered).toBe(expected);
    });
  });

  describe('shouldRememberHasTodo', () => {
    const cases: PolicyCase[] = [
      {
        scenario: '서버가 할 일이 있다고 답하면 남긴다',
        offer: { ...NEW_ACCOUNT, hasTodoRecord: true },
        expected: true,
      },
      {
        scenario:
          '오늘 목록에 줄이 보여도 서버 답이 없으면 남기지 않는다(낙관적 줄은 되돌아갈 수 있다)',
        offer: { ...NEW_ACCOUNT, hasTodayTodo: true, hasTodoRecord: null },
        expected: false,
      },
      {
        scenario: '서버가 할 일이 없다고 답하면 남기지 않는다',
        offer: NEW_ACCOUNT,
        expected: false,
      },
      {
        scenario: '이미 닫은 이유가 있으면 덮어쓰지 않는다',
        offer: { ...NEW_ACCOUNT, closedReason: 'dismissed', hasTodoRecord: true },
        expected: false,
      },
    ];

    it.each(cases)('$scenario', ({ offer, expected }) => {
      // When
      const shouldRemember = TodoImportOfferPolicy.shouldRememberHasTodo(offer);

      // Then
      expect(shouldRemember).toBe(expected);
    });
  });
});
