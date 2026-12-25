import { act } from '@testing-library/react-native';
import { BackHandler } from 'react-native';

type BackListener = Parameters<typeof BackHandler.addEventListener>[1];

interface AndroidBack {
  /** 마지막 구독이 처리했는지를 돌려준다. 구독이 없으면 undefined다 */
  press: () => Promise<ReturnType<BackListener> | undefined>;
  subscribe: jest.SpiedFunction<typeof BackHandler.addEventListener>;
  remove: jest.Mock;
}

/** 화면을 그리기 전에 불러 구독을 모은다. spy는 설정의 restoreMocks가 되돌린다 */
export function givenAndroidBack(): AndroidBack {
  const listeners = new Set<BackListener>();
  const remove = jest.fn();
  const subscribe = jest
    .spyOn(BackHandler, 'addEventListener')
    .mockImplementation((_, listener) => {
      listeners.add(listener);
      return {
        remove: () => {
          listeners.delete(listener);
          remove();
        },
      };
    });

  return {
    press: async () => {
      let isHandled: ReturnType<BackListener> | undefined;
      await act(async () => {
        isHandled = [...listeners].at(-1)?.({ type: 'hardwareBackPress', timeStamp: 0 });
      });
      return isHandled;
    },
    subscribe,
    remove,
  };
}
