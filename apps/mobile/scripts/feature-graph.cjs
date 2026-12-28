// feature 층 표와 dependency-cruiser 리포터. 규칙(.dependency-cruiser.cjs)과 리포터가 같은 표를 읽는다.
// 모듈 import 규칙은 dependency-cruiser가 보고, 이 리포터는 규칙으로 쓸 수 없는 feature 그래프만 본다:
// di-context 훅이 돌려주는 값의 주인 feature, 기능 사이의 순환, 컴포넌트·훅 하나만 쓰는 파일(경고).
//   depcruise src app --config .dependency-cruiser.cjs --output-type plugin:$PWD/scripts/feature-graph.cjs
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { Graph, alg } = require('@dagrejs/graphlib');

// 서버 모듈 이름의 업무 영역. 이 아래는 `영역/기능` 두 단계, 나머지는 한 단계 feature다
const FEATURE_AREAS = [
  'app-config',
  'assistant',
  'billing',
  'device',
  'engagement',
  'identity',
  'insights',
  'notes',
  'planning',
  'social',
  'support',
];

// 층이 낮을수록 아래다. core·shared(0)가 맨 아래, app·bootstrap이 맨 위다. 근거는 docs/architecture/structure.md#층과-의존
const FEATURE_LAYERS = {
  'identity/auth': 1,
  'identity/user': 1,
  'identity/preference': 1,
  'identity/consent': 1,
  'billing/subscription': 1,
  'support/inquiry': 1,
  'app-config/app-version': 1,
  'device/app-icon': 1,
  'planning/todo': 2,
  'planning/category': 2,
  'device/coachmark': 2,
  'device/store-review': 2,
  voice: 3,
  'planning/todo-import': 3,
  'engagement/comment': 3,
  'social/nudge': 3,
  'social/moderation': 3,
  'assistant/suggestion': 3,
  'insights/achievement': 3,
  'insights/report': 3,
  'app-config/whats-new': 3,
  'device/widget': 3,
  'planning/composer': 4,
  'notes/memo': 4,
  weather: 4,
  notification: 4,
  'social/friend': 4,
  'social/invite': 4,
  'device/activation': 4,
};

const FEATURE_PATTERN = `(?:${FEATURE_AREAS.join('|')})/[^/]+|[^/]+`;
const FEATURE_PATH = new RegExp(`^src/features/(${FEATURE_PATTERN})/`, 'u');
const TEST_PATH = /\.(?:spec|test)\.[cm]?[jt]sx?$|\/__tests__\//u;
const DI_CONTEXT_FILE = 'src/bootstrap/providers/di-context.tsx';
const DI_CONTEXT_MODULE = '@src/bootstrap/providers/di-context';

function getFeatureName(path) {
  return FEATURE_PATH.exec(path)?.[1] ?? null;
}

function loadTypeScript() {
  return require('typescript');
}

/** `return useDI().field` 한 줄이면 field, 아니면 null */
function getReturnedDiField(ts, declaration) {
  const statements = declaration.body?.statements ?? [];
  const [statement] = statements;
  if (
    statements.length !== 1 ||
    !ts.isReturnStatement(statement) ||
    statement.expression == null ||
    !ts.isPropertyAccessExpression(statement.expression)
  ) {
    return null;
  }
  const { expression, name } = statement.expression;
  return ts.isCallExpression(expression) &&
    ts.isIdentifier(expression.expression) &&
    expression.expression.text === 'useDI'
    ? name.text
    : null;
}

