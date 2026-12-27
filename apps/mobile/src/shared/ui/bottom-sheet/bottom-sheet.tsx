import { cn } from '@src/shared/utils/cn';
import { BottomSheet as HeroBottomSheet } from 'heroui-native';
import { type ComponentProps, type ComponentRef, type ReactNode, useRef } from 'react';
import { ScrollView, type ScrollViewInstance, View } from 'react-native';

import { WordWrapText } from '../word-wrap-text/word-wrap-text';
import { SHARED_SHEET_STYLES } from './bottom-sheet.constants';
import { BottomSheetDecoration } from './sheet-decoration';
import { SheetFixedHeaderContext } from './sheet-header-layout';
import { SheetScreenPositionProvider } from './sheet-screen-position';
import { useSheetPresentation } from './use-sheet-presentation';
import { useSheetRailInset } from './use-sheet-rail-inset';
import { useSheetSurface } from './use-sheet-surface';

interface BottomSheetProps {
  isOpen: boolean;
  /** `false`는 닫힘 애니메이션이 끝난 뒤에 와서 route를 바로 떠나도 잘리지 않는다 */
  onOpenChange?: (isOpen: boolean) => void;
  onCloseStart?: () => void;
  /** 아래 시트의 입력에 다시 포커스할 때. 위 시트가 내린 키보드를 여기서 돌린다 */
  onFocusReturn?: () => void;
  children: ReactNode;
  /** 내용이 길어 스크롤돼도 시트 아래에 고정되는 영역. 주 동작 버튼을 둔다. */
  footer?: ReactNode;
  /** 머리글을 고정하고 본문만 스크롤한다. 내용이 `SheetHeaderLayout`을 쓴다 */
  hasFixedHeader?: boolean;
  /** 저장이 도는 동안처럼 답을 잃으면 안 될 때 끈다. 끌기·바깥 누름·뒤로 가기를 함께 막고 `isOpen`으로는 닫힌다 */
  isDismissible?: boolean;
}

export function BottomSheet({
  isOpen,
  onOpenChange,
  onCloseStart,
  onFocusReturn,
  children,
  footer,
  hasFixedHeader = false,
  isDismissible = true,
}: BottomSheetProps) {
  const scrollableRef = useRef<ScrollViewInstance>(null);
  const contentRef = useRef<ComponentRef<typeof View>>(null);
  const { sheetRef, isPresented, ...presentation } = useSheetPresentation({
    isOpen,
    onOpenChange,
    onCloseStart,
    onFocusReturn,
  });
  const surface = useSheetSurface();
  const railInset = useSheetRailInset();

  return (
    <HeroBottomSheet
      {...surface}
      {...presentation}
      ref={sheetRef}
      style={SHARED_SHEET_STYLES.sheet}
      scrollableRef={scrollableRef}
      dismissible={isDismissible}
    >
      <HeroBottomSheet.Content
        ref={contentRef}
        style={SHARED_SHEET_STYLES.container}
        onLayout={railInset.onContentLayout}
      >
        <SheetScreenPositionProvider originRef={contentRef} isPresented={isPresented}>
          {hasFixedHeader ? (
            <SheetFixedHeaderContext value={scrollableRef}>
              <View style={[SHARED_SHEET_STYLES.body, railInset.bodyStyle]}>{children}</View>
            </SheetFixedHeaderContext>
          ) : (
            <ScrollView
              ref={scrollableRef}
              contentContainerStyle={[SHARED_SHEET_STYLES.body, railInset.bodyStyle]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              bounces={false}
            >
              {children}
            </ScrollView>
          )}
        </SheetScreenPositionProvider>
        {footer != null && (
          <HeroBottomSheet.Footer
            isSticky
            onLayout={railInset.onFooterLayout}
            style={[SHARED_SHEET_STYLES.footer, { backgroundColor: surface.backgroundColor }]}
          >
            <SheetScreenPositionProvider originRef={contentRef} isPresented={isPresented}>
              {footer}
            </SheetScreenPositionProvider>
          </HeroBottomSheet.Footer>
        )}
      </HeroBottomSheet.Content>
    </HeroBottomSheet>
  );
}

/** 시트를 열면 화면 읽기가 이 글자를 시트 이름으로 읽는다. 연결은 heroui가 한다 */
function BottomSheetTitle({ className, ...props }: ComponentProps<typeof HeroBottomSheet.Title>) {
  return (
    <HeroBottomSheet.Title
      lineBreakStrategyIOS="hangul-word"
      textBreakStrategy="highQuality"
      {...props}
      className={cn('text-center font-bold text-t3', className)}
    />
  );
}
BottomSheet.Title = BottomSheetTitle;

// heroui Description은 Text 하나라 Android에서 한글이 단어 중간에 끊긴다
function BottomSheetDescription(props: ComponentProps<typeof WordWrapText>) {
  return <WordWrapText size="b3" color="muted" align="center" {...props} />;
}
BottomSheet.Description = BottomSheetDescription;

BottomSheet.Decoration = BottomSheetDecoration;
