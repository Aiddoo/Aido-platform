import { getLinkingURL } from 'expo-linking';

/** 기기가 마지막으로 받은 주소. Provider 밖(`+native-intent`)에서도 기다리지 않고 읽는다 */
export function findReceivedUrl(): string | null {
  return getLinkingURL();
}
