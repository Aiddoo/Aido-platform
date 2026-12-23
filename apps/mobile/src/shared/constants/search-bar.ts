import { IS_IOS_APP_ON_MAC, IS_IPAD } from '../infra/device/device-info';

// iPad(iPadOS 26.6에서 확인)·Mac은 UISearchController가 뜰 때 UIKit이 막힌 화면 단위 포커스 API를 불러 앱이 죽는다(Apple 포럼 841090). 네이티브 빌드 없이 피하려 JS 입력칸을 쓴다
export const CAN_USE_HEADER_SEARCH_BAR = !IS_IPAD && !IS_IOS_APP_ON_MAC;
