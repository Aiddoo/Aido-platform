import { createTodoCategoryWithCount } from '@src/features/planning/category/__tests__/todo-category.fixtures';
import type { TodoResourceLimits } from '@src/features/planning/todo/domains/todo-resource-limits.model';

import { createTodoImportCollection } from '../__tests__/todo-import.fixtures';
import type { TodoImportCollection } from './todo-import-collection.model';
import { type TodoImportPlan, TodoImportPlanPolicy } from './todo-import-plan.model';
import type { TodoImportTarget } from './todo-import-target.model';

const WORK = createTodoCategoryWithCount({ id: 7, name: ' 업무 ', sortOrder: 1 });
const DEFAULT = createTodoCategoryWithCount({ id: 3, name: '기본', sortOrder: 0 });

const DEFAULT_TARGET = { kind: 'EXISTING_CATEGORY', categoryId: 3 } as const;
const WORK_TARGET = { kind: 'EXISTING_CATEGORY', categoryId: 7 } as const;
const SCHOOL_TARGET = { kind: 'NEW_CATEGORY', name: '학교', color: '#339AF0' } as const;
const MAX_PER_CATEGORY = 300;

const SCHOOL = createTodoImportCollection({ collectionKey: 'school' });
const OFFICE = createTodoImportCollection({ collectionKey: 'work' });

function createPlan(overrides: Partial<TodoImportPlan> = {}): TodoImportPlan {
  return {
    collections: [SCHOOL, OFFICE],
    categoryMode: 'single',
    singleTarget: null,
    targets: {},
    ...overrides,
  };
}

function createLimits(entries: [number, number][]): TodoResourceLimits {
  return {
    maxPerCategory: MAX_PER_CATEGORY,
    roomLeftByCategoryId: Object.fromEntries(entries),
  };
}

