import { Text } from '@src/shared/ui';

/** 날마다 막대 아래 한 줄. 할 말이 없어도 줄 높이를 잡아 막대를 고를 때 아래가 밀리지 않는다 */
export function DailyValueLine({ children }: { children: string | null }) {
  return (
    <Text
      size="b4"
      color="muted"
      className="tabular-nums"
      accessibilityElementsHidden={children == null}
      importantForAccessibility={children == null ? 'no' : 'auto'}
    >
      {children ?? ' '}
    </Text>
  );
}