function parse(ts, path) {
  return ts.createSourceFile(
    path,
    readFileSync(path, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    path.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
}

function getLine(sourceFile, node) {
  return sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1;
}

/**
 * di-context의 `use{X}` 훅이 돌려주는 값의 주인 feature. `DIContainer` 필드 타입을 import한 경로에서 읽어
 * 컨테이너가 바뀌면 함께 바뀐다. 주인이 feature가 아니면(core·shared·bootstrap) 담지 않는다
 */
function loadDiHookOwners(ts, root, errors) {
  const sourceFile = parse(ts, resolve(root, DI_CONTEXT_FILE));
  const typeModules = new Map();
  const fieldTypes = new Map();
  const hookFields = new Map();
  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement)) {
      const bindings = statement.importClause?.namedBindings;
      if (bindings != null && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          typeModules.set(element.name.text, statement.moduleSpecifier.text);
        }
      }
    } else if (ts.isInterfaceDeclaration(statement) && statement.name.text === 'DIContainer') {
      for (const member of statement.members) {
        if (
          ts.isPropertySignature(member) &&
          ts.isIdentifier(member.name) &&
          member.type != null &&
          ts.isTypeReferenceNode(member.type) &&
          ts.isIdentifier(member.type.typeName)
        ) {
          fieldTypes.set(member.name.text, member.type.typeName.text);
        }
      }
    } else if (
      ts.isFunctionDeclaration(statement) &&
      statement.name != null &&
      /^use[A-Z]/u.test(statement.name.text) &&
      statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
    ) {
      const field = getReturnedDiField(ts, statement);
      if (field == null) {
        errors.push(
          `${DI_CONTEXT_FILE}:${getLine(sourceFile, statement)} di-context의 ${statement.name.text}는 \`return useDI().필드\` 한 줄로 씁니다. 층 검사가 돌려주는 값의 주인을 읽어야 합니다.`,
        );
      } else {
        hookFields.set(statement.name.text, field);
      }
    }
  }
  const owners = new Map();
  for (const [hook, field] of hookFields) {
    const moduleName = typeModules.get(fieldTypes.get(field)) ?? '';
    const owner = moduleName.startsWith('@src/features/')
      ? getFeatureName(`src/features/${moduleName.slice('@src/features/'.length)}`)
      : null;
    if (owner != null) {
      owners.set(hook, owner);
    }
  }
  return owners;
}

/** 타입이 아닌 이름으로 가져온 DI 훅과 그 줄 */
function getDiHookImports(ts, path) {
  const sourceFile = parse(ts, path);
  return sourceFile.statements.flatMap((statement) => {
    const clause = ts.isImportDeclaration(statement) ? statement.importClause : undefined;
    if (
      clause == null ||
      clause.isTypeOnly ||
      statement.moduleSpecifier.text !== DI_CONTEXT_MODULE ||
      clause.namedBindings == null ||
      !ts.isNamedImports(clause.namedBindings)
    ) {
      return [];
    }
    return clause.namedBindings.elements
      .filter((element) => !element.isTypeOnly)
      .map((element) => ({
        hook: (element.propertyName ?? element.name).text,
        line: getLine(sourceFile, statement),
      }));
  });
}

function checkFeatureGraph(modules, root) {
  const errors = [];
  const ts = loadTypeScript();
  const diHookOwners = loadDiHookOwners(ts, root, errors);
  const graph = new Graph({ directed: true });

  for (const module of modules) {
    const owner = getFeatureName(module.source);
    if (owner == null || TEST_PATH.test(module.source)) {
      continue;
    }
    for (const dependency of module.dependencies) {
      const target = getFeatureName(dependency.resolved);
      if (target != null && target !== owner) {
        graph.setEdge(owner, target);
      }
    }
    const usesDiContext = module.dependencies.some(
      (dependency) =>
        dependency.resolved === DI_CONTEXT_FILE &&
        !dependency.dependencyTypes.includes('type-only'),
    );
    if (!usesDiContext) {
      continue;
    }
    for (const { hook, line } of getDiHookImports(ts, resolve(root, module.source))) {
      const target = diHookOwners.get(hook);
      if (target == null || target === owner) {
        continue;
      }
      graph.setEdge(owner, target);
      const location = `${module.source}:${line}`;
      const ownerLayer = FEATURE_LAYERS[owner];
      const targetLayer = FEATURE_LAYERS[target];
      if (ownerLayer == null || targetLayer == null) {
        errors.push(
          `${location} ${ownerLayer == null ? owner : target}의 층이 정해지지 않았습니다. scripts/feature-graph.cjs의 FEATURE_LAYERS와 docs/architecture/structure.md의 층 표에 더하세요.`,
        );
      } else if (ownerLayer < targetLayer) {
        errors.push(
          `${location} 위층 ${target}의 값을 ${hook}로 꺼냅니다. 위층의 Service·저장소는 쓰지 않습니다. 이벤트로 알리거나 app/에서 조립해 인자로 넘기세요.`,
        );
      }
    }
  }

  for (const members of alg.findCycles(graph)) {
    errors.push(
      `${members.toSorted().join(', ')}: 기능 사이에 순환 의존이 있습니다. 한쪽의 변경 처리를 포트로 받고 bootstrap에서 연결하세요.`,
    );
  }
  return errors;
}

