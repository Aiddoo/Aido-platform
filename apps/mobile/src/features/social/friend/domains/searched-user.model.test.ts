import { createSearchedUser } from '../__tests__/friend.fixtures';
import { SearchedUserPolicy } from './searched-user.model';

describe('SearchedUserPolicy', () => {
  describe('getRequestState', () => {
    it.each([
      { isFriend: true, isRequestPending: false, expected: 'friend' },
      { isFriend: true, isRequestPending: true, expected: 'friend' },
      { isFriend: false, isRequestPending: true, expected: 'pending' },
      { isFriend: false, isRequestPending: false, expected: 'none' },
    ] as const)(
      '친구 $isFriend, 요청 대기 $isRequestPending이면 $expected로 본다',
      ({ expected, isFriend, isRequestPending }) => {
        // Given
        const user = createSearchedUser({ isFriend, isRequestPending });

        // When
        const state = SearchedUserPolicy.getRequestState(user);

        // Then
        expect(state).toBe(expected);
      },
    );
  });
});
