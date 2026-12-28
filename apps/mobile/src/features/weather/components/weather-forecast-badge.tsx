import { useFontScaledSize } from '@src/shared/hooks/use-font-scaled-size';
import { HStack, Text } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';
import { PressableFeedback } from 'heroui-native';

import type { WeatherEntryButton } from '../hooks/use-weather-entry-button';
import { formatDegrees } from '../utils/weather-temperature.view-model';
import { WeatherIcon } from './weather-icon';

// 날씨 카드가 아니라 피드 머리 도구 막대에 있어 앱 기본 비율(useFontScaledSize)로 키운다
const BADGE_ICON_SIZE = 20;
/** 받는 동안 기온 자리를 잡는 두 자리 수. 보이지 않는다 */
const PLACEHOLDER_TEMPERATURE = 20;

interface WeatherForecastBadgeProps {
  weather: WeatherEntryButton;
  /** 좁은 화면과 큰 글자에서 헤더의 남은 할 일이 잘리지 않게 기온을 뺀다 */
  isTemperatureHidden?: boolean;
}

/** 주황 머리 위라 흰색이다. 받는 동안에도 그림이 있고 기온만 뒤이어 나타나, 버튼이 사라지거나 옆으로 밀리지 않는다 */
export function WeatherForecastBadge({
  weather,
  isTemperatureHidden = false,
}: WeatherForecastBadgeProps) {
  const { condition, isDaylight, temperature, isPending, ...button } = weather;
  const fontScaledSize = useFontScaledSize();
  const iconSize = fontScaledSize(BADGE_ICON_SIZE);
  const hasTemperatureSlot = !isTemperatureHidden && (temperature != null || isPending);

  return (
    <PressableFeedback
      {...button}
      accessibilityRole="button"
      className={cn(
        'min-h-11 min-w-16 items-end justify-center',
        isTemperatureHidden && 'min-w-11',
      )}
    >
      <HStack align="center" gap={6} className="px-1">
        <WeatherIcon
          condition={condition}
          isDaylight={isDaylight}
          width={iconSize}
          height={iconSize}
          variant="mono"
          colorClassName="text-on-sky"
        />
        {hasTemperatureSlot && (
          <Text
            size="b2"
            weight="bold"
            color="onSky"
            className={cn('tabular-nums', temperature == null && 'opacity-0')}
          >
            {formatDegrees(temperature ?? PLACEHOLDER_TEMPERATURE)}
          </Text>
        )}
      </HStack>
    </PressableFeedback>
  );
}
