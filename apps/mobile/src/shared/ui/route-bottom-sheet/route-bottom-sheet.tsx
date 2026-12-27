import { useTranslation } from '@src/shared/i18n';
import type { Href } from 'expo-router';
import { type ComponentProps, type ReactNode, Suspense } from 'react';

import { BottomSheet } from '../bottom-sheet/bottom-sheet';
import type { SheetRouteExit } from '../bottom-sheet/sheet-route';
import { useSheetRoute } from '../bottom-sheet/use-sheet-route';
import { Button } from '../button/button';
import { QueryErrorActions, useRetryPress } from '../query-error-boundary/query-error-actions';
import { QueryErrorBoundary } from '../query-error-boundary/query-error-boundary';
import { QueryErrorFallback } from '../query-error-boundary/query-error-fallback';
import { QueryErrorGroup, useQueryErrorGroup } from '../query-error-boundary/query-error-group';

interface RouteSheet {
  isOpen: boolean;
  /** 닫기 애니메이션 뒤 route를 떠난다. 기본은 뒤로, 다음 시트·화면이면 `replace`다 */
  close: (next?: SheetRouteExit) => void;
  /** 애니메이션 없이 바로 떠난다(구독 화면 이동) */
  exit: (next?: SheetRouteExit) => void;
}

interface RouteSheetProps {
  /** 딥링크로 바로 열려 돌아갈 화면이 없을 때 바꿀 화면 */
  fallbackHref: Href;
  /** 대상을 읽는 동안 내용 자리. `.Loading`을 넘긴다 */
  loading: ReactNode;
  children: (sheet: RouteSheet) => ReactNode;
  /** 주 버튼 자리. 내용을 불러오지 못한 동안에는 다시 시도가 대신 들어간다 */
  footer?: (sheet: RouteSheet) => ReactNode;
}

interface RouteBottomSheetProps
  extends
    Omit<ComponentProps<typeof BottomSheet>, 'children' | 'footer' | 'isOpen' | 'onOpenChange'>,
    RouteSheetProps {}

/** 대상이 있는 시트 route의 껍데기. 대상은 내용이 route 훅으로 읽고, 실패하면 시트를 닫은 뒤 문의 화면으로 바꾼다 */
export function RouteBottomSheet({
  fallbackHref,
  loading,
  children,
  footer,
  ...props
}: RouteBottomSheetProps) {
  const sheet = useSheetRoute(fallbackHref);

  return (
    <QueryErrorGroup>
      <BottomSheet
        {...props}
        isOpen={sheet.isOpen}
        onOpenChange={sheet.onOpenChange}
        footer={footer == null ? undefined : <RouteSheetFooter>{footer(sheet)}</RouteSheetFooter>}
      >
        <RouteSheetBoundary sheet={sheet} loading={loading} hasFooter={footer != null}>
          {children}
        </RouteSheetBoundary>
      </BottomSheet>
    </QueryErrorGroup>
  );
}

/** 보여 줄 내용이 없으면 주 버튼도 할 일이 없어, 엄지가 닿는 그 자리에 다시 시도를 둔다 */
function RouteSheetFooter({ children }: { children: ReactNode }) {
  const { t } = useTranslation('common');
  const isFailed = useQueryErrorGroup()?.isMainFailed ?? false;
  const retry = useRetryPress();

  if (!isFailed) {
    return children;
  }
  return (
    <Button variant="tertiary" testID="query-error-retry" onPress={retry}>
      {t('actions.retry')}
    </Button>
  );
}

interface RouteSheetBoundaryProps {
  sheet: RouteSheet;
  loading: ReactNode;
  hasFooter: boolean;
  children: (sheet: RouteSheet) => ReactNode;
}

function RouteSheetBoundary({ sheet, loading, hasFooter, children }: RouteSheetBoundaryProps) {
  const openInquiry = (href: Href) => sheet.close({ type: 'dismiss-to', href });

  return (
    <QueryErrorBoundary
      fallback={({ reset }) => (
        <QueryErrorFallback
          placement="inline"
          reset={reset}
          onInquiry={openInquiry}
          button={hasFooter ? <QueryErrorActions.Inquiry onPress={openInquiry} /> : undefined}
        />
      )}
    >
      <Suspense fallback={loading}>{children(sheet)}</Suspense>
    </QueryErrorBoundary>
  );
}
