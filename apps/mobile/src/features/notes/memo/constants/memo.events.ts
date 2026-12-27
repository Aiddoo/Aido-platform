declare module '@src/shared/analytics/event-map' {
  interface AppEventMap {
    /** 메모를 글 파일로 만들어 공유 창을 열었다. 실제로 보냈는지는 운영체제가 알려 주지 않는다 */
    memo_export_opened: { memo_count: number };
  }
}
