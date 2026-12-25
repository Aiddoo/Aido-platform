import { Box } from '../box/box';
import { Button } from '../button/button';
import { Spacing } from '../spacing/spacing';
import { Text } from '../text/text';
import { VStack } from '../v-stack/v-stack';
import type { ResultButtonProps, ResultProps } from './result.types';

const TONES = {
  neutral: { title: 'text-gray-9', description: 'text-gray-6' },
  onSky: { title: 'text-on-sky', description: 'text-on-sky/90' },
} as const satisfies Record<NonNullable<ResultProps['tone']>, object>;

export function Result({
  icon,
  title,
  description,
  button,
  tone = 'neutral',
  className,
  testID,
}: ResultProps) {
  return (
    <VStack align="center" justify="center" className={className} flex={1} testID={testID}>
      {icon && (
        <>
          <Box accessible={false} importantForAccessibility="no">
            {icon}
          </Box>
          <Spacing size={16} />
        </>
      )}

      <Text
        size="b3"
        align="center"
        weight="semibold"
        className={TONES[tone].title}
        lineBreakStrategyIOS="hangul-word"
        textBreakStrategy="highQuality"
      >
        {title}
      </Text>

      {description != null && description.length > 0 && (
        <>
          <Spacing size={4} />
          <Text
            size="b4"
            align="center"
            className={TONES[tone].description}
            lineBreakStrategyIOS="hangul-word"
            textBreakStrategy="highQuality"
          >
            {description}
          </Text>
        </>
      )}

      {button && (
        <>
          <Spacing size={20} />
          {button}
        </>
      )}
    </VStack>
  );
}

function ResultButton({ children, color = 'dark', className, ...props }: ResultButtonProps) {
  return (
    <Button size="medium" color={color} display="inline" className={className} {...props}>
      {children}
    </Button>
  );
}
Result.Button = ResultButton;
