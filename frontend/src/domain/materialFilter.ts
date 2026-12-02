import type { ColorFamily, Material } from './types';

/** Display order for colour filters. */
export const COLOR_FAMILIES: ColorFamily[] = ['white', 'beige', 'grey', 'black', 'brown', 'blue', 'green'];

export const COLOR_LABELS: Record<ColorFamily, string> = {
  white: 'White', beige: 'Beige', grey: 'Grey', black: 'Black', brown: 'Brown', blue: 'Blue', green: 'Green',
};

/** Colour families that at least one material has, in display order. */
export function availableColorFamilies(materials: Material[]): ColorFamily[] {
  return COLOR_FAMILIES.filter((c) => materials.some((m) => m.colorFamily === c));
}

/** Every search word must match the material's name, type or colour (descriptions are ignored to avoid noisy hits). */
export function filterMaterials(materials: Material[], query: string, color: ColorFamily | 'all'): Material[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return materials.filter((m) => {
    if (color !== 'all' && m.colorFamily !== color) return false;
    const haystack = `${m.name} ${m.type} ${COLOR_LABELS[m.colorFamily]}`.toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}
