import type { AccessibilityActionEvent, ViewProps } from 'react-native';

/** 스크린리더로 하는 동작 하나. 이름·문구·실행을 함께 적어 서로 어긋나지 않는다 */
export interface NamedAccessibilityAction {
  name: string;
  label: string;
  onAction: () => void;
}

export function getAccessibilityActionProps(
  actions: readonly NamedAccessibilityAction[],
): Pick<ViewProps, 'accessibilityActions' | 'onAccessibilityAction'> {
  return {
    accessibilityActions: actions.map(({ name, label }) => ({ name, label })),
    onAccessibilityAction: ({ nativeEvent }: AccessibilityActionEvent) =>
      actions.find((action) => action.name === nativeEvent.actionName)?.onAction(),
  };
}
