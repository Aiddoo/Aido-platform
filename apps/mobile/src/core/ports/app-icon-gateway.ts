export interface AppIconGateway {
  isAvailable(): boolean;
  getCurrentIcon(): Promise<string | null>;
  changeIcon(name: string | null): Promise<string | null>;
  /** 앱을 그리기 전에 네이티브에 지금 아이콘을 한 번 묻는다. 묻지 못해도 reject하지 않는다 */
  loadMainActivityState(): Promise<void>;
  /**
   * 기본이 아닌 아이콘을 골라 Android `MainActivity` 컴포넌트가 꺼졌거나 앱을 떠나면 꺼지는지. iOS는 늘 false다.
   * 참이면 네이티브 야간 모드를 기기와 다르게 바꿀 때 Activity가 끝없이 다시 만들어진다
   */
  isMainActivityDisabled(): boolean;
  subscribeMainActivityState(listener: () => void): () => void;
}
