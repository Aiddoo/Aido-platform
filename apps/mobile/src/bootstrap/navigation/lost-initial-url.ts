import { findReceivedUrl } from '@src/shared/infra/linking/find-received-url';

/** `aido://`·`aido:///`·`/`처럼 화면을 가리키지 않는 주소 */
const ROOT_URL = /^([a-z][a-z\d+.-]*:\/\/)?\/*$/i;

/**
 * Expo Router는 Android에서 앱을 연 주소를 150ms만 기다리고, 늦으면 주소 없이 연 것으로 알린다. 그때 기기가 받아 둔 주소로 되살린다.
 * 고쳐지면 지운다: https://github.com/expo/expo/issues/53333
 * 받아 둔 주소는 앱을 아이콘으로 다시 열어도 남아 있어, 켜진 앱에 들어온 주소까지 모두 지나가게 하고 한 번 쓴 주소는 다시 쓰지 않는다
 */
export function createInitialUrlRestorer() {
  let usedUrl: string | null = null;

  return (url: string): string => {
    const receivedUrl = findReceivedUrl();
    const isLost = receivedUrl != null && receivedUrl !== usedUrl && ROOT_URL.test(url);
    usedUrl = receivedUrl;

    return isLost ? receivedUrl : url;
  };
}
