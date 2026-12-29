import { useLocalSearchParams, useNavigation } from 'expo-router';
import type { NavigationProp, ParamListBase } from 'expo-router/react-navigation';
import { z } from 'zod';

type RouteParamUpdate<TSchema extends z.ZodObject> = {
  [Name in keyof z.output<TSchema>]?: z.output<TSchema>[Name] | undefined;
};

// 전역 router.setParams는 비동기 작업 중 다른 화면이 열리면 그 화면에 쓴다.
function useScreenParams() {
  const params = useLocalSearchParams();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  return { params, navigation };
}

export function useView<TSchema extends z.ZodType<string>>(
  key: string,
  schema: z.ZodCatch<TSchema>,
) {
  const { params, navigation } = useScreenParams();
  const view = schema.parse(params[key]);
  const setView = (next: z.output<TSchema>) => navigation.setParams({ [key]: next });

  return [view, setView] as const;
}

export function useRouteParams<TSchema extends z.ZodObject>(schema: TSchema) {
  const { params, navigation } = useScreenParams();
  const values = schema.parse(params);
  const setParams = (next: RouteParamUpdate<TSchema>) =>
    navigation.setParams(encodeRouteParams(schema, next));

  return [values, setParams] as const;
}

function encodeRouteParams<TSchema extends z.ZodObject>(
  schema: TSchema,
  next: RouteParamUpdate<TSchema>,
) {
  const encoded: Record<string, unknown> = z.encode(schema.partial(), next);

  // setParams는 얕게 병합한다. 코덱이 생략한 삭제 키도 undefined로 전달해야 한다.
  return Object.fromEntries(
    Object.keys(next).map((key) => {
      const value = encoded[key];
      return [key, typeof value === 'string' ? value : undefined] as const;
    }),
  );
}
