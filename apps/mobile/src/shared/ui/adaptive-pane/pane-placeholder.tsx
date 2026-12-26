import { Text } from '../text/text';
import { VStack } from '../v-stack/v-stack';

interface PanePlaceholderProps {
  children: string;
}

/** 목록에서 아직 고르지 않은 상세 칸. 옆 목록이 주인공이라 그림과 버튼 없이 옅은 한 줄만 가운데에 둔다 */
export function PanePlaceholder({ children }: PanePlaceholderProps) {
  return (
    <VStack flex={1} align="center" justify="center" className="px-8">
      <Text size="b3" color="muted" align="center">
        {children}
      </Text>
    </VStack>
  );
}
