import { useMinimumFontScale } from '@src/shared/hooks/use-minimum-font-scale';
import { HStack, Text } from '@src/shared/ui';
import { tv } from '@src/shared/utils/tv';
import { Surface } from 'heroui-native';
import type { ComponentProps, ReactNode } from 'react';

const weatherCard = tv({
  base: 'grow gap-2 rounded-3xl p-5',
  variants: {
    tone: {
      default: 'bg-overlay',
      alert: 'bg-accent-soft',
    },
    density: {
      default: '',
      tile: 'gap-0 p-4',
    },
  },
  defaultVariants: { tone: 'default', density: 'default' },
});

interface WeatherCardProps extends ComponentProps<typeof Surface> {
  title?: string;
  icon?: ReactNode;
  /** alert는 특보처럼 주의를 끄는 옅은 주황 면이다 */
  tone?: 'default' | 'alert';
  density?: 'default' | 'tile';
}

/** 하늘 위에 놓는 앱의 면. 글과 그림은 다른 화면과 같은 테마 색을 쓴다 */
export function WeatherCard({
  title,
  icon,
  tone,
  density,
  className,
  children,
  ...cardProps
}: WeatherCardProps) {
  const minimumFontScale = useMinimumFontScale('b4');

  return (
    <Surface className={weatherCard({ tone, density, className })} {...cardProps}>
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
