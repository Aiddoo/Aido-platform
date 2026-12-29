// 아래에서 위로 쌓은 Context 층. 위층은 아래층의 public을 부르고, 아래층은 위층의 -queries만 부른다
const CONTEXT_LAYERS = [
  ["identity"],
  ["access", "weather", "app-config"],
  ["notification"],
  ["operations", "support"],
  ["billing"],
  ["social"],
  ["planning"],
  ["insights", "engagement", "ai-assistance", "notes"],
  ["voice"],
];

// 가입·내 정보·탈퇴·이용 한도처럼 여러 Context를 모아 한 요청을 끝내는 slice다. 이 밖의 slice는 위층 Module에 닿지 않는다
const COMPOSER_SLICES =
  "^src/modules/(?:identity/(?:users|sessions|linked-accounts|oauth-states|verifications)|access/feature-grants)/";
const QUERIES_MODULE = "-queries\\.module\\.ts$";

const contextLayerRules = CONTEXT_LAYERS.slice(0, -1).map((contexts, index) => ({
  name: `context-layer-${index + 1}-not-to-upper-module`,
  comment:
    "아래층이 위층의 기능 Module에 닿으면 순환이 한 줄 앞이다. 위층의 값이 필요하면 -queries Module만 부른다.",
  severity: "error",
  from: { path: `^src/modules/(?:${contexts.join("|")})/[^/]+/`, pathNot: COMPOSER_SLICES },
  to: {
    path: `^src/modules/(?:${CONTEXT_LAYERS.slice(index + 1)
      .flat()
      .join("|")})/[^/]+/.*\\.module\\.ts$`,
    pathNot: QUERIES_MODULE,
    reachable: true,
  },
}));

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    ...contextLayerRules,
    {
      name: "aido-api-subpath-only",
      comment:
        "@aido/api는 subpath(contracts/<기능>/v<n>·vocabulary·common·errors)로만 import한다. 루트 진입 파일은 없다.",
      severity: "error",
      from: {},
      to: { path: "^@aido/api$" },
    },
    {
      name: "no-circular",
      comment:
        "파일 import 순환은 ESM에서 부팅 실패로 이어진다. 타입만 도는 순환도 import 한 줄을 고치면 실행 순환이 된다. 포트나 이벤트로 끊는다.",
      severity: "error",
      from: { path: "^src/" },
      to: { circular: true },
    },
    {
      name: "platform-knows-no-module",
      comment:
        "platform은 업무 slice를 모른다. DB schema가 읽는 domain의 값 목록·VO 타입만 연다. health는 app.module만 import해 순환할 수 없어 @Public을 쓴다.",
      severity: "error",
      from: { path: "^src/platform/", pathNot: "^src/platform/health/" },
      to: {
        path: "^src/modules/",
        pathNot: "^src/modules/[^/]+/[^/]+/domain/[^/]+\\.(?:constants|vo)\\.ts$",
      },
    },
    {
      name: "queries-face-is-a-leaf",
      comment:
        "조회용 공개 파일(-queries)은 어느 층에서나 열 수 있어 기능 Module에 닿지 않는다. 닿으면 여는 쪽이 모두 순환 한 줄 앞에 선다.",
      severity: "error",
      from: { path: "-queries\\.(?:module|public)\\.ts$" },
      to: {
        path: "^src/modules/[^/]+/[^/]+/.*\\.module\\.ts$",
        pathNot: QUERIES_MODULE,
        reachable: true,
      },
    },
    {
      name: "db-enum-source-is-leaf",
      comment:
        "DB enum의 원본은 값 목록 파일에서 끝난다. 다른 파일을 끌어오면 schema가 순환하고, drizzle-kit은 #api 별칭을 따라가지 못한다.",
      severity: "error",
      from: { path: "^src/platform/database/schema/enums\\.schema\\.ts$" },
      to: { path: "^src/", pathNot: "\\.constants\\.ts$", reachable: true },
    },
    {
      name: "business-cannot-reach-implementation",
      comment: "타입과 재수출까지 따라가도 업무 규칙이 조립·외부 구현을 불러오지 않는다.",
      severity: "error",
      from: {
        path: [
          "^src/(?:modules/[^/]+/[^/]+|shared)/(?:domain|application)/",
          "^src/modules/[^/]+/[^/]+/[^/]+\\.public\\.ts$",
        ],
        pathNot: "-(?:http|persistence)\\.public\\.ts$",
      },
      to: {
        path: [
          "^src/platform/",
          "^src/modules/.+/(?:infrastructure|presentation)/",
          "^src/modules/.+\\.(?:module|providers|config)\\.ts$",
          "node_modules/(?:@nestjs/|@nestjs-cls/|drizzle-orm/|pg-boss/)",
        ],
        reachable: true,
      },
    },
    {
      name: "no-use-case-in-public-contract",
      comment: "다른 Context에는 내부 UseCase 대신 소유자가 정의한 포트만 공개한다.",
      severity: "error",
      from: { path: "^src/modules/[^/]+/[^/]+/[^/]+\\.public\\.ts$" },
      to: { path: "/application/use-cases/" },
    },
    {
      name: "cross-context-only-via-public",
      comment: "다른 Context의 기능은 용도별 공개 계약으로 참조한다.",
      severity: "error",
      from: { path: "^src/modules/([^/]+)/", pathNot: "\\.module\\.ts$" },
      to: {
        path: "^src/modules/",
        pathNot: ["^src/modules/$1/", "\\.public\\.ts$"],
      },
    },
    {
      name: "compose-contexts-through-slice-modules",
      comment: "Nest Module끼리만 다른 Context의 slice Module을 직접 조립한다.",
      severity: "error",
      from: { path: "^src/modules/([^/]+)/.+\\.module\\.ts$" },
      to: {
        path: "^src/modules/",
        pathNot: [
          "^src/modules/$1/",
          "\\.public\\.ts$",
          "^src/modules/[^/]+/[^/]+/[^/]+\\.module\\.ts$",
        ],
      },
    },
    {
      name: "http-public-only-in-http",
      severity: "error",
      from: {
        path: "^src/",
        pathNot: ["/presentation/http/", "^src/app\\.module\\.ts$", "^src/platform/health/"],
      },
      to: { path: "-http\\.public\\.ts$" },
    },
    {
      name: "persistence-public-only-in-persistence",
      comment: "다른 기능의 SQL 조각은 일괄 조회를 조립하는 영속 어댑터에서만 쓴다.",
      severity: "error",
      from: { path: "^src/", pathNot: "/infrastructure/persistence/" },
      to: { path: "-persistence\\.public\\.ts$" },
    },
    {
      name: "same-context-slice-not-to-infrastructure",
      comment:
        "같은 Context라도 다른 slice의 infrastructure는 import하지 않는다. 함께 쓰는 규칙은 소유 slice의 domain이나 <context>/shared에 둔다.",
      severity: "error",
      from: { path: "^src/modules/([^/]+)/([^/]+)/" },
      to: {
        path: "^src/modules/$1/[^/]+/infrastructure/",
        pathNot: "^src/modules/$1/$2/",
      },
    },
    {
      name: "presentation-not-to-infrastructure",
      comment:
        "presentation은 application의 UseCase·포트·Read Model만 부른다. infrastructure 구현과 상수는 import하지 않는다.",
      severity: "error",
      from: { path: "^src/modules/[^/]+/[^/]+/presentation/" },
      to: { path: "^src/modules/[^/]+/[^/]+/infrastructure/" },
    },
    {
      name: "ai-generations-knows-no-consumer",
      comment:
        "ai-generations는 그것을 쓰는 ai-assistance slice를 모른다. 작업 출력 타입은 ai-assistance/shared/domain에 둔다.",
      severity: "error",
      from: { path: "^src/modules/ai-assistance/ai-generations/" },
      to: {
        path: "^src/modules/ai-assistance/",
        pathNot: "^src/modules/ai-assistance/(ai-generations|shared)/",
      },
    },
    {
      name: "http-adapter-only-in-platform-http",
      comment:
        "HTTP 어댑터(@nestjs/platform-node) API는 platform/http에만 둔다. 요청·응답 타입은 platform/http/http-request.ts를 쓴다.",
      severity: "error",
      from: { path: "^src/", pathNot: "^src/platform/http/" },
      to: { path: "node_modules/@nestjs/platform-node/" },
    },
    {
      name: "version-folders-independent",
      comment:
        "HTTP 버전 폴더는 서로 import하지 않는다. v2를 고치다 출시된 v1 응답이 바뀐다. 함께 쓰는 규칙은 application·domain에 둔다.",
      severity: "error",
      from: { path: "^src/modules/.+/presentation/http/v([0-9]+)/" },
      to: {
        path: "^src/modules/.+/presentation/http/v[0-9]+/",
        pathNot: "/presentation/http/v$1/",
      },
    },
    {
      name: "drizzle-only-in-persistence",
      comment:
        "Drizzle 쿼리는 infrastructure/persistence에만 둔다. scheduler와 어댑터는 Reader·Repository 포트를 부른다.",
      severity: "error",
      from: {
        path: "^src/modules/",
        pathNot: "/infrastructure/persistence/",
      },
      to: {
        path: [
          "node_modules/(?:drizzle-orm/|@nestjs-cls/transactional)",
          "^src/platform/database/(?:schema/|database\\.client\\.ts$)",
        ],
      },
    },
    {
      name: "persistence-independent-of-http-contracts",
      comment: "저장 형식은 HTTP 계약이 바뀌어도 과거 행을 복원할 수 있어야 한다.",
      severity: "error",
      from: { path: "^src/modules/.+/infrastructure/persistence/" },
      to: { path: "(?:node_modules/@aido/api/|packages/api/(?:src|dist)/)contracts/" },
    },
    {
      name: "persistence-no-side-effects",
      comment:
        "저장소·매퍼는 캐시·작업 등록·이벤트 발행을 하지 않는다. 결과를 돌려주고 UseCase나 Cached 어댑터가 한다.",
      severity: "error",
      from: {
        path: "^src/modules/.+/infrastructure/persistence/",
      },
      to: {
        path: "^src/(?:platform/(?:cache|jobs|events|redis)/|shared/application/ports/(?:job-queue|domain-event-publisher)\\.port\\.ts$)",
      },
    },
    {
      name: "react-only-in-email-templates",
      comment:
        "React(React Email)는 메일 템플릿 폴더에만 둔다. 다른 곳은 템플릿이 돌려준 문자열(제목·HTML·텍스트)만 쓴다.",
      severity: "error",
      from: {
        path: "^src/",
        pathNot: "^src/modules/notification/email-messages/infrastructure/templates/",
      },
      to: { path: "node_modules/(?:react|react-dom|react-email|@react-email/[^/]+)/" },
    },
    {
      name: "email-templates-loaded-on-first-render",
      comment:
        "React Email은 부팅 때 불러오지 않는다. 템플릿 폴더 밖과 메일 클래스는 .tsx 템플릿을 import()로만 부른다.",
      severity: "error",
      from: {
        path: "^src/",
        pathNot:
          "^src/modules/notification/email-messages/infrastructure/templates/(?!email-template\\.mail\\.ts$)",
      },
      to: {
        path: "^src/modules/notification/email-messages/infrastructure/templates/[^/]+\\.tsx$",
        dependencyTypesNot: ["dynamic-import", "type-only"],
      },
    },
  ],
  options: {
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    doNotFollow: { path: "node_modules" },
    exclude: { path: "\\.spec\\.ts$" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["types", "import", "require", "node", "default"],
      extensions: [".ts", ".tsx", ".js", ".json"],
    },
    reporterOptions: { text: { highlightFocused: true } },
  },
};
