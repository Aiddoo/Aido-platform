const NATIVE_ICON_BASE_SIZE = 24;
const TAB_ICON_SCALES = [1, 2, 3];
/** Android 네이티브 헤더만 쓴다. xxxhdpi 기기가 있어 4배까지 둔다 */
const TOOLBAR_ICON_SCALES = [1, 2, 3, 4];

const TAB_ICONS = { todo: 'ic_tab_todo', mypage: 'ic_tab_mypage' };
const SELECTED_TAB_ICONS = { 'todo-selected': 'ic_tab_todo', 'mypage-selected': 'ic_tab_mypage' };

const TOOLBAR_ICONS = {
  add: 'ic_toolbar_plus',
  back: 'ic_arrow_back',
  bell: 'ic_bell',
  'bell-unread': 'ic_bell_unread',
  block: 'ic_block',
  close: 'ic_close',
  flag: 'ic_flag',
  more: 'ic_more',
  refresh: 'ic_refresh',
  search: 'ic_search',
  share: 'ic_share',
  ticket: 'ic_ticket',
  trash: 'ic_trash',
};

function listImages({ icons, directory, scales, hasFace = false }) {
  return Object.entries(icons).flatMap(([name, source]) =>
    scales.map((scale) => ({
      sourcePath: `assets/icons/${source}.svg`,
      outputPath: `assets/${directory}/${name}${scale === 1 ? '' : `@${scale}x`}.png`,
      size: NATIVE_ICON_BASE_SIZE * scale,
      density: 72 * scale,
      hasFace,
    })),
  );
}

export const NATIVE_ICON_IMAGES = [
  ...listImages({ icons: TAB_ICONS, directory: 'tab-icons', scales: TAB_ICON_SCALES }),
  ...listImages({
    icons: SELECTED_TAB_ICONS,
    directory: 'tab-icons',
    scales: TAB_ICON_SCALES,
    hasFace: true,
  }),
  ...listImages({ icons: TOOLBAR_ICONS, directory: 'toolbar-icons', scales: TOOLBAR_ICON_SCALES }),
];
