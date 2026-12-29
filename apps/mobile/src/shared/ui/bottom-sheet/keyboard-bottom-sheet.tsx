import { BottomSheet as HeroBottomSheet } from 'heroui-native';
import { type ComponentRef, type ReactNode, useLayoutEffect, useRef } from 'react';
import { ScrollView, type ScrollViewInstance, View } from 'react-native';
import { useKeyboardContext } from 'react-native-keyboard-controller';

import { SHARED_SHEET_STYLES } from './bottom-sheet.constants';
import { SheetScreenPositionProvider } from './sheet-screen-position';
import { useIpadShortcutBarInset } from './use-ipad-shortcut-bar-inset';
import { useSheetOpenStart } from './use-sheet-open-start';
import { type SheetPresentationOptions, useSheetPresentation } from './use-sheet-presentation';
import { useSheetRailInset } from './use-sheet-rail-inset';
import { useSheetSurface } from './use-sheet-surface';

interface KeyboardBottomSheetProps extends Pick<
  SheetPresentationOptions,
  'isOpen' | 'onCloseStart'
> {
  onOpenChange: (isOpen: boolean) => void;
  /**
   * 시트가 올라오기 시작할 때. 열리면서 키보드를 올릴 입력은 `autoFocus` 대신 여기서 포커스한다.
   * 키보드가 먼저 올라오면 footer가 홈 바만큼 떠서 내용을 덮을 수 있다(`useSheetOpenStart`)
   */
  onOpenStart?: () => void;
  children: ReactNode;
  /** 키보드에 가려도 보여야 하는 주 동작 버튼. 할 일 작성 창은 칩 줄도 버튼과 한 줄이라 함께 둔다 */
  footer?: ReactNode;
}

/** 포커스한 입력이 오류 문구 한 줄까지 키보드·footer 위에 보이는 간격 */
const FOCUSED_INPUT_KEYBOARD_GAP = 24;

/** 키보드 컨트롤러는 전역이라 마지막으로 닫히는 시트만 다시 켠다 */
let openSheetCount = 0;

// keyboardShouldPersistTaps가 'always'인 것은 키보드가 떠 있을 때 첫 탭이 키보드를 내리는 데 먹혀 버튼을 두 번 눌러야 하기 때문이다
export function KeyboardBottomSheet({
  isOpen,
  onOpenChange,
  onOpenStart,
  onCloseStart,
  children,
  footer,
}: KeyboardBottomSheetProps) {
  const { setEnabled } = useKeyboardContext();
  const scrollableRef = useRef<ScrollViewInstance>(null);
  const contentRef = useRef<ComponentRef<typeof View>>(null);
  const { sheetRef, isPresented, ...presentation } = useSheetPresentation({
    isOpen,
    onOpenChange,
    onCloseStart,
  });
  const { footerNativeID, onWillPresent } = useSheetOpenStart(onOpenStart);
  const surface = useSheetSurface();
  const railInset = useSheetRailInset();
  const shortcutBarInset = useIpadShortcutBarInset();

  // 시트가 키보드를 네이티브로 따라가므로 화면용 키보드 컨트롤러가 같은 insets를 함께 다루지 않게 끈다
  useLayoutEffect(() => {
    if (!isOpen) {
      return;
    }
    openSheetCount += 1;
    setEnabled(false);
    return () => {
      openSheetCount -= 1;
      if (openSheetCount === 0) {
        setEnabled(true);
      }
    };
  }, [isOpen, setEnabled]);

  return (
    <HeroBottomSheet
      {...surface}
      {...presentation}
      ref={sheetRef}
      onWillPresent={onWillPresent}
      scrollableRef={scrollableRef}
      scrollableOptions={{ keyboardScrollOffset: FOCUSED_INPUT_KEYBOARD_GAP }}
      footerOptions={{ position: 'absolute' }}
    >
      <HeroBottomSheet.Content
        ref={contentRef}
        style={SHARED_SHEET_STYLES.container}
        onLayout={railInset.onContentLayout}
      >
        <SheetScreenPositionProvider originRef={contentRef} isPresented={isPresented}>
          <ScrollView
            ref={scrollableRef}
            contentContainerStyle={[
              SHARED_SHEET_STYLES.body,
              footer != null && SHARED_SHEET_STYLES.bodyWithFooter,
              railInset.bodyStyle,
            ]}
            keyboardShouldPersistTaps="always"
            bounces={false}
          >
            {children}
          </ScrollView>
        </SheetScreenPositionProvider>
        {footer != null && (
          <HeroBottomSheet.Footer
            isSticky
            nativeID={footerNativeID}
            onLayout={railInset.onFooterLayout}
            style={[SHARED_SHEET_STYLES.footer, { backgroundColor: surface.backgroundColor }]}
          >
            <SheetScreenPositionProvider originRef={contentRef} isPresented={isPresented}>
              {footer}
            </SheetScreenPositionProvider>
            {shortcutBarInset > 0 && <View style={{ height: shortcutBarInset }} />}
          </HeroBottomSheet.Footer>
        )}
      </HeroBottomSheet.Content>
    </HeroBottomSheet>
  );
}