const LOCAL_ONLY_CANDIDATE = /^src\/features\/.+\/(?:components|hooks)\/.+\.tsx?$/u;
// route·bootstrap이 쓰는 파일은 기능의 공개 면이라 따로 둔다. 컴포넌트·훅 하나만 쓰면 그 파일의 지역 조각이다
const COMPONENT_OR_HOOK_IMPORTER = /^src\/(?:features|shared)\/.+\/(?:components|hooks)\//u;
// 한 파일만 쓰지만 따로 두는 파일과 이유. 새 파일은 경고하고, 더는 해당하지 않는 파일은 목록에서 지우라고 실패한다.
// `/`로 끝나는 항목은 그 폴더 아래 전부다. 같은 이유로 따로 두는 파일 묶음(Skia 장면 레이어)을 한 줄로 적는다
const ALLOWED_LOCAL_ONLY_FILES = {
  'src/features/billing/subscription/components/premium-scene.tsx':
    '말하기·녹음·리포트의 예시 화면과 글자 크기 처리를 구독 선택·결제 상태에서 분리한다.',
  'src/features/billing/subscription/components/premium-upsell.tsx':
    '권한 훅은 진입을 판단하고 이 시트는 남은 양과 갱신 시점, 구독으로 가는 동작을 표시한다.',
  'src/features/billing/subscription/components/subscription-billing-list.tsx':
    '요금·갱신·결제 경로를 표시하는 행과 로딩 화면이 영수증 화면의 조회 경계 안에서 바뀐다.',
  'src/features/engagement/comment/components/todo-comment-heart-flight.tsx':
    '하트 경로와 Skia 애니메이션의 시작·종료를 댓글 작성 세션과 분리한다.',
  'src/features/engagement/comment/components/todo-comment-like-button.tsx':
    '좋아요의 동작 줄이기와 하트 애니메이션을 해당 버튼이 관리한다.',
  'src/features/engagement/comment/components/todo-comment-row.tsx':
    '댓글 한 줄의 편집·접근성·메뉴 상태를 답글 페이지 조회와 목록 스크롤에서 분리한다.',
  'src/features/engagement/comment/hooks/use-todo-comment-actions.ts':
    '메뉴와 스크린 리더의 동작을 함께 정한다. 수정 폼과 신고·차단 이동을 행 레이아웃과 분리한다.',
  'src/features/identity/consent/components/ai-consent-action.tsx':
    '활동 리포트가 사용자 동의의 절차와 버튼 상태를 직접 관리하지 않도록 identity에서 공개한다.',
  'src/features/planning/category/components/category-color-picker.tsx':
    '색상 조절 중 포인터와 미리보기 상태를 확정된 색상 입력과 분리한다.',
  'src/features/planning/todo-import/components/calendar-source-list.tsx':
    '기기 캘린더의 계정별 선택 목록과 갱신 상태를 가져오기 기간 폼과 분리한다.',
  'src/features/planning/todo-import/components/category-target-bottom-sheet.tsx':
    '여는 훅은 시트의 결과를 전달하고, 검색·카테고리 추가·한도 조회는 열린 시트에서만 실행한다.',
  'src/features/planning/todo/components/calendar/calendar-completion-marks.tsx':
    '날짜 칸의 배치와 완료 도장의 진입·회전 애니메이션 수명을 분리한다.',
  'src/features/planning/todo/components/calendar/calendar-year-overview.tsx':
    '출시 안내가 달력의 캔버스와 날짜 배치를 직접 가져오지 않도록 planning에서 연간 미리보기를 제공한다.',
  'src/features/planning/todo/components/calendar/calendar-year-pictures.ts':
    '연간 달력의 숫자 경로와 그림 기록을 캔버스의 배치·그리기에서 분리한다.',
  'src/features/planning/todo/components/calendar/completion-mark-pictures.ts':
    '도장의 Skia 그림을 기록하는 작업과 프레임마다 그림을 표시하는 작업을 분리한다.',
  'src/features/planning/todo/components/my-todo-row.tsx':
    '할 일 한 줄의 완료·하위 항목·상세 이동을 카테고리 전체의 정렬과 분리한다.',
  'src/features/planning/todo/components/todo-day-summary/todo-day-summary-background.tsx':
    '실과 타래가 움직이는 배경의 경로와 애니메이션을 요약 수치 표시와 분리한다.',
  'src/features/planning/todo/components/todo-facts.tsx':
    '기간·반복·알림을 자체 조회한다. 상세 요약이 먼저 표시돼도 이 영역만 로딩할 수 있다.',
  'src/features/planning/todo/components/todo-reminder-picker.tsx':
    '알림 여러 개를 편집하는 휠과 시트 높이를 할 일 시각 편집과 분리한다.',
  'src/features/planning/todo/components/todo-repeat-preview.tsx':
    '반복 날짜를 그리는 경로와 애니메이션을 규칙 편집 폼에서 분리한다.',
  'src/features/planning/todo/hooks/use-format-spoken-schedule.ts':
    '음성 기능이 할 일의 내부 표시 규칙을 가져오지 않도록 planning에서 시간 설정과 일정 문구를 함께 제공한다.',
  'src/features/voice/components/quick-voice-note-bottom-sheet.tsx':
    '마이크와 키보드가 전환되는 동안 시트의 초점과 표시 상태를 고양이 말풍선에서 분리한다.',
  'src/features/app-config/whats-new/components/voice-demo.tsx':
    '2.0.0 소개만 쓴다. 말하기와 녹음을 장면마다 돌려 보이는 스스로 완결된 예시라, 단계 흐름을 가진 소개 파일에 합치면 800줄이 넘는다. 소개를 지울 때 함께 지운다',
  'src/features/app-config/whats-new/components/widgets-demo.tsx':
    '2.0.0 소개만 쓴다. 위젯 셋을 앱 부품으로 줄여 그리는 스스로 완결된 장면이라, 단계 흐름을 가진 소개 파일에 합치면 800줄이 넘는다. 소개를 지울 때 함께 지운다',
  'src/features/planning/composer/components/todo-create-form.tsx':
    '만들기 시트만 쓴다. 시트는 주소·복제·초안에서 처음 값을 정하는 일이고 이 파일은 폼과 저장이라, 합치면 한 파일이 700줄을 넘고 두 가지 일이 섞인다',
  'src/features/planning/composer/hooks/use-create-pasted-todos.ts':
    '만들기 폼만 쓴다. 붙여 넣은 여러 줄을 나눌지 묻고 한 번에 만드는 흐름(같은 글은 같은 요청으로 다시 보내기)이 폼의 저장과 따로 끝나는 일이다',
  'src/features/weather/hooks/use-reschedule-todos.ts':
    '날씨 옮기기 시트만 쓴다. 고른 할 일을 함께 옮기고 일부만 실패했을 때를 정하는 흐름이라, 500줄 가까운 시트 화면과 나눠 둔다',
  'src/features/weather/components/weather-scene-canvas/':
    '하늘 장면(weather-scene-canvas)과 그 레이어(구름·비·눈·번개·밤하늘 등)다. 레이어마다 셰이더·입자·경로 수명을 스스로 갖는 완결된 Skia 그리기 부품이고 Canvas 안에서 도는 코드라, 장면 파일에 합치면 3,000줄이 넘는다',
  'src/features/insights/report/components/completion-hour-chart.tsx':
    '활동 리포트의 시간별 차트다. 차트의 좌표와 터치 처리를 본문 레이아웃과 분리한다',
  'src/features/insights/report/components/this-week-record-chart.tsx':
    '리포트 목록의 주간 기록 차트다. 목록과 독립된 차트의 요일별 표시 규칙을 한곳에 둔다',
  'src/features/insights/report/components/completion-trend-line.tsx':
    '리포트 목록의 최근 카드만 쓴다. 주별 완료율을 받은 값만으로 그리는 스스로 완결된 Skia 추세선 차트(경로 수명·밀기·접근성 조절)라 목록 파일에 합치면 900줄이 넘는다',
  'src/features/weather/components/weather-dial.tsx':
    '상세 격자만 쓴다. 나침반·기압계를 받은 값만으로 그리는 스스로 완결된 SVG 다이얼이다',
  'src/features/weather/components/weather-sun-moon/weather-sun-arc.tsx':
    '해와 달 카드만 쓴다. 해의 길과 지금 위치를 받은 값만으로 그리는 스스로 완결된 차트다',
  'src/features/weather/components/weather-sun-moon/weather-moon-icon.tsx':
    '해와 달 카드만 쓴다. 달의 위상을 받은 값만으로 그리는 스스로 완결된 그림이다',
  'src/features/engagement/comment/components/todo-comment-thread-list.tsx':
    '상세 칸(todo-comment-pane)만 쓴다. 칸은 세션·경계·작성 바 조립이고 이 파일은 목록·정렬·묶음·답글·키보드 스크롤이라, 합치면 한 파일이 1,000줄을 넘어 위에서 아래로 읽히지 않는다',
  'src/features/planning/todo/components/calendar/calendar-title-bar.tsx':
    '피드 달력만 쓴다. 가장 긴 제목을 그리기 전에 재어 한 줄·두 줄 배치를 정하는 측정 부품이라, 쪽 넘김·칸을 가진 달력에 합치면 한 파일이 800줄에 가깝고 두 가지 일이 섞인다',
  'src/features/notification/components/todo-time-push-notice.tsx':
    '할 일 작성 칩(planning/composer)만 쓴다. 알림 권한 조회와 권한 단계(usePushPermissionAction)로 그리는 조각이라 그 기능 파일로 옮기면 작성기가 알림 기능의 권한 조회·단계를 직접 갖게 된다',
  'src/features/planning/todo/components/todo-schedule-summary.tsx':
    '계획 검토 카드(voice)만 쓴다. 할 일의 view-model(기간·시각·반복 문구)로 그리는 조각이라 음성 파일로 옮기면 다른 기능의 utils를 import하게 된다',
  'src/features/voice/components/talking-yarn.tsx':
    '고양이 말풍선만 쓴다. 말소리에 맞춰 실이 흔들리는 스스로 완결된 Skia 그림이다',
  'src/features/voice/components/quick-voice-review.tsx':
    '빠른 말하기의 쪽지만 쓴다. 카테고리를 스스로 조회하는 경계 안쪽이라, 합치면 쪽지마다 고르는 파일이 조회까지 갖게 된다',
  'src/features/voice/components/mic-blocked-note.tsx':
    '빠른 말하기의 쪽지만 쓴다. 듣지 못한 까닭마다 문구와 나갈 길을 고르고 OS 설정을 여는 쪽지다',
  'src/features/voice/components/quota-used-up-note.tsx':
    '빠른 말하기의 쪽지만 쓴다. 남은 횟수와 구독 확인을 스스로 조회하는 쪽지다',
  'src/features/voice/components/added-todos-notice.tsx':
    '고양이 말풍선만 쓴다. 말풍선과 위쪽 알림이 같은 되돌리기를 그리고, 다 적은 할 일의 일정 문구를 스스로 만든다',
  'src/features/voice/hooks/use-quick-voice-listening.ts':
    '빠른 말하기만 쓴다. 권한·마이크·언어·자리 떠남을 갖는 한 단계라, 합치면 use-quick-voice가 1,100줄을 넘는다',
  'src/features/voice/hooks/use-quick-voice-split.ts':
    '빠른 말하기만 쓴다. 동의·한도·AI 요청을 갖는 한 단계라, 합치면 use-quick-voice가 1,100줄을 넘는다',
  'src/features/voice/hooks/use-quick-voice-add.ts':
    '빠른 말하기만 쓴다. 저장 요청과 되돌리기를 갖는 한 단계라, 합치면 use-quick-voice가 1,100줄을 넘는다',
  'src/features/voice/hooks/use-quick-voice-sheet.ts':
    '빠른 말하기의 쪽지만 쓴다. 네이티브 시트가 닫히는 동안의 순서를 숨기는 훅이라, 그리는 파일에 합치면 무엇을 보이는지가 묻힌다',
  'src/features/voice/hooks/use-listen-request.ts':
    '고양이만 쓴다. 주소로 온 말하기 요청을 한 번만 받는 훅이다',
};

