import { createRuleTester } from '../rule-tester.mjs';
import rules from './naming.mjs';

const tester = createRuleTester();

tester.run('component-name', rules['component-name'], {
  valid: [
    'function TodoRow() {}',
    'const sectionBody = () => null;',
    'TodoList.Item = function Item() { return null; };',
    'const Section = styled(View) as typeof View;',
  ],
  invalid: [
    { code: 'function TodoBody() {}', errors: 1 },
    { code: 'const SettingsSections = memo(() => null);', errors: 1 },
    { code: 'TodoList.Frame = function TodoListFrame() { return null; };', errors: 1 },
    { code: 'const CardWrapper = () => null;', errors: 1 },
  ],
});

tester.run('component-name (원본 부품의 끝말)', rules['component-name'], {
  valid: [
    'export function NudgeMessageBottomSheet() { return null; }',
    'export function TodoCommentRow() { return null; }',
    // 부모의 조각과 그 함수는 Item이다
    'function TodoListItem() { return null; }\nTodoList.Item = TodoListItem;',
    'export function toTodoItem(dto) { return dto; }',
    'export const SheetRouteScreen = memo(() => null);',
    {
      code: 'export function TodoCommentItem() { return null; }',
      options: [{ allowNames: ['TodoCommentItem'] }],
    },
  ],
  invalid: [
    {
      code: 'function NudgeMessageSheet() { return null; }',
      errors: [{ message: /BottomSheet/ }],
    },
    {
      code: 'export const TodoComposerSheet = memo(() => null);',
      errors: [{ message: /BottomSheet/ }],
    },
    {
      code: 'export function TodoCommentItem() { return null; }',
      errors: [{ message: /\*Row/ }],
    },
    { code: 'export const FriendListItem = memo(() => null);', errors: [{ message: /\*Row/ }] },
  ],
});

const POSITION_NAMES = {
  suffixes: ['Section', 'Detail', 'Content', 'Panel', 'Area', 'Info'],
  standaloneNames: ['Header', 'Footer'],
};

// 앱 설정처럼 Content·Contents를 접미사로 막아도, id를 좁혀 받는 조각 이름 `X.Contents`만은 통과한다
const CONTENTS_NAMES = { suffixes: ['Content', 'Contents'] };

tester.run('component-name (위치 이름)', rules['component-name'], {
  valid: [
    { code: 'TodoList.Header = function Header() { return null; };', options: [POSITION_NAMES] },
    { code: 'function TodoHeader() { return null; }', options: [POSITION_NAMES] },
    { code: 'function TodoBody() { return null; }', options: [POSITION_NAMES] },
    {
      code: 'MemoSummary.Contents = function Contents() { return null; };',
      options: [CONTENTS_NAMES],
    },
    {
      code: 'function MemoSummaryContents() { return null; }\nMemoSummary.Contents = MemoSummaryContents;',
      options: [CONTENTS_NAMES],
    },
  ],
  invalid: [
    {
      code: 'function SheetContents() { return null; }\nSheet.Header = SheetContents;',
      options: [CONTENTS_NAMES],
      errors: 1,
    },
    { code: 'function SettingsPanel() { return null; }', options: [POSITION_NAMES], errors: 1 },
    { code: 'function Contents() { return null; }', options: [CONTENTS_NAMES], errors: 1 },
    { code: 'function MemoContents() { return null; }', options: [CONTENTS_NAMES], errors: 1 },
    { code: 'const Contents = () => null;', options: [CONTENTS_NAMES], errors: 1 },
    {
      code: 'MemoSummary.MemoContents = function MemoContents() { return null; };',
      options: [CONTENTS_NAMES],
      errors: 1,
    },
    {
      code: 'MemoSummary.Content = function Content() { return null; };',
      options: [CONTENTS_NAMES],
      errors: 1,
    },
    {
      code: 'Sheet.FeatureDetail = function FeatureDetail() { return null; };',
      options: [POSITION_NAMES],
      errors: 1,
    },
    { code: 'export function Footer() { return null; }', options: [POSITION_NAMES], errors: 1 },
  ],
});

const SHARED_NAMES = {
  suffixes: ['Section', 'Content', 'Panel', 'Inner'],
  standaloneNames: ['Header', 'Footer'],
  allowNames: ['ReadableContent', 'MenuContent', 'HintPopoverContent'],
};

tester.run('component-name (shared 카탈로그 예외·Inner)', rules['component-name'], {
  valid: [
    { code: 'function ReadableContent() { return null; }', options: [SHARED_NAMES] },
    { code: 'const MenuContent = memo(() => null);', options: [SHARED_NAMES] },
    { code: 'function HintPopoverContent() { return null; }', options: [SHARED_NAMES] },
  ],
  invalid: [
    { code: 'function SheetContent() { return null; }', options: [SHARED_NAMES], errors: 1 },
    { code: 'function PaneInner() { return null; }', options: [SHARED_NAMES], errors: 1 },
    { code: 'const Inner = () => null;', options: [SHARED_NAMES], errors: 1 },
  ],
});

