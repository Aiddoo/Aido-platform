import * as ExpoLinking from 'expo-linking';

import { createInitialUrlRestorer } from './lost-initial-url';

const FRIENDS_URL = 'aido://friends';

function stubReceivedUrl(url: string | null) {
  jest.mocked(ExpoLinking.getLinkingURL).mockReturnValue(url);
}

describe('createInitialUrlRestorer', () => {
  afterEach(() => {
    stubReceivedUrl(null);
  });

  it.each(['aido:///', 'aido://', '/', ''])(
    '주소를 놓치고 %j로 시작하면 기기가 받은 주소를 돌려준다',
    (rootUrl) => {
      // Given
      stubReceivedUrl(FRIENDS_URL);

      // When
      const url = createInitialUrlRestorer()(rootUrl);

      // Then
      expect(url).toBe(FRIENDS_URL);
    },
  );

  it('주소를 받았거나 아이콘으로 열었으면 그대로 둔다', () => {
    // Given
    const restore = createInitialUrlRestorer();

    // When
    stubReceivedUrl(null);
    const openedByIcon = restore('aido:///');
    stubReceivedUrl('aido://reports');
    const received = restore('aido://reports');

    // Then
    expect(openedByIcon).toBe('aido:///');
    expect(received).toBe('aido://reports');
  });

  it('한 번 연 주소는 앱을 아이콘으로 다시 열 때 또 열지 않는다', () => {
    // Given
    stubReceivedUrl(FRIENDS_URL);
    const restore = createInitialUrlRestorer();
    restore('aido:///');

    // When
    const reopened = restore('aido:///');

    // Then
    expect(reopened).toBe('aido:///');
  });
});
