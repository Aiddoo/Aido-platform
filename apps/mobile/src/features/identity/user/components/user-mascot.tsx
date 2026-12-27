import { Mascot } from '@src/shared/ui';
import { cn } from '@src/shared/utils/cn';

import { findMascotCoat } from '../utils/profile-icon.view-model';
import { UserAvatar } from './user-avatar';

interface UserMascotProps {
  profileImage: string | null;
  /** 올린 사진일 때 화면 읽기가 읽을 이름. 고양이 그림은 장식이라 읽지 않는다 */
  alt: string;
  /** 크기(`size-*`). 고양이와 사진에 함께 듣는다 */
  className?: string;
}

/** 프로필에서 고른 고양이를 통째로 보여 준다. 예전에 올린 사진이면 사진을 둥글게 둔다 */
export function UserMascot({ profileImage, alt, className }: UserMascotProps) {
  const coat = findMascotCoat(profileImage);

  if (coat == null) {
    return (
      <UserAvatar alt={alt} profileImage={profileImage} className={cn('size-28', className)} />
    );
  }
  return <Mascot pose="holding" coat={coat} className={cn('size-28', className)} />;
}
