import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { useTranslation } from '@src/shared/i18n';
import {
  ArrowLeftIcon,
  Box,
  CloseIcon,
  HStack,
  IconButton,
  Text,
  TextSkeleton,
} from '@src/shared/ui';
import { PressableFeedback } from 'heroui-native';

interface PickerTitleProps {
  title: string;
  onCancel: () => void;
  /** 한 단계 들어온 고르기. 닫지 않고 앞 단계로 돌아가므로 화살표를 그린다 */
  isNested?: boolean;
}

/** 누르면 바로 정해지는 고르기는 확인이 없다 */
type PickerConfirmProps =
  | { onConfirm: () => void; isConfirmDisabled?: boolean }
  | { onConfirm?: undefined; isConfirmDisabled?: undefined };

type PickerTitleBarProps = PickerTitleProps & PickerConfirmProps;

/** 고르기 시트의 머리. 왼쪽은 고르지 않고 나가기, 오른쪽은 고른 값 정하기다 */
export function PickerTitleBar({
  title,
  onCancel,
  onConfirm,
  isConfirmDisabled = false,
  isNested = false,
}: PickerTitleBarProps) {
  const fontScaledSize = useFontScaledSize();
  const { t } = useTranslation('common');
  const LeaveIcon = isNested ? ArrowLeftIcon : CloseIcon;

  return (
    <HStack align="center">
      <Box className="flex-1 items-start">
        <IconButton
          accessibilityLabel={t(isNested ? 'actions.back' : 'actions.close')}
          icon={
            <LeaveIcon
              width={fontScaledSize(20)}
              height={fontScaledSize(20)}
              colorClassName="text-foreground"
            />
          }
          onPress={onCancel}
        />
      </Box>
      <Text size="b1" weight="bold" accessibilityRole="header">
        {title}
      </Text>
      <Box className="flex-1 items-end">
        {onConfirm != null && (
          <PressableFeedback
            accessibilityRole="button"
            onPress={onConfirm}
            isDisabled={isConfirmDisabled}
            className="min-h-11 min-w-11 items-center justify-center px-2"
          >
            <Text size="b2" weight="bold" color={isConfirmDisabled ? 'muted' : 'accent'}>
              {t('actions.confirm')}
            </Text>
          </PressableFeedback>
        )}
      </Box>
    </HStack>
  );
}

/** 닫기 버튼과 같은 높이라 머리가 나타나도 아래가 밀리지 않는다 */
function PickerTitleBarLoading() {
  return (
    <HStack align="center" justify="center" className="min-h-11">
      <TextSkeleton size="b1" className="w-24" />
    </HStack>
  );
}
PickerTitleBar.Loading = PickerTitleBarLoading;
