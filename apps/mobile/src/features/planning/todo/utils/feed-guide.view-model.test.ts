import { type BottomFeedGuide, getBottomFeedGuide, getTopFeedGuide } from './feed-guide.view-model';

describe('getTopFeedGuide', () => {
  it.each([
    {
      name: '둘 다 있으면 어제 남은 할 일이 먼저다',
      hasCarryOverTodos: true,
      isActivationVisible: true,
      expected: 'carryOver',
    },
    {
      name: '어제 남은 할 일만 있으면 그 카드다',
      hasCarryOverTodos: true,
      isActivationVisible: false,
      expected: 'carryOver',
    },
    {
      name: '처음 쓰는 사람에게는 시작 체크리스트다',
      hasCarryOverTodos: false,
      isActivationVisible: true,
      expected: 'activation',
    },
    {
      name: '권할 것이 없으면 자리를 비운다',
      hasCarryOverTodos: false,
      isActivationVisible: false,
      expected: null,
    },
  ])('$name', ({ hasCarryOverTodos, isActivationVisible, expected }) => {
    // When
    const guide = getTopFeedGuide({ hasCarryOverTodos, isActivationVisible });

    // Then
    expect(guide).toBe(expected);
  });
});

describe('getBottomFeedGuide', () => {
  const NOTHING_OFFERED: Record<BottomFeedGuide, boolean | null> = {
    memoExport: false,
    pushPermission: false,
    todoImport: false,
    invite: false,
    whatsNew: false,
  };

  it.each<{
    name: string;
    isOffered: Partial<typeof NOTHING_OFFERED>;
    expected: BottomFeedGuide | null;
  }>([
    {
      name: '모두 권할 수 있으면 메모 내보내기가 먼저다',
      isOffered: {
        memoExport: true,
        pushPermission: true,
        todoImport: true,
        invite: true,
        whatsNew: true,
      },
      expected: 'memoExport',
    },
    {
      name: '메모가 없으면 알림 켜기다',
      isOffered: { pushPermission: true, todoImport: true, invite: true, whatsNew: true },
      expected: 'pushPermission',
    },
    {
      name: '알림이 켜져 있으면 캘린더 가져오기다',
      isOffered: { todoImport: true, invite: true, whatsNew: true },
      expected: 'todoImport',
    },
    {
      name: '할 일이 있는 계정이면 친구 초대다',
      isOffered: { invite: true, whatsNew: true },
      expected: 'invite',
    },
    {
      name: '마지막 차례는 새 기능 다시 보기다',
      isOffered: { whatsNew: true },
      expected: 'whatsNew',
    },
    {
      name: '앞 차례를 정하는 동안에는 뒤의 안내를 띄우지 않는다',
      isOffered: { memoExport: null, whatsNew: true },
      expected: null,
    },
    {
      name: '뒤 차례를 정하는 동안에도 앞의 안내는 띄운다',
      isOffered: { pushPermission: true, todoImport: null, invite: null },
      expected: 'pushPermission',
    },
    { name: '권할 것이 없으면 자리를 비운다', isOffered: {}, expected: null },
  ])('$name', ({ isOffered, expected }) => {
    // When
    const guide = getBottomFeedGuide({ ...NOTHING_OFFERED, ...isOffered });

    // Then
    expect(guide).toBe(expected);
  });
});