tester.run('function-name', rules['function-name'], {
  valid: [
    'function removeTodoFromList() {}',
    'const openFromReentry = () => {};',
    'function toPlan() {}',
  ],
  invalid: [
    { code: 'function sizeOf() {}', errors: 1 },
    { code: 'const getLimitFromError = () => 0;', errors: 1 },
    { code: 'function useTodoFromRoute() {}', errors: 1 },
    { code: 'async function trySave() {}', errors: 1 },
  ],
});

tester.run('predicate-name', rules['predicate-name'], {
  valid: [
    'const canInvite = true;',
    "import { isNotEmpty } from 'lib';",
    'const { isNotDetermined } = permission;',
    'const { hasNoAccess } = response;',
    'function check({ isNotReady }) {}',
    'const status = { isNotDetermined: true };',
  ],
  invalid: [
    { code: 'const isNotReady = false;', errors: 1 },
    { code: 'function hasNoItems() {}', errors: 1 },
    { code: 'function check(isInviteAllowed: boolean) {}', errors: 1 },
    { code: 'type Props = { isEligible: boolean };', errors: 1 },
    { code: 'interface Gate { isNotOpen(): boolean }', errors: 1 },
    { code: 'const state = { hasNoFriends: true };', errors: 1 },
    { code: 'class Gate { isTrialEligible() { return true; } }', errors: 1 },
    { code: 'type Check = (isNotSent: boolean) => void;', errors: 1 },
  ],
});

tester.run('type-name', rules['type-name'], {
  valid: ['type TodoFormValues = { title: string };', 'type TodoParams = { id: string };'],
  invalid: [
    { code: 'type TodoFormInput = { title: string };', errors: 1 },
    {
      code: 'interface UpdateTodoParams { id: string }',
      options: [{ suffixes: ['FormInput', 'Params', 'Args'] }],
      errors: 1,
    },
    {
      code: 'type SaveArgs = { id: string };',
      options: [{ suffixes: ['FormInput', 'Params', 'Args'] }],
      errors: 1,
    },
  ],
});

tester.run('prop-name', rules['prop-name'], {
  valid: [
    'type Props = { Icon: StyledIcon };',
    'type Props = { LeadingIcon?: StyledIcon | null };',
    'type Props = { icon: ReactNode };',
    'type Props = { trailing: ReactNode };',
    'interface TodoCheckProps { isSelected: boolean; onSelectedChange: (isSelected: boolean) => void }',
    // Props 밖의 칸과 글자를 바꾸는 콜백은 heroui 상태 이름이 아니다
    'interface CalendarSource { id: string; selected: boolean }',
    'interface TodoSearchProps { value: string; onValueChange: (value: string) => void }',
    'interface CardProps { onPress: () => void; onPressIn: () => void; onLinkPress: () => void }',
  ],
  invalid: [
    { code: 'type Props = { icon: StyledIcon };', errors: 1 },
    { code: 'type Props = { leading: typeof CheckIcon };', errors: 1 },
    { code: 'interface Props { badge?: StyledIcon | undefined }', errors: 1 },
    {
      code: 'interface TodoCheckProps { selected: boolean; onToggle: () => void }',
      errors: [{ message: /selected: .*isSelected/ }, { message: /onToggle: .*onSelectedChange/ }],
    },
    {
      code: 'type SaveButtonProps = ButtonProps & { disabled?: boolean };',
      errors: [{ message: /isDisabled/ }],
    },
    { code: 'interface HintProps { visible: boolean }', errors: [{ message: /isOpen/ }] },
    {
      code: 'interface TermsProps { onPressLink: () => void }',
      errors: [{ message: /onLinkPress/ }],
    },
  ],
});

tester.run('namespace-part-name', rules['namespace-part-name'], {
  valid: [
    'TodoList.Loading = TodoListLoading;',
    'TodoList.Item.Loading = TodoItemLoading;',
    'TodoList.Contents = function Contents() { return null; };',
    'MemoList.Item = function Item() { return null; };',
    'export const TodoPolicy = { isDone(todo) { return todo.isCompleted; } };',
    'export const WEATHER_ICONS = { Sunny: SunIcon };',
    'const Steps = { Permission: PermissionStep };',
    'this.Row = row;',
  ],
  invalid: [
    { code: 'TodoList.ItemSkeleton = TodoItemSkeleton;', errors: 1 },
    { code: 'WeeklyList.Row = function Row() { return null; };', errors: 1 },
    { code: 'MemoList.Cell = function Cell() { return null; };', errors: 1 },
    { code: 'ForecastBadge.Entry = function Entry() { return null; };', errors: 1 },
    { code: 'MemoEditor.PaneLoading = function PaneLoading() { return null; };', errors: 1 },
    { code: 'MemoEditor.PaneError = function PaneError() { return null; };', errors: 1 },
    { code: 'TodoList.Skeleton = TodoListSkeleton;', errors: 1 },
    { code: 'TodoList.Fallback = TodoListFallback;', errors: 1 },
    { code: 'TodoDetail.Content = function Content() { return null; };', errors: 1 },
    { code: 'export const UserList = { Root: UserListRoot, Item: UserListItem };', errors: 1 },
    { code: 'export const Steps = { Root: () => null };', errors: 1 },
  ],
});

