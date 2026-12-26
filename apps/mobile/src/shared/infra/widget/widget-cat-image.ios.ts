import seatedCatImage from '@assets/images/mascot/mascot-seated.webp';
import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';
import { widgetsDirectory } from 'expo-widgets';

/** 그림을 바꾸면 이름도 바꾼다. 같은 이름이 있으면 다시 옮기지 않는다 */
const CAT_IMAGE_FILE_NAME = 'aido-widget-cat-1.webp';

/** 위젯 확장은 앱 번들의 그림을 읽지 못해 App Group 폴더로 옮긴 파일을 준다. 옮기지 못하면 null이고 다음 쓰기에서 다시 옮긴다 */
export async function getWidgetCatImageUri(): Promise<string | null> {
  // App Group이 없는 빌드에서는 폴더가 없다
  if (!widgetsDirectory) {
    return null;
  }
  try {
    const target = new File(widgetsDirectory, CAT_IMAGE_FILE_NAME);
    if (target.exists) {
      return target.uri;
    }
    const { localUri } = await Asset.fromModule(seatedCatImage).downloadAsync();
    if (localUri == null) {
      return null;
    }
    await new File(localUri).copy(target);
    return target.uri;
  } catch {
    // 그림은 꾸밈이라 위젯의 숫자와 할 일을 막지 않는다
    return null;
  }
}
