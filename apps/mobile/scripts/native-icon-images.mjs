const NATIVE_ICON_BASE_SIZE = 24;
const TAB_ICON_SCALES = [1, 2, 3];
/** Android 네이티브 헤더만 쓴다. xxxhdpi 기기가 있어 4배까지 둔다 */
const TOOLBAR_ICON_SCALES = [1, 2, 3, 4];

const TAB_ICONS = {
  todo: 'ic_tab_todo',
  'todo-selected': 'ic_tab_todo_selected',
  memo: 'ic_tab_memo',
  'memo-selected': 'ic_tab_memo_selected',
  mypage: 'ic_tab_mypage',
  'mypage-selected': 'ic_tab_mypage_selected',
  search: 'ic_search',
  'search-selected': 'ic_tab_search_selected',
};

const TOOLBAR_ICONS = {
  add: 'ic_plus',
  ai: 'ic_ai',
  back: 'ic_arrow_left',
  bell: 'ic_duo_bell',
  'bell-unread': 'ic_bell_unread',
  block: 'ic_block',
  check: 'ic_checkmark',
  'check-square': 'ic_check_square',
  close: 'ic_close',
  edit: 'ic_pen',
  flag: 'ic_flag',
  more: 'ic_more',
  'note-add': 'ic_note_add',
  pin: 'ic_pin',
  'pin-filled': 'ic_pin_filled',
  refresh: 'ic_refresh',
  search: 'ic_search',
  share: 'ic_share',
  ticket: 'ic_ticket',
  trash: 'ic_trash',
};

function listImages({ icons, directory, scales }) {
  return Object.entries(icons).flatMap(([name, source]) =>
    scales.map((scale) => ({
      sourcePath: `assets/icons/${source}.svg`,
      outputPath: `assets/${directory}/${name}${scale === 1 ? '' : `@${scale}x`}.png`,
      size: NATIVE_ICON_BASE_SIZE * scale,
      density: 72 * scale,
    })),
  );
}

export const NATIVE_ICON_IMAGES = [
  ...listImages({ icons: TAB_ICONS, directory: 'tab-icons', scales: TAB_ICON_SCALES }),
  ...listImages({ icons: TOOLBAR_ICONS, directory: 'toolbar-icons', scales: TOOLBAR_ICON_SCALES }),
];
