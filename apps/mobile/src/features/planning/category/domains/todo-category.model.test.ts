import { createTodoCategoryWithCount } from '../__tests__/todo-category.fixtures';
import { filterByName, getCategoryIcon, TodoCategoryPolicy } from './todo-category.model';

const PERSONAL = createTodoCategoryWithCount({ id: 1, name: '개인', sortOrder: 0 });
const WORK = createTodoCategoryWithCount({ id: 3, name: '업무', sortOrder: 2 });
const WORKOUT = createTodoCategoryWithCount({ id: 7, name: '운동', sortOrder: 1, todoCount: 12 });
const CATEGORIES = [PERSONAL, WORK, WORKOUT];

describe('getCategoryIcon', () => {
  it.each([
    ['운동', 'paw'],
    ['Morning workout', 'paw'],
    ['회사 업무', 'box'],
    ['Work', 'box'],
    ['장보기', 'can'],
    ['친구 약속', 'bell'],
    ['약 먹기', 'milk'],
    ['집안일', 'comb'],
    ['영어 공부', 'mouse'],
    ['취미', 'yarn'],
    ['여름 여행', 'wand'],
    ['고양이 돌보기', 'cat'],
    ['우리 집', 'bowl'],
    ['할 일', 'bone'],
    ['Education', 'bone'],
    ['', 'bone'],
  ])('이름이 "%s"면 %s를 고른다', (name, expected) => {
    // When
    const icon = getCategoryIcon(name);

    // Then
    expect(icon).toBe(expected);
  });
});

describe('filterByName', () => {
  const categories = ['할 일', 'Work', '업무 일지'].map((name, index) =>
    createTodoCategoryWithCount({ id: index + 1, name }),
  );

  it.each([
    ['비어 있으면 모두 남긴다', '  ', ['할 일', 'Work', '업무 일지']],
    ['대소문자를 가리지 않는다', 'work', ['Work']],
    ['이름 가운데 들어 있어도 찾는다', '일', ['할 일', '업무 일지']],
    ['없으면 비어 있다', '공부', []],
  ])('%s', (_case, query, expected) => {
    // When
    const filtered = categories.filter((category) => filterByName(category, query));

    // Then
    expect(filtered.map(({ name }) => name)).toEqual(expected);
  });
});