/** 운영 importer가 컴포넌트·훅 하나뿐이고 자체 테스트가 없는 기능 components/·hooks/ 파일과 그 importer */
function listLocalOnlyFiles(modules) {
  return modules.flatMap((module) => {
    if (!LOCAL_ONLY_CANDIDATE.test(module.source) || TEST_PATH.test(module.source)) {
      return [];
    }
    const dependents = module.dependents ?? [];
    if (dependents.some((dependent) => TEST_PATH.test(dependent))) {
      return [];
    }
    return dependents.length === 1 && COMPONENT_OR_HOOK_IMPORTER.test(dependents[0])
      ? [{ source: module.source, importer: dependents[0] }]
      : [];
  });
}

/** 이유를 적은 항목이 그 파일을 가리키는가. `/`로 끝나는 항목은 그 폴더 아래 파일 전부를 가리킨다 */
function isAllowedBy(allowance, source) {
  return allowance.endsWith('/') ? source.startsWith(allowance) : source === allowance;
}

/**
 * 한 곳만 쓰는데 따로 둔 파일(경고). 이유를 적어 둔 파일(`allowed`)은 뺀다.
 * 한 곳만 쓰는 조각은 쓰는 파일 안에 둔다(docs/architecture/ui.md#네임스페이스지역-컴포넌트)
 */
