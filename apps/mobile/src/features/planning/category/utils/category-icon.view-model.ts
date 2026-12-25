import type { TodoCategoryIcon } from '@aido/api/vocabulary';

import type { TodoCategory } from '../domains/todo-category.model';

/** 이름에 들어 있는 말로 고르는 그림. 먼저 맞는 줄을 쓰므로 '집안일'은 '집'보다, '약속'은 '약'보다 앞에 둔다 */
const ICONS_BY_NAME: readonly { icon: TodoCategoryIcon; name: RegExp }[] = [
  {
    icon: 'paw',
    name: /운동|헬스|러닝|산책|요가|수영|등산|\b(workout|exercise|gym|running|yoga)\b/iu,
  },
  { icon: 'box', name: /업무|회사|일터|프로젝트|직장|알바|\b(work|office|project|job)\b/iu },
  { icon: 'can', name: /장보기|쇼핑|살 ?것|구매|마트|\b(shopping|grocery|groceries)\b/iu },
  { icon: 'bell', name: /약속|친구|모임|데이트|기념|\b(friends?|meetings?|dates?|events?)\b/iu },
  { icon: 'milk', name: /건강|병원|약|영양|식단|\b(health|hospital|medicine|diet)\b/iu },
  { icon: 'comb', name: /집안일|청소|빨래|정리|\b(chores?|cleaning|laundry)\b/iu },
  {
    icon: 'mouse',
    name: /공부|시험|학교|영어|책|독서|과제|\b(study|school|exams?|books?|homework)\b/iu,
  },
  { icon: 'yarn', name: /취미|만들기|뜨개|그림|음악|\b(hobby|hobbies|music|art|crafts?)\b/iu },
  { icon: 'wand', name: /여행|놀|주말|게임|휴가|\b(travel|trips?|games?|weekend|vacation)\b/iu },
  { icon: 'cat', name: /고양이|강아지|반려|집사|\b(cats?|dogs?|pets?)\b/iu },
  { icon: 'bowl', name: /생활|가족|집|밥|요리|\b(home|family|life|cooking|meals?)\b/iu },
];
const DEFAULT_ICON: TodoCategoryIcon = 'bone';

/** 이름에 어울리는 그림. 맞는 말이 없으면 생선뼈다 */
export function getSuggestedCategoryIcon(name: string): TodoCategoryIcon {
  return ICONS_BY_NAME.find((candidate) => candidate.name.test(name))?.icon ?? DEFAULT_ICON;
}

/** 화면에 그릴 그림. 아직 고르지 않은 카테고리는 이름에 어울리는 그림을 보인다 */
export function getCategoryIcon(category: Pick<TodoCategory, 'name' | 'icon'>): TodoCategoryIcon {
  return category.icon ?? getSuggestedCategoryIcon(category.name);
}