describe('TodoCategoryPolicy', () => {
  describe('getIcon', () => {
    it.each([
      { title: '고른 그림이 있으면 이름과 달라도 그 그림이다', icon: 'yarn', expected: 'yarn' },
      { title: '고르지 않았으면 이름에 어울리는 그림이다', icon: null, expected: 'paw' },
    ] as const)('$title', ({ icon, expected }) => {
      // Given
      const category = createTodoCategoryWithCount({ name: '운동', icon });

      // When
      const shownIcon = TodoCategoryPolicy.getIcon(category);

      // Then
      expect(shownIcon).toBe(expected);
    });
  });

  describe('findCategory', () => {
    it('목록에 있으면 찾고 지워졌으면 null이다', () => {
      // When
      const found = TodoCategoryPolicy.findCategory(CATEGORIES, WORK.id);
      const deleted = TodoCategoryPolicy.findCategory(CATEGORIES, 99);

      // Then
      expect(found).toEqual(WORK);
      expect(deleted).toBeNull();
    });
  });

  describe('findInitialCategoryId', () => {
    it('요청한 카테고리가 남아 있으면 그것을 고른다', () => {
      // When
      const categoryId = TodoCategoryPolicy.findInitialCategoryId(CATEGORIES, WORKOUT.id);

      // Then
      expect(categoryId).toBe(WORKOUT.id);
    });

    it('요청한 카테고리가 지워졌거나 없으면 목록의 첫 카테고리를 고른다', () => {
      // When
      const fromDeleted = TodoCategoryPolicy.findInitialCategoryId(CATEGORIES, 99);
      const fromMissing = TodoCategoryPolicy.findInitialCategoryId(CATEGORIES, null);

      // Then
      expect(fromDeleted).toBe(PERSONAL.id);
      expect(fromMissing).toBe(PERSONAL.id);
    });

    it('카테고리가 하나도 없으면 고를 수 없다', () => {
      // When
      const categoryId = TodoCategoryPolicy.findInitialCategoryId([], 7);

      // Then
      expect(categoryId).toBeNull();
    });
  });

  describe('isNameTaken', () => {
    const work = createTodoCategoryWithCount({ id: 3, name: 'Work' });
    const saving = createTodoCategoryWithCount({ id: -1, name: '저장 중' });

    it.each([
      { title: '같은 이름이 있으면 겹친다', name: 'Work', editingCategoryId: null, expected: true },
      { title: '앞뒤 공백은 빼고 견준다', name: ' Work ', editingCategoryId: null, expected: true },
      {
        title: '대소문자가 다르면 다른 이름이다',
        name: 'work',
        editingCategoryId: null,
        expected: false,
      },
      {
        title: '고치는 카테고리 자신의 이름은 겹치지 않는다',
        name: 'Work',
        editingCategoryId: 3,
        expected: false,
      },
      {
        title: '저장 중인 임시 행과는 견주지 않는다',
        name: '저장 중',
        editingCategoryId: null,
        expected: false,
      },
      { title: '빈 이름은 겹치지 않는다', name: '', editingCategoryId: null, expected: false },
    ])('$title', ({ name, editingCategoryId, expected }) => {
      // When
      const isTaken = TodoCategoryPolicy.isNameTaken([work, saving], name, editingCategoryId);

      // Then
      expect(isTaken).toBe(expected);
    });
  });

  describe('getNewCategoryColor', () => {
    const palette = ['#FF6B43', '#51CF66', '#339AF0'] as const;

    it.each([
      { title: '카테고리가 없으면 첫 색이다', usedColors: [], expected: '#FF6B43' },
      {
        title: '이미 쓴 색은 대소문자를 가리지 않고 건너뛴다',
        usedColors: ['#ff6b43', '#339AF0'],
        expected: '#51CF66',
      },
      {
        title: '직접 고른 색만 썼으면 첫 색이다',
        usedColors: ['#123456'],
        expected: '#FF6B43',
      },
      {
        title: '모두 썼으면 처음 색부터 다시 쓴다',
        usedColors: ['#FF6B43', '#51CF66', '#339AF0'],
        expected: '#FF6B43',
      },
    ])('$title', ({ usedColors, expected }) => {
      // Given
      const categories = usedColors.map((color, index) =>
        createTodoCategoryWithCount({ id: index + 1, color }),
      );

      // When
      const color = TodoCategoryPolicy.getNewCategoryColor(categories, palette);

      // Then
      expect(color).toBe(expected);
    });
  });

  describe('hasChanges', () => {
    const category = createTodoCategoryWithCount({ name: '업무', color: '#3B82F6', icon: 'box' });

    it.each([
      { title: '그대로면 바뀐 값이 없다', change: {}, expected: false },
      { title: '이름만 달라도 바뀐 값이 있다', change: { name: '개인 일' }, expected: true },
      { title: '색만 달라도 바뀐 값이 있다', change: { color: '#51CF66' }, expected: true },
      { title: '그림만 달라도 바뀐 값이 있다', change: { icon: 'cat' as const }, expected: true },
      { title: '고르지 않은 그림은 바뀐 값이 아니다', change: { icon: null }, expected: false },
    ])('$title', ({ change, expected }) => {
      // When
      const hasChanges = TodoCategoryPolicy.hasChanges(category, {
        name: category.name,
        color: category.color,
        icon: category.icon,
        ...change,
      });

      // Then
      expect(hasChanges).toBe(expected);
    });
  });

  describe('isOptimisticCategory', () => {
    it.each([
      {
        title: '서버 응답 전 임시 id(음수)는 임시 행이다',
        category: createTodoCategoryWithCount({ id: -1 }),
        expected: true,
      },
      { title: '저장된 카테고리는 임시 행이 아니다', category: WORK, expected: false },
    ])('$title', ({ category, expected }) => {
      // When
      const result = TodoCategoryPolicy.isOptimisticCategory(category);

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('canReorder', () => {
    it.each([
      { title: '카테고리가 없으면 순서를 바꿀 수 없다', categories: [], expected: false },
      { title: '카테고리가 하나뿐이면 순서를 바꿀 수 없다', categories: [WORK], expected: false },
      {
        title: '카테고리가 둘이면 순서를 바꿀 수 있다',
        categories: [WORK, PERSONAL],
        expected: true,
      },
    ])('$title', ({ categories, expected }) => {
      // When
      const result = TodoCategoryPolicy.canReorder(categories);

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('isMoveTarget', () => {
    it.each([
      { title: '다른 카테고리는 옮길 곳이다', category: PERSONAL, expected: true },
      { title: '지우는 카테고리 자신은 옮길 곳이 아니다', category: WORKOUT, expected: false },
      {
        title: '저장 중인 임시 행은 서버 id가 없어 옮길 곳이 아니다',
        category: createTodoCategoryWithCount({ id: -1, name: '새 카테고리' }),
        expected: false,
      },
    ])('$title', ({ category, expected }) => {
      // When
      const result = TodoCategoryPolicy.isMoveTarget(category, WORKOUT);

      // Then
      expect(result).toBe(expected);
    });
  });

  describe('findMoveTarget', () => {
    it('고른 곳이 없으면 지우는 카테고리를 뺀 정렬 순서가 가장 앞인 카테고리로 옮긴다', () => {
      // Given
      // 운동(정렬 1)을 지우면 남은 개인(0)과 업무(2) 중 개인이 앞이다
      const deleting = WORKOUT;

      // When
      const moveTarget = TodoCategoryPolicy.findMoveTarget(
        deleting,
        [WORK, deleting, PERSONAL],
        null,
      );

      // Then
      expect(moveTarget).toEqual(PERSONAL);
    });

    it('고른 곳이 아직 있으면 그곳으로 옮긴다', () => {
      // When
      const moveTarget = TodoCategoryPolicy.findMoveTarget(WORKOUT, CATEGORIES, WORK.id);

      // Then
      expect(moveTarget).toEqual(WORK);
    });

    it.each([
      {
        title: '고른 곳이 그사이 지워졌으면 정렬이 가장 앞인 곳으로 돌아간다',
        pickedCategoryId: 99,
      },
      {
        title: '지우는 카테고리 자신을 골랐다고 와도 정렬이 가장 앞인 곳으로 돌아간다',
        pickedCategoryId: WORKOUT.id,
      },
    ])('$title', ({ pickedCategoryId }) => {
      // When
      const moveTarget = TodoCategoryPolicy.findMoveTarget(WORKOUT, CATEGORIES, pickedCategoryId);

      // Then
      expect(moveTarget).toEqual(PERSONAL);
    });

    it('저장 중인 임시 행을 골랐다고 와도 서버 id가 있는 곳으로 옮긴다', () => {
      // Given
      const saving = createTodoCategoryWithCount({ id: -1, name: '새 카테고리', sortOrder: -1 });

      // When
      const moveTarget = TodoCategoryPolicy.findMoveTarget(
        WORKOUT,
        [saving, ...CATEGORIES],
        saving.id,
      );

      // Then
      expect(moveTarget).toEqual(PERSONAL);
    });

    it('다른 카테고리가 없으면 옮길 곳이 없다', () => {
      // When
      const moveTarget = TodoCategoryPolicy.findMoveTarget(WORKOUT, [WORKOUT], null);

      // Then
      expect(moveTarget).toBeNull();
    });
  });

  describe('findFirstInSortOrder', () => {
    it('목록 순서와 관계없이 정렬 순서가 가장 작은 것을 찾고, 비었으면 null이다', () => {
      // When
      const first = TodoCategoryPolicy.findFirstInSortOrder([WORK, WORKOUT, PERSONAL]);
      const none = TodoCategoryPolicy.findFirstInSortOrder([]);

      // Then
      expect(first).toEqual(PERSONAL);
      expect(none).toBeNull();
    });
  });

  describe('calculateNextSortOrder', () => {
    it('새 카테고리는 목록 마지막 다음 순서다', () => {
      // When
      const sortOrder = TodoCategoryPolicy.calculateNextSortOrder([PERSONAL, WORK]);

      // Then
      expect(sortOrder).toBe(WORK.sortOrder + 1);
    });

    it('카테고리가 없으면 첫 순서(1)다', () => {
      // When
      const sortOrder = TodoCategoryPolicy.calculateNextSortOrder([]);

      // Then
      expect(sortOrder).toBe(1);
    });
  });
});
