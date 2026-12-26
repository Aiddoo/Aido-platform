import { EntityId } from "#api/shared/domain/model/entity-id";

// 앱이 기기에 둔 녹음의 id. 서버는 녹음을 저장하지 않아 뜻을 읽지 않고 알림에 그대로 싣는다
export class VoiceNoteId extends EntityId<string> {
  static reconstitute(value: string): VoiceNoteId {
    return new VoiceNoteId(value);
  }
}
