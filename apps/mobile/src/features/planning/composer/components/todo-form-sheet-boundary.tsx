import {
  BottomSheet,
  QueryErrorBoundary,
  QueryErrorFallback,
  type QueryErrorFallbackProps,
  useSheetRoute,
} from '@src/shared/ui';
import { type PropsWithChildren, Suspense } from 'react';

/** 폼이 시트와 `footer`를 함께 그려 경계가 시트 밖에 있다. 읽은 값이 폼 기본값을 정하므로 읽는 동안에는 시트를 띄우지 않는다 */
export function TodoFormSheetBoundary({ children }: PropsWithChildren) {
  return (
    <QueryErrorBoundary fallback={TodoFormSheetBoundary.Error}>
      <Suspense fallback={null}>{children}</Suspense>
    </QueryErrorBoundary>
  );
}

function TodoFormSheetBoundaryError({ reset }: QueryErrorFallbackProps) {
  const sheet = useSheetRoute('/feed');

  return (
    <BottomSheet isOpen={sheet.isOpen} onOpenChange={sheet.onOpenChange}>
      <QueryErrorFallback
        reset={reset}
        illustrationSize="block"
        onInquiry={(href) => sheet.close({ type: 'dismiss-to', href })}
      />
    </BottomSheet>
  );
}
TodoFormSheetBoundary.Error = TodoFormSheetBoundaryError;
