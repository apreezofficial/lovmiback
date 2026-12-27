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

export interface Character {
  id: string;
  name: string;
  age: number;
  pronouns: string;
  vibe: string[];
  about: string;
  chattiness: Chattiness;
  look: Look;
  /** Speaking pitch on calls. 1 is normal. */
  pitch: number;
  /** When they will text on their own, in milliseconds since 1970. */
  nextTextAt: number;
  unread: number;
}

export interface Message {
  id: string;
  from: 'me' | 'them';
  text: string;
  at: number;
  /** Said out loud on a video call, so not shown as a text. */
  spoken?: boolean;
  /** Set on the note left in the chat after a call. */
  callSeconds?: number;
}

/** `first` means they are texting without being texted. */
export type Mode = 'reply' | 'first' | 'call';

export interface ChatRequest {
  character: Pick<Character, 'name' | 'age' | 'pronouns' | 'vibe' | 'about'>;
  history: Pick<Message, 'from' | 'text'>[];
  mode: Mode;
  /** The user's local time in words. */
  localTime: string;
}
