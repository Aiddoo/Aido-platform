import { StyleSheet } from 'react-native';

export const SHEET_RADIUS = 32;
export const SHEET_CONTENT_PADDING = 20;
const SHEET_FOOTER_PADDING_TOP = 12;
// iOS 26은 100pt 이하 시트를 떠 있는 시트로 다뤄 홈 바 높이를 뺀다. 내용이 한 줄이면 키보드 위에서 그만큼 모자라 footer가 내용을 덮는다
// iPhone Duo는 경계가 조금 더 높아 52로는 모자라고 56부터 맞는다
const SHEET_BODY_MIN_HEIGHT_WITH_FOOTER = 60;

export const SHARED_SHEET_STYLES = StyleSheet.create({
  // 위 여백은 HeroUI `BottomSheet.Content`가 플랫폼 손잡이에 맞춰 준다(Android는 손잡이가 내용 위에 그려진다)
  container: { paddingHorizontal: 0, paddingBottom: 0 },
  body: {
    paddingHorizontal: SHEET_CONTENT_PADDING,
    paddingBottom: SHEET_CONTENT_PADDING,
  },
  bodyWithFooter: { minHeight: SHEET_BODY_MIN_HEIGHT_WITH_FOOTER },
  footer: {
    paddingTop: SHEET_FOOTER_PADDING_TOP,
    paddingHorizontal: SHEET_CONTENT_PADDING,
    paddingBottom: SHEET_CONTENT_PADDING,
  },
});
