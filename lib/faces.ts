import faces from '../backend/faces.json';

/** Simli's ready-made faces. They aren't stored here, so the pictures come from Simli's site. */
export const FACES: { id: string; name: string; image: string }[] = faces;

export const faceImage = (id: string): string | undefined => FACES.find((f) => f.id === id)?.image;
