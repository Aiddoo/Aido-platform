import { AsyncLocalStorage } from "node:async_hooks";

// 단건 실행에서만 신호를 공유한다. 묶음 처리기는 각 작업의 신호를 따로 확인한다.
const jobSignal = new AsyncLocalStorage<AbortSignal>();

export function withJobSignal<T>(signal: AbortSignal, run: () => Promise<T>): Promise<T> {
  return jobSignal.run(signal, run);
}

export function currentJobSignal(): AbortSignal | undefined {
  return jobSignal.getStore();
}
