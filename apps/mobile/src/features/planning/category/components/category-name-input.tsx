import { useAppWindow } from '@src/shared/hooks/use-app-window';
import { useTranslation } from '@src/shared/i18n';
import { resolveValidationMessage } from '@src/shared/i18n/validation-message';
import { Box, Flex, Input, isShortWindow } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import type { ComponentProps } from 'react';
import type { FieldError } from 'react-hook-form';

import { CategoryIcon } from './category-icon';

interface CategoryNameInputProps extends Omit<
  ComponentProps<typeof Input>,
  'label' | 'placeholder' | 'returnKeyType'
> {
  /** 저장하면 보일 그림과 색. 없으면 이름 칸만 그린다 */
  preview?: Pick<ComponentProps<typeof CategoryIcon>, 'icon' | 'color'>;
}

export function CategoryNameInput({ preview, ...props }: CategoryNameInputProps) {
  const { t } = useTranslation('todo');
  // 낮은 창은 키보드 위에 그림과 색까지 보이게 미리보기를 이름 옆으로 옮긴다
  const isBeside = isShortWindow(useAppWindow());

  return (
    <Flex direction={isBeside ? 'row' : 'column'} gap={10}>
      {preview != null && (
        <Box className={cn('items-center', isBeside && 'h-13 justify-center')}>
          <CategoryIcon {...preview} size={isBeside ? 'md' : 'lg'} />
        </Box>
      )}
      <Box className={cn(isBeside && 'flex-1')}>
        <Input
          accessibilityLabel={t('category.nameLabel')}
          placeholder={t('category.namePlaceholder')}
          returnKeyType="done"
          textAlign="center"
          {...props}
        />
      </Box>
    </Flex>
  );
}

// 스키마의 message는 서버 문구라 쓰지 않고 오류 종류로 고른다
export function getCategoryNameErrorMessage(error: FieldError | undefined) {
  return resolveValidationMessage(error, {
    default: 'categoryName.required',
    byType: { too_big: 'categoryName.tooLong', duplicateName: 'categoryName.duplicate' },
  });
}