describe('TodoImportPlanPolicy', () => {
  describe('canSplit', () => {
    it.each([
      ['캘린더가 둘이면 나눠 넣을 수 있다', [SCHOOL, OFFICE], true],
      ['캘린더가 하나뿐이면 나눌 것이 없다', [SCHOOL], false],
    ])('%s', (_case, collections, expected) => {
      // When
      const canSplit = TodoImportPlanPolicy.canSplit(createPlan({ collections }));

      // Then
      expect(canSplit).toBe(expected);
    });
  });

  describe('getDestination', () => {
    it.each<[string, TodoImportTarget | null, TodoImportTarget]>([
      ['아직 고르지 않았으면 기본 넣을 곳이다', null, DEFAULT_TARGET],
      ['고른 곳이 있으면 그곳이다', WORK_TARGET, WORK_TARGET],
    ])('%s', (_case, singleTarget, expected) => {
      // When
      const destination = TodoImportPlanPolicy.getDestination(
        createPlan({ singleTarget }),
        DEFAULT_TARGET,
      );

      // Then
      expect(destination).toEqual(expected);
    });
  });

  describe('getAssignments', () => {
    it.each<{
      scenario: string;
      plan: TodoImportPlan;
      expected: { collection: TodoImportCollection; target: TodoImportTarget }[];
    }>([
      {
        scenario: '처음에는 모두 새 할 일의 기본 카테고리에 넣는다',
        plan: createPlan(),
        expected: [
          { collection: SCHOOL, target: DEFAULT_TARGET },
          { collection: OFFICE, target: DEFAULT_TARGET },
        ],
      },
      {
        scenario: '한 곳에 넣으면 캘린더마다 골라 둔 곳이 있어도 모두 그곳이다',
        plan: createPlan({ singleTarget: WORK_TARGET, targets: { school: SCHOOL_TARGET } }),
        expected: [
          { collection: SCHOOL, target: WORK_TARGET },
          { collection: OFFICE, target: WORK_TARGET },
        ],
      },
      {
        scenario: '캘린더마다 넣어도 고르지 않은 캘린더는 모두 넣을 곳이다',
        plan: createPlan({
          categoryMode: 'separate',
          singleTarget: WORK_TARGET,
          targets: { school: SCHOOL_TARGET },
        }),
        expected: [
          { collection: SCHOOL, target: SCHOOL_TARGET },
          { collection: OFFICE, target: WORK_TARGET },
        ],
      },
      {
        scenario: '캘린더가 하나면 나눠 넣기를 골랐어도 모두 넣을 곳이다',
        plan: createPlan({
          collections: [SCHOOL],
          categoryMode: 'separate',
          singleTarget: WORK_TARGET,
          targets: { school: SCHOOL_TARGET },
        }),
        expected: [{ collection: SCHOOL, target: WORK_TARGET }],
      },
    ])('$scenario', ({ plan, expected }) => {
      // When
      const assignments = TodoImportPlanPolicy.getAssignments(plan, DEFAULT_TARGET);

      // Then
      expect(assignments).toEqual(expected);
    });

    it('넣을 곳이 하나도 없으면 캘린더를 뺀다', () => {
      // When
      const assignments = TodoImportPlanPolicy.getAssignments(
        createPlan({ collections: [SCHOOL] }),
        null,
      );

      // Then
      expect(assignments).toEqual([]);
    });
  });

  describe('getTargetsByCollection', () => {
    it.each<[string, string, TodoImportTarget | null]>([
      ['고른 곳이 있는 캘린더는 그곳이다', 'school', SCHOOL_TARGET],
      ['고르지 않은 캘린더는 기본 넣을 곳이다', 'work', DEFAULT_TARGET],
      ['계획에 없는 캘린더는 넣을 곳이 없다', 'unknown', null],
    ])('%s', (_case, collectionKey, expected) => {
      // Given
      const plan = createPlan({ categoryMode: 'separate', targets: { school: SCHOOL_TARGET } });

      // When
      const targets = TodoImportPlanPolicy.getTargetsByCollection(plan, DEFAULT_TARGET);

      // Then
      expect(targets.get(collectionKey) ?? null).toEqual(expected);
    });
  });

  describe('getChangedTargetCollectionKeys', () => {
    it.each<{
      scenario: string;
      before: Partial<TodoImportPlan>;
      change: Partial<TodoImportPlan>;
      expected: string[];
    }>([
      {
        scenario: '처음 보인 기본 카테고리를 모두 넣을 곳으로 골라도 바뀐 캘린더가 없다',
        before: {},
        change: { singleTarget: { ...DEFAULT_TARGET } },
        expected: [],
      },
      {
        scenario: '모두 넣을 곳을 바꾸면 나눠 넣을 때 고른 곳과 관계없이 모두 바뀐다',
        before: { targets: { school: WORK_TARGET } },
        change: { singleTarget: WORK_TARGET },
        expected: ['school', 'work'],
      },
      {
        scenario: '나눠 넣을 때 물려받은 곳을 다시 고르면 바뀐 캘린더가 없다',
        before: { categoryMode: 'separate', singleTarget: WORK_TARGET },
        change: { targets: { school: { ...WORK_TARGET } } },
        expected: [],
      },
      {
        scenario: '새 카테고리의 색과 이름의 공백·대소문자만 다르면 같은 곳이다',
        before: {
          categoryMode: 'separate',
          targets: { school: { ...SCHOOL_TARGET, name: 'Study' } },
        },
        change: { targets: { school: { ...SCHOOL_TARGET, name: ' study ', color: '#FF0000' } } },
        expected: [],
      },
      {
        scenario: '나눠 넣기로 바꾸면 다른 곳을 골라 뒀던 캘린더만 바뀐다',
        before: { targets: { school: SCHOOL_TARGET, work: { ...DEFAULT_TARGET } } },
        change: { categoryMode: 'separate' },
        expected: ['school'],
      },
      {
        scenario: '한 곳에 넣기로 바꾸면 모두 넣을 곳을 물려받은 캘린더는 그대로다',
        before: { categoryMode: 'separate', targets: { work: WORK_TARGET } },
        change: { categoryMode: 'single' },
        expected: ['work'],
      },
      {
        scenario: '캘린더가 하나만 남으면 빠진 캘린더와 모두 넣을 곳으로 돌아간 캘린더가 바뀐다',
        before: { categoryMode: 'separate', targets: { work: WORK_TARGET } },
        change: { collections: [OFFICE] },
        expected: ['school', 'work'],
      },
    ])('$scenario', ({ before, change, expected }) => {
      // Given
      const plan = createPlan(before);
      const next = { ...plan, ...change };

      // When
      const changed = TodoImportPlanPolicy.getChangedTargetCollectionKeys(
        plan,
        next,
        DEFAULT_TARGET,
      );

      // Then
      expect(changed).toEqual(expected);
    });
  });

  describe('withTarget', () => {
    it.each<[string, Record<string, TodoImportTarget>, Record<string, TodoImportTarget>]>([
      [
        '처음 고르면 다른 캘린더에 고른 곳은 남는다',
        { school: SCHOOL_TARGET },
        { school: SCHOOL_TARGET, work: WORK_TARGET },
      ],
      [
        '다시 고르면 그 캘린더만 바뀐다',
        { school: SCHOOL_TARGET, work: DEFAULT_TARGET },
        { school: SCHOOL_TARGET, work: WORK_TARGET },
      ],
    ])('%s', (_case, targets, expected) => {
      // Given
      const plan = createPlan({ categoryMode: 'separate', targets });

      // When
      const nextPlan = TodoImportPlanPolicy.withTarget(plan, {
        collectionKey: 'work',
        target: WORK_TARGET,
      });

      // Then
      expect(nextPlan).toEqual({ ...plan, targets: expected });
      expect(plan.targets).toEqual(targets);
    });
  });

  describe('getOtherTargets', () => {
    it('그 캘린더를 뺀 나머지 캘린더가 가리키는 곳이다', () => {
      // Given
      const plan = createPlan({
        categoryMode: 'separate',
        targets: { school: SCHOOL_TARGET, work: WORK_TARGET },
      });

      // When
      const otherTargets = TodoImportPlanPolicy.getOtherTargets(plan, {
        defaultTarget: DEFAULT_TARGET,
        collectionKey: 'school',
      });

      // Then
      expect(otherTargets).toEqual([WORK_TARGET]);
    });
  });

  describe('hasMissingCategory', () => {
    it.each<[string, TodoImportTarget, boolean]>([
      ['고른 카테고리가 목록에 있으면 넘길 수 있다', WORK_TARGET, false],
      [
        '가져오기 전에 삭제한 카테고리를 가리키면 다시 골라야 한다',
        { kind: 'EXISTING_CATEGORY', categoryId: 99 },
        true,
      ],
      ['새 카테고리는 사라질 수 없다', SCHOOL_TARGET, false],
    ])('%s', (_case, singleTarget, expected) => {
      // When
      const hasMissingCategory = TodoImportPlanPolicy.hasMissingCategory(
        createPlan({ singleTarget }),
        { defaultTarget: DEFAULT_TARGET, categories: [DEFAULT, WORK] },
      );

      // Then
      expect(hasMissingCategory).toBe(expected);
    });
  });

  describe('getLimitCategoryIds', () => {
    it('선택 순서와 중복을 없애고 새 카테고리는 한도 조회 ID에 넣지 않는다', () => {
      // Given
      const collections = ['a', 'b', 'c', 'd', 'e'].map((collectionKey) =>
        createTodoImportCollection({ collectionKey }),
      );
      const plan = createPlan({
        collections,
        categoryMode: 'separate',
        targets: {
          a: WORK_TARGET,
          b: WORK_TARGET,
          c: SCHOOL_TARGET,
          d: { ...SCHOOL_TARGET, name: '알바' },
          e: DEFAULT_TARGET,
        },
      });

      // When
      const categoryIds = TodoImportPlanPolicy.getLimitCategoryIds(plan, DEFAULT_TARGET);

      // Then
      expect(categoryIds).toEqual([3, 7]);
    });
  });

  describe('calculatePlacements', () => {
    it.each([
      {
        scenario: '남은 자리보다 많으면 남은 자리만큼만 들어간다',
        roomLeft: 52,
        itemCounts: [100, 80],
        expected: { importCount: 180, roomLeft: 52, placedCount: 52, skippedCount: 128 },
      },
      {
        scenario: '290개에 10개를 더하면 300개로 모두 들어가고 자리가 남지 않는다',
        roomLeft: 10,
        itemCounts: [10],
        expected: { importCount: 10, roomLeft: 10, placedCount: 10, skippedCount: 0 },
      },
      {
        scenario: '다른 캘린더가 같은 곳에 넣는 일정도 함께 센다',
        roomLeft: 10,
        itemCounts: [6, 5],
        expected: { importCount: 11, roomLeft: 10, placedCount: 10, skippedCount: 1 },
      },
      {
        scenario: '이미 300개면 가득 차 하나도 들어가지 않는다',
        roomLeft: 0,
        itemCounts: [3],
        expected: { importCount: 3, roomLeft: 0, placedCount: 0, skippedCount: 3 },
      },
    ])('$scenario', ({ roomLeft, itemCounts, expected }) => {
      // Given
      const collections = itemCounts.map((itemCount, index) =>
        createTodoImportCollection({ collectionKey: `calendar-${index}`, itemCount }),
      );
      const plan = createPlan({ collections, singleTarget: WORK_TARGET });

      // When
      const placements = TodoImportPlanPolicy.calculatePlacements(plan, {
        defaultTarget: DEFAULT_TARGET,
        categoryLimits: createLimits([[7, roomLeft]]),
      });

      // Then
      expect(placements).toEqual([
        {
          target: WORK_TARGET,
          maxPerCategory: MAX_PER_CATEGORY,
          ...expected,
          remainingCount: expected.roomLeft - expected.placedCount,
        },
      ]);
    });

    it('290개 카테고리에 7개를 넣으면 넣은 뒤에도 3개 자리가 남는다', () => {
      // Given
      const plan = createPlan({
        collections: [createTodoImportCollection({ collectionKey: 'a', itemCount: 7 })],
        singleTarget: WORK_TARGET,
      });

      // When
      const [placement] = TodoImportPlanPolicy.calculatePlacements(plan, {
        defaultTarget: DEFAULT_TARGET,
        categoryLimits: createLimits([[7, 10]]),
      });

      // Then
      expect(placement?.remainingCount).toBe(3);
    });

    it('이름이 같은 새 카테고리는 하나로 모아 빈 카테고리 한도까지 센다', () => {
      // Given
      const target = { kind: 'NEW_CATEGORY', name: '가져온 일정', color: '#339AF0' } as const;
      const plan = createPlan({
        collections: [
          createTodoImportCollection({ collectionKey: 'a', itemCount: 200 }),
          createTodoImportCollection({ collectionKey: 'b', itemCount: 101 }),
        ],
        categoryMode: 'separate',
        targets: { a: target, b: { ...target, name: ' 가져온 일정' } },
      });

      // When
      const placements = TodoImportPlanPolicy.calculatePlacements(plan, {
        defaultTarget: DEFAULT_TARGET,
        categoryLimits: createLimits([]),
      });

      // Then
      expect(placements).toEqual([
        {
          target,
          importCount: 301,
          maxPerCategory: MAX_PER_CATEGORY,
          roomLeft: 300,
          placedCount: 300,
          skippedCount: 1,
          remainingCount: 0,
        },
      ]);
    });

    it('기존 id와 새 이름이 같아도 빈 자리와 순서를 각자 유지한다', () => {
      // Given
      const newCategory = { ...SCHOOL_TARGET, name: String(WORK_TARGET.categoryId) };
      const plan = createPlan({
        categoryMode: 'separate',
        targets: { school: newCategory, work: WORK_TARGET },
      });

      // When
      const placements = TodoImportPlanPolicy.calculatePlacements(plan, {
        defaultTarget: DEFAULT_TARGET,
        categoryLimits: createLimits([[WORK_TARGET.categoryId, 0]]),
      });

      // Then
      expect(placements).toMatchObject([
        { target: newCategory, roomLeft: MAX_PER_CATEGORY, importCount: SCHOOL.itemCount },
        { target: WORK_TARGET, roomLeft: 0, placedCount: 0, skippedCount: OFFICE.itemCount },
      ]);
    });

    it('한도를 아직 모르는 곳은 세지 않는다', () => {
      // Given
      const plan = createPlan({
        collections: [createTodoImportCollection({ collectionKey: 'a', itemCount: 4 })],
        singleTarget: WORK_TARGET,
      });

      // When
      const placements = TodoImportPlanPolicy.calculatePlacements(plan, {
        defaultTarget: DEFAULT_TARGET,
        categoryLimits: createLimits([[3, MAX_PER_CATEGORY]]),
      });

      // Then
      expect(placements).toEqual([]);
    });
  });
});
