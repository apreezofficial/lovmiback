export interface Look {
  skin: string;
  hair: string;
  hairColor: string;
  outfit: string;
  outfitColor: string;
  glasses: boolean;
  backdrop: string;
}

export type Chattiness = 'shy' | 'normal' | 'chatty';

/** What the user designs. */
export interface Draft {
  name: string;
  age: number;
  pronouns: string;
  vibe: string[];
  about: string;
  chattiness: Chattiness;
  look: Look;
  /** One of Simli's realistic faces, or empty for the cartoon. */
  face: string;
  /** Speaking pitch on calls. 1 is normal. */
  pitch: number;
}

/** Times are in milliseconds since 1970, by the server's clock. */
export interface Character extends Draft {
  id: string;
  unread: number;
  /** Why the last reply failed, or empty. */
  error: string;
  typing: boolean;
  onlineAt: number;
  /** When they last read the chat. */
  readAt: number;
}

export interface Message {
  id: string;
  characterId: string;
  from: 'me' | 'them';
  text: string;
  at: number;
  /** Said out loud on a video call, so not shown as a text. */
  spoken: boolean;
  /** Set on the note left in the chat after a call. */
  callSeconds: number | null;
}
