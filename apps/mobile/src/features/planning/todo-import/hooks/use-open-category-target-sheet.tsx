import { useEntitlementGate } from '@src/features/billing/subscription/hooks/use-entitlement-gate';
import { useGetEntitlementsQueryOptions } from '@src/features/billing/subscription/queries/entitlement.queries';
import { QueryErrorBoundary, useOpenKeyboardSheet } from '@src/shared/ui';
import { usePrefetchQuery } from '@tanstack/react-query';
import { Suspense } from 'react';

import {
  CategoryTargetBottomSheet,
  type CategoryTargetBottomSheetProps,
} from '../components/category-target-bottom-sheet';

type OpenCategoryTargetSheetOptions = Omit<
  CategoryTargetBottomSheetProps,
  'isOpen' | 'onOpenChange' | 'onLockedPress'
>;

/** 새 카테고리 이름·색은 같은 시트 안에서 받아, 내려가는 시트 위에 다른 시트를 띄워 얼지 않게 한다 */
export function useOpenCategoryTargetSheet(): (options: OpenCategoryTargetSheetOptions) => void {
  const openKeyboardSheet = useOpenKeyboardSheet();

  // 넣을 곳 시트가 기다리지 않고 바로 올라오도록 시트가 읽을 요금제(새 카테고리 자리)를 미리 받아 둔다
  usePrefetchQuery(useGetEntitlementsQueryOptions());

  // 요금제 안내는 시트가 아니라 이 단계가 띄워, 넣을 곳 시트가 지워진 뒤에도 남는다
  const categoryGate = useEntitlementGate('TODO_CATEGORY', { surface: 'todo_import' });

  return (options) => {
    let isLockedPressed = false;
    openKeyboardSheet(({ isOpen, onOpenChange, close }) => {
      // 시트가 다 내려간 뒤 안내를 띄워 토스트가 시트 뒤에 가리거나 내려가는 시트 위에 안내 시트가 겹치지 않는다
      const handleOpenChange = (nextIsOpen: boolean) => {
        onOpenChange(nextIsOpen);
        if (!nextIsOpen && isLockedPressed) {
          isLockedPressed = false;
          categoryGate.promptLimit();
        }
      };
      const handleChange: CategoryTargetBottomSheetProps['onChange'] = (target) => {
        options.onChange(target);
        close();
      };
      const handleLocked = () => {
        isLockedPressed = true;
        close();
      };

      return (
        <QueryErrorBoundary
          fallback={(props) => (
            <CategoryTargetBottomSheet.Error
              {...props}
              isOpen={isOpen}
              onOpenChange={onOpenChange}
            />
          )}
        >
          {/* 카테고리는 여는 칸이, 요금제는 위에서 이미 받아 둔 캐시라 기다리지 않고 바로 올라온다 */}
          <Suspense fallback={null}>
            <CategoryTargetBottomSheet
              {...options}
              isOpen={isOpen}
              onOpenChange={handleOpenChange}
              onChange={handleChange}
              onLockedPress={handleLocked}
            />
          </Suspense>
        </QueryErrorBoundary>
      );
    });
  };
}
