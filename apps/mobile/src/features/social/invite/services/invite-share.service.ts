import type { AppLogger } from '@src/core/ports/app-logger';
import type { ClipboardGateway } from '@src/core/ports/clipboard-gateway';
import type { SocialShareGateway } from '@src/core/ports/social-share-gateway';
import type { SystemShareGateway } from '@src/core/ports/system-share-gateway';

import { INVITE_LOG_EVENT } from '../constants/invite-log-events';
import { INVITE_SHARE_IMAGE } from '../constants/invite.constants';
import type { InviteCode } from '../domains/invite-code.model';

/** 초대를 보내는 방법. 분석 이벤트 invite_link_shared.channel과 같은 값이다 */
export type InviteShareChannel = 'kakao' | 'copy_link' | 'copy_code' | 'system';

/** shared: 보냈음, copied: 링크나 코드를 복사했음, dismissed: 공유 시트를 닫았음 */
type InviteShareOutcome = 'shared' | 'copied' | 'dismissed';

export interface InviteShareResult {
  /** 실제로 쓰인 방법. 카카오톡을 못 열면 OS 공유나 복사로 바뀐다 */
  channel: InviteShareChannel;
  outcome: InviteShareOutcome;
}

/** 호출부가 사용자 언어로 만들어 넘기는 공유 문구 */
interface InviteShareCopy {
  kakaoTitle: string;
  kakaoDescription: string;
  kakaoButton: string;
  message: string;
  dialogTitle: string;
}

export interface InviteShareContent {
  inviteCode: InviteCode;
  link: string;
  copy: InviteShareCopy;
}

interface InviteShareServicePorts {
  socialShare: SocialShareGateway;
  systemShare: Pick<SystemShareGateway, 'share'>;
  clipboard: ClipboardGateway;
  logger: Pick<AppLogger, 'warn'>;
}

/** 카카오톡을 못 쓰면 OS 공유로, 그것도 안 되면 링크 복사로 이어서 사용자가 빈손으로 끝나지 않게 한다 */
export class InviteShareService {
  readonly #socialShare: SocialShareGateway;
  readonly #systemShare: Pick<SystemShareGateway, 'share'>;
  readonly #clipboard: ClipboardGateway;
  readonly #logger: Pick<AppLogger, 'warn'>;

  readonly #channels: Record<
    InviteShareChannel,
    (content: InviteShareContent) => Promise<InviteShareResult>
  > = {
    kakao: (content) => this.#shareToKakao(content),
    copy_link: (content) => this.#copyLink(content),
    copy_code: (content) => this.#copyCode(content),
    system: (content) => this.#shareToSystem(content),
  };

  constructor({ socialShare, systemShare, clipboard, logger }: InviteShareServicePorts) {
    this.#socialShare = socialShare;
    this.#systemShare = systemShare;
    this.#clipboard = clipboard;
    this.#logger = logger;
  }

  share = (channel: InviteShareChannel, content: InviteShareContent) =>
    this.#channels[channel](content);

  #shareToKakao = async (content: InviteShareContent): Promise<InviteShareResult> => {
    if (!this.#socialShare.isAvailable()) {
      return this.#shareToSystem(content);
    }

    try {
      await this.#socialShare.shareFeed({
        title: content.copy.kakaoTitle,
        description: content.copy.kakaoDescription,
        imageUrl: INVITE_SHARE_IMAGE.url,
        imageWidth: INVITE_SHARE_IMAGE.width,
        imageHeight: INVITE_SHARE_IMAGE.height,
        webUrl: content.link,
        buttonTitle: content.copy.kakaoButton,
        appLinkParams: { inviteCode: content.inviteCode },
      });
      return { channel: 'kakao', outcome: 'shared' };
    } catch (error) {
      // 카카오톡 미설치·SDK 오류는 OS 공유로 넘기므로 삼키고 경고만 남긴다
      this.#logger.warn(INVITE_LOG_EVENT.KAKAO_SHARE_FAILED, {
        reason: error instanceof Error ? error.name : 'unknown',
      });
      return this.#shareToSystem(content);
    }
  };

  #shareToSystem = async (content: InviteShareContent): Promise<InviteShareResult> => {
    try {
      const isShared = await this.#systemShare.share({
        message: content.copy.message,
        url: content.link,
        dialogTitle: content.copy.dialogTitle,
      });
      return { channel: 'system', outcome: isShared ? 'shared' : 'dismissed' };
    } catch {
      return this.#copyLink(content);
    }
  };

  #copyLink = async (content: InviteShareContent): Promise<InviteShareResult> => {
    await this.#clipboard.copy(content.link);
    return { channel: 'copy_link', outcome: 'copied' };
  };

  #copyCode = async ({ inviteCode }: InviteShareContent): Promise<InviteShareResult> => {
    await this.#clipboard.copy(inviteCode);
    return { channel: 'copy_code', outcome: 'copied' };
  };
}
