import { useMinimumFontScale } from '@src/shared/hooks/use-minimum-font-scale';
import { HStack, Text } from '@src/shared/ui';
import { tv } from '@src/shared/utils/tv';
import { Surface } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';

const weatherCard = tv({
  base: 'grow gap-2 rounded-3xl bg-overlay p-5',
  variants: {
    density: {
      default: '',
      tile: 'gap-0 p-4',
    },
  },
  defaultVariants: { density: 'default' },
});

interface WeatherCardProps extends ComponentProps<typeof Surface> {
  title?: string;
  icon?: ReactNode;
  density?: 'default' | 'tile';
}

/** 날씨 화면의 면. 하늘 위의 색은 `WeatherSkyTheme`이 토큰을 바꿔 정한다 */
export function WeatherCard({
  title,
  icon,
  density,
  className,
  children,
  ...cardProps
}: WeatherCardProps) {
  const minimumFontScale = useMinimumFontScale('b4');

  return (
    <Surface className={weatherCard({ density, className })} {...cardProps}>
      {title != null && (
        <HStack gap={6} align="center" accessibilityRole="header">
          {icon}
          <Text
            size="b4"
            color="muted"
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={minimumFontScale}
            className="shrink leading-[18px]"
          >
            {title}
          </Text>
        </HStack>
      )}
      {children}
    </Surface>
  );
}
