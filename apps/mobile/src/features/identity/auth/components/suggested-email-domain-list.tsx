import { ANIMATION } from '@src/shared/constants/animation';
import { Button, HStack, type Input } from '@src/shared/ui';
import type { ComponentProps } from 'react';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { getEmailDomainSuggestions } from '../utils/email-domain-suggestions.view-model';

type SuggestedEmailDomainListProps = Pick<ComponentProps<typeof Input>, 'value' | 'onChange'>;

export function SuggestedEmailDomainList({ value = '', onChange }: SuggestedEmailDomainListProps) {
  const suggestions = getEmailDomainSuggestions(value);
  if (suggestions.length === 0) {
    return null;
  }

  return (
    <Animated.View entering={FadeInUp.duration(ANIMATION.durationMs.normal).springify()}>
      <HStack gap={8} className="flex-wrap">
        {suggestions.map((suggestion) => (
          <Button
            key={suggestion.domain}
            size="sm"
            variant="tertiary"
            onPress={() => onChange?.(suggestion.value)}
          >
            {`@${suggestion.domain}`}
          </Button>
        ))}
      </HStack>
    </Animated.View>
  );
}