function findLocalOnlyFiles(modules, allowed = ALLOWED_LOCAL_ONLY_FILES) {
  const allowances = Object.keys(allowed);
  return listLocalOnlyFiles(modules)
    .filter(({ source }) => !allowances.some((allowance) => isAllowedBy(allowance, source)))
    .map(
      ({ source, importer }) =>
        `${source}: ${importer} 하나만 씁니다. 그 파일의 지역 컴포넌트·훅이나 네임스페이스 조각으로 옮기세요.`,
    );
}

/**
 * 이유를 적어 둔 파일이 더는 한 곳만 쓰는 파일이 아니면(쓰는 곳이 늘었거나 자체 테스트가 생겼거나 사라졌으면) 지우게 한다.
 * 폴더 항목은 그 아래에 한 곳만 쓰는 파일이 하나도 남지 않았을 때 낡은 것이다
 */
function findStaleLocalOnlyAllowances(modules, allowed = ALLOWED_LOCAL_ONLY_FILES) {
  const localOnly = listLocalOnlyFiles(modules).map(({ source }) => source);
  return Object.keys(allowed)
    .filter((allowance) => !localOnly.some((source) => isAllowedBy(allowance, source)))
    .map(
      (allowance) =>
        `${allowance}: 이제 컴포넌트·훅 하나만 쓰는 파일이 아닙니다. scripts/feature-graph.cjs의 ALLOWED_LOCAL_ONLY_FILES에서 지우세요.`,
    );
}

