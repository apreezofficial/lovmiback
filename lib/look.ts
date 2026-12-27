import type { Character, Look } from './types.ts';

export const SKINS = ['#f6d7c3', '#e8b894', '#cf9566', '#a86b3f', '#7b4a2b', '#4f2f1f'];
export const HAIRS = ['short', 'fade', 'afro', 'curls', 'long', 'bob', 'braids', 'bun', 'hijab', 'bald'];
export const HAIR_COLORS = ['#17131a', '#4a2c1d', '#8a5a33', '#d9a860', '#b5452f', '#8d8a94', '#d46a9f', '#3f6fb5'];
export const OUTFITS = ['tee', 'hoodie', 'shirt', 'dress'];
export const OUTFIT_COLORS = ['#fdfbf7', '#22202a', '#2f5d8c', '#c4412f', '#e2a72e', '#3c7a5a', '#8a5fb8', '#e58fa9'];
export const BACKDROPS = ['#ff9f87', '#8ed6b8', '#9cc4f5', '#f5d274', '#c3b0ee', '#d6a88b'];
export const VIBES = ['funny', 'calm', 'sarcastic', 'romantic', 'nerdy', 'ambitious', 'artsy', 'sporty', 'dramatic', 'caring', 'mysterious', 'foodie'];

const pick = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)]!;

export const randomLook = (): Look => ({
  skin: pick(SKINS),
  hair: pick(HAIRS),
  hairColor: pick(HAIR_COLORS),
  outfit: pick(OUTFITS),
  outfitColor: pick(OUTFIT_COLORS),
  glasses: Math.random() < 0.3,
  backdrop: pick(BACKDROPS),
});

/** The look a page starts with. It is fixed so the server and browser draw the same thing. */
export const STARTER: Omit<Character, 'id' | 'nextTextAt' | 'unread'> = {
  name: '',
  age: 24,
  pronouns: '',
  vibe: [],
  about: '',
  chattiness: 'normal',
  pitch: 1,
  look: { skin: SKINS[3]!, hair: 'curls', hairColor: HAIR_COLORS[0]!, outfit: 'hoodie', outfitColor: OUTFIT_COLORS[4]!, glasses: false, backdrop: BACKDROPS[2]! },
};
