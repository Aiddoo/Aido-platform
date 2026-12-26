import { isWorkletFunction } from 'react-native-worklets';

/** 훅이 변수로 받아 넘기는 함수는 Babel plugin이 worklet으로 바꿔 주지 않는다. 표시를 빠뜨리면 UI 스레드에서 앱이 꺼지므로 개발·테스트에서 먼저 멈춘다 */
export function assertWorklets(...functions: readonly unknown[]): void {
  if (__DEV__ && !functions.every((candidate) => isWorkletFunction(candidate))) {
    throw new Error("UI 스레드에서 부르는 함수에 'worklet' 표시가 없습니다.");
  }
}