tester.run('namespace-function-name', rules['namespace-function-name'], {
  valid: [
    'function TodoListItem() { return null; }\nTodoList.Item = TodoListItem;',
    'function TodoListItemLoading() { return null; }\nTodoList.Item.Loading = TodoListItemLoading;',
    'TodoList.Item = memo(function Item() { return null; });',
    'TodoList.Error = QueryErrorFallback;',
    'TodoList.Error = SettingsListGroup.Error;',
    "import type { DigestFailure } from './digest';\nfunction DigestFailureCard() { return null; }\nDigest.Failure = DigestFailureCard;",
    'store.load = function load() {};',
    'this.Row = function Row() {};',
  ],
  invalid: [
    { code: 'TodoList.Item = function Item() { return null; };', errors: 1 },
    { code: 'TodoList.Item = function TodoListItem() { return null; };', errors: 1 },
    { code: 'TodoList.Item = () => null;', errors: 1 },
    { code: 'TodoList.Item.Loading = function Loading() { return null; };', errors: 1 },
    { code: 'function Item() { return null; }\nTodoList.Item = Item;', errors: 1 },
    { code: 'export function TodoRow() { return null; }\nTodoList.Item = TodoRow;', errors: 1 },
  ],
});

tester.run('no-abbreviation', rules['no-abbreviation'], {
  valid: [
    'const timezoneContext = read();',
    'function send(request, response) {}',
    'try { run(); } catch (error) { report(error); }',
    'class Repository { #transactionHost; constructor(transactionHost) { this.#transactionHost = transactionHost; } }',
    'const { userId, items } = command;',
    'import { ctx } from "library"; use(ctx);',
    'const payload = { ctx: 1 };',
    'items.map((item, index) => item + index);',
    'const userE = createUser();',
    { code: 'const params = read();', options: [{ allow: ['params'] }] },
  ],
  invalid: [
    { code: 'async function execute(ctx) {}', errors: 1 },
    { code: 'const txHost = host();', errors: 1 },
    { code: 'try { run(); } catch (e) { report(e); }', errors: 1 },
    { code: 'class Adapter { #repo; }', errors: 1 },
    { code: 'const { a: res } = call();', errors: 1 },
    { code: 'items.map((val, idx) => val + idx);', errors: 2 },
    { code: 'interface Options { errorMsg: string }', errors: 1 },
    { code: 'function handle(...args) {}', errors: 1 },
    {
      code: 'const params = read();',
      options: [{ abbreviations: { params: 'parameters' } }],
      errors: 1,
    },
  ],
});

tester.run('read-model-suffix', rules['read-model-suffix'], {
  valid: [
    'export interface TodoCommentThreadReadModel { readonly total: number }',
    'interface CreateMemoDependencies { readonly clock: ClockPort }',
    'type UserRecordWithId = { readonly id: string };',
    {
      code: 'export type TodoSummaryReadModel = { readonly count: number };\nexport const LIMIT = 3;',
      options: [{ exportSuffix: 'ReadModel' }],
    },
  ],
  invalid: [
    {
      code: 'export interface PreferenceSnapshot { readonly locale: string }',
      errors: [
        {
          message:
            /PreferenceSnapshot: application 타입 이름에 Record·Row·View·Snapshot 접미사를 쓰지 않는다/,
        },
      ],
    },
    { code: 'type TodoRow = { readonly id: number };', errors: 1 },
    { code: 'export type UserConsentRecord = { readonly agreed: boolean };', errors: 1 },
    { code: 'class FriendView {}', errors: 1 },
    {
      code: 'export interface TodoSummary { readonly count: number }',
      options: [{ exportSuffix: 'ReadModel' }],
      errors: [{ message: /TodoSummary: \*\.read-model\.ts가 내보내는 타입은 ReadModel로 끝낸다/ }],
    },
    {
      code: 'export type FriendSnapshot = { readonly id: string };',
      options: [{ exportSuffix: 'ReadModel' }],
      errors: [{ message: /Snapshot 접미사를 쓰지 않는다/ }],
    },
  ],
});
