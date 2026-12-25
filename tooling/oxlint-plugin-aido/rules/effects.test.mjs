import { createRuleTester } from '../rule-tester.mjs';
import rules from './effects.mjs';

const tester = createRuleTester();

const REPEAT_IMPORT =
  "import { cancelAnimation, withRepeat, withTiming } from 'react-native-reanimated';\n";

tester.run('effect-cleanup', rules['effect-cleanup'], {
  valid: [
    'useEffect(() => { const timer = setTimeout(close, 300); return () => clearTimeout(timer); }, [close]);',
    'useEffect(() => { if (!isOpen) { return; } const timer = setInterval(tick, 1000); return () => clearInterval(timer); }, [isOpen]);',
    'useEffect(() => store.subscribe(listener), [store]);',
    'useEffect(() => { return AppState.addEventListener("change", onChange).remove; }, []);',
    'useFocusEffect(useCallback(() => { const { remove } = Keyboard.addListener("show", onShow); return remove; }, []));',
    'useEffect(() => { report(error); }, [error]);',
    // 이펙트 밖의 타이머는 이벤트가 시작한 것이다
    'function open() { requestAnimationFrame(() => inputRef.current?.focus()); }',
    `${REPEAT_IMPORT}useEffect(() => { offset.set(withRepeat(withTiming(1), -1)); return () => cancelAnimation(offset); }, []);`,
    // 정한 횟수만 도는 모션과 이름이 같은 Policy 메서드
    `${REPEAT_IMPORT}offset.set(withRepeat(withTiming(1), 3));`,
    'const next = TodoSchedulePolicy.withRepeat(value, -1);',
    "import { withRepeat } from './schedule';\nconst next = withRepeat(value, -1);",
  ],
  invalid: [
    {
      code: 'useEffect(() => { setTimeout(close, 300); }, [close]);',
      errors: [{ message: /setTimeout/ }],
    },
    {
      code: 'useEffect(() => { if (!isOpen) { return; } store.subscribe(listener); }, [isOpen]);',
      errors: [{ message: /subscribe/ }],
    },
    {
      code: 'useEffect(() => { load().then(() => { requestAnimationFrame(reveal); }); }, []);',
      errors: 1,
    },
    {
      // 안쪽 함수가 돌려준 값은 이펙트의 정리가 아니다
      code: 'useEffect(() => { const start = () => { return setInterval(tick, 1000); }; start(); }, []);',
      errors: 1,
    },
    {
      code: 'useFocusEffect(useCallback(() => { Keyboard.addListener("show", onShow); }, []));',
      errors: [{ message: /addListener/ }],
    },
    {
      code: "import { withRepeat as loop } from 'react-native-reanimated';\nuseEffect(() => { offset.set(loop(withTiming(1), -1)); }, []);",
      errors: [{ message: /cancelAnimation/ }],
    },
  ],
});
