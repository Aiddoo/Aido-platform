import { useTranslation } from '@src/shared/i18n';
import { useFontScale } from '@src/shared/providers/font-scale-provider';
import { cn } from '@src/shared/utils/cn';
import { SearchField as HeroSearchField } from 'heroui-native';
import { useRef } from 'react';

import { type FocusedFieldNode, useReportFocusedField } from '../input/focused-field';
import { INPUT_FONT_SIZE_CLASSES } from '../text/text.variants';

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  /** 읽기 도구도 입력칸 이름으로 읽는다 */
  placeholder: string;
  onSubmit?: (value: string) => void;
  autoFocus?: boolean;
  testID?: string;
}

/** heroui `SearchField`에 앱 글꼴 단계·한국어 읽기 이름·키보드 시트 보고를 더한다 */
export function SearchField({
  value,
  onChange,
  placeholder,
  onSubmit,
  autoFocus,
  testID,
}: SearchFieldProps) {
  const { t } = useTranslation('common');
  const { resolveSize } = useFontScale();
  const fieldRef = useRef<FocusedFieldNode | null>(null);
  const reportFocusedField = useReportFocusedField(fieldRef);

  return (
    <HeroSearchField ref={fieldRef} value={value} onChange={onChange}>
      <HeroSearchField.Group>
        <HeroSearchField.SearchIcon />
        <HeroSearchField.Input
          variant="secondary"
          className={cn('text-gray-8', INPUT_FONT_SIZE_CLASSES[resolveSize('b3')])}
          allowFontScaling={false}
          placeholder={placeholder}
          accessibilityLabel={placeholder}
          autoCapitalize="none"
          autoFocus={autoFocus}
          onSubmitEditing={() => onSubmit?.(value)}
          onFocus={() => reportFocusedField(true)}
          onBlur={() => reportFocusedField(false)}
          testID={testID}
        />
        <HeroSearchField.ClearButton accessibilityLabel={t('actions.clearSearch')} />
      </HeroSearchField.Group>
    </HeroSearchField>
  );
}
