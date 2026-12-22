/**
 * The rooms of the black and white Ultra Pro Max colours: polished stone and silk, rendered in Blender (as the top bars'
 * metal), each in two lights, and small for the colour's picture. Only the chosen colour's own is ever loaded.
 */
const FILES = import.meta.glob<string>('../assets/room31/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** `rm` of a colour (approved-colours30.json) names its room; 'none' in every colour without one. */
export function room31(name: string, picture: 1 | 2 | 's'): string | undefined {
  return FILES[`../assets/room31/${name}-${String(picture)}.webp`];
}