function formatViolation({ rule, from, to }, comments) {
  const comment = comments.get(rule.name);
  return `  ${rule.severity} ${rule.name}: ${from} → ${to}${comment == null ? '' : `\n    ${comment}`}`;
}

/** dependency-cruiser 리포터. 규칙 위반과 feature 그래프 위반을 함께 내고 하나라도 있으면 실패한다. 지역 파일 경고는 실패시키지 않고, 낡은 예외만 실패시킨다 */
function report(result) {
  const { modules, summary } = result;
  // 리포터 등록 때 dependency-cruiser가 빈 결과로 한 번 불러 모양을 확인한다
  if (modules.length === 0) {
    return { output: '', exitCode: 0 };
  }
  const comments = new Map(
    (summary.ruleSetUsed?.forbidden ?? []).map((rule) => [rule.name, rule.comment]),
  );
  const violations = summary.violations.filter(({ rule }) => rule.severity !== 'ignore');
  const graphErrors = checkFeatureGraph(modules, process.cwd());
  const staleAllowances = findStaleLocalOnlyAllowances(modules);
  const warnings = findLocalOnlyFiles(modules).map(
    (warning) => `  warn local-only-file: ${warning}`,
  );
  const lines = [
    ...violations.map((violation) => formatViolation(violation, comments)),
    ...graphErrors.map((error) => `  error feature-graph: ${error}`),
    ...staleAllowances.map((error) => `  error local-only-file: ${error}`),
  ];
  const total = violations.length + graphErrors.length + staleAllowances.length;
  const stats = `${summary.totalCruised} modules, ${summary.totalDependenciesCruised} dependencies cruised`;
  const warningOutput = warnings.length === 0 ? '' : `${warnings.join('\n')}\n\n`;
  return total === 0
    ? { output: `${warningOutput}✔ no dependency violations found (${stats})\n`, exitCode: 0 }
    : {
        output: `${warningOutput}${lines.join('\n')}\n\n✘ ${total} dependency violations (${stats})\n`,
        exitCode: 1,
      };
}

module.exports = report;
module.exports.FEATURE_LAYERS = FEATURE_LAYERS;
module.exports.FEATURE_PATTERN = FEATURE_PATTERN;
module.exports.findLocalOnlyFiles = findLocalOnlyFiles;
module.exports.checkFeatureGraph = checkFeatureGraph;
module.exports.findStaleLocalOnlyAllowances = findStaleLocalOnlyAllowances;
