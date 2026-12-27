import { useTranslation } from '@src/shared/i18n';

type UserRelation = 'friend' | 'stranger';

/** 이름을 정하지 않은 사람은 친구 사이면 "친구", 아니면 "알 수 없는 사용자"로 부른다 */
export function useFormatUserName() {
  const { t } = useTranslation('user');

  return (name: string | null | undefined, relation: UserRelation): string =>
    name ?? t(`unnamed.${relation}`);
}
