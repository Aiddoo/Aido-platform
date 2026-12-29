import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import { SearchField as HeroSearchField } from 'heroui-native';
import { type ComponentProps, useRef } from 'react';

import { SearchIcon } from '../icon/icons';
import { FIELD_COLOR_PROPS } from '../input/field-color-props';
import { type FocusedFieldNode, useReportFocusedField } from '../input/focused-field';

const SEARCH_ICON_SIZE = 18;

interface SearchFieldProps extends Omit<
  ComponentProps<typeof HeroSearchField.Input>,
  | 'variant'
  | 'className'
  | 'allowFontScaling'
  | 'accessibilityLabel'
  | 'onChange'
  | 'onSubmitEditing'
  | 'placeholder'
> {
  value: string;
  onChange: (value: string) => void;
  /** 읽기 도구도 입력칸 이름으로 읽는다 */
  placeholder: string;
  onSubmit?: ((value: string) => void) | undefined;
}

/** heroui `SearchField`에 앱 글꼴 단계·한국어 읽기 이름·키보드 시트 보고를 더한다 */
export function SearchField({
  value,
  onChange,
  placeholder,
  onSubmit,
  onFocus,
  onBlur,
  ...props
}: SearchFieldProps) {
  const { t } = useTranslation('common');
  const fontScaledSize = useFontScaledSize();
  const fieldRef = useRef<FocusedFieldNode | null>(null);
  const reportFocusedField = useReportFocusedField(fieldRef);

  return (
    <HeroSearchField ref={fieldRef} value={value} onChange={onChange}>
      <HeroSearchField.Group>
        <HeroSearchField.SearchIcon>
          <SearchIcon
            width={fontScaledSize(SEARCH_ICON_SIZE)}
            height={fontScaledSize(SEARCH_ICON_SIZE)}
            colorClassName="text-foreground"
          />
        </HeroSearchField.SearchIcon>
        <HeroSearchField.Input
          // primary는 iOS 그림자와 Android elevation을 붙인다
          variant="secondary"
          // 초점 표시는 다른 칸처럼 테두리 색 하나다. heroui가 iOS에 두르는 바깥선은 지운다
          className="bg-field font-medium text-(length:--text-b3) text-foreground focus:border-accent ios:focus:outline-transparent android:border-field-border"
          {...FIELD_COLOR_PROPS}
          allowFontScaling={false}
          placeholder={placeholder}
          accessibilityLabel={placeholder}
          autoCapitalize="none"
          onSubmitEditing={() => onSubmit?.(value)}
          onFocus={(event) => {
            reportFocusedField(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            reportFocusedField(false);
            onBlur?.(event);
          }}
          {...props}
        />
        <HeroSearchField.ClearButton accessibilityLabel={t('actions.clearSearch')} />
      </HeroSearchField.Group>
    </HeroSearchField>
  );
}
