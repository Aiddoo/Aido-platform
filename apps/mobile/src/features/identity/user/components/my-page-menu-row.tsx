import { SettingsListGroup } from '@src/shared/ui';
import type { ComponentProps } from 'react';

import {
  type MyPageMenuPathname,
  useIsMyPageMenuItemSelected,
  useMyPageMenuNavigate,
} from '../hooks/use-my-page-menu-navigation';

interface MyPageMenuRowProps extends Omit<
  ComponentProps<typeof SettingsListGroup.Item>,
  'isSelected' | 'right'
> {
  pathname: MyPageMenuPathname;
}

export function MyPageMenuRow({ pathname, onPress, ...props }: MyPageMenuRowProps) {
  const navigate = useMyPageMenuNavigate();
  const isSelected = useIsMyPageMenuItemSelected(pathname);

  return (
    <SettingsListGroup.Item
      {...props}
      isSelected={isSelected}
      onPress={(event) => {
        navigate(pathname);
        // asChild 트리거·코치마크가 자식에 넣은 onPress를 이어 불러 그 누름이 사라지지 않게 한다
        onPress?.(event);
      }}
    />
  );
}
