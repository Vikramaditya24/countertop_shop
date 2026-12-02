import { describe, expect, it } from 'vitest';
import { EXAMPLE_MATERIALS as materials } from '../services/mock/catalogData';
import { COLOR_FAMILIES, availableColorFamilies, filterMaterials } from './materialFilter';

describe('materials catalog', () => {
  it('has unique ids, a type, and a known colour family on every material', () => {
    expect(new Set(materials.map((m) => m.id)).size).toBe(materials.length);
    expect(new Set(materials.map((m) => m.name)).size).toBe(materials.length);
    for (const m of materials) {
      expect(m.type).toBeTruthy();
      expect(COLOR_FAMILIES).toContain(m.colorFamily);
      expect(m.ratePerSqFt).toBeGreaterThan(0);
    }
  });
  it('keeps the original material ids so saved quotes still resolve', () => {
    for (const id of ['quartz', 'granite', 'marble', 'quartzite', 'porcelain']) expect(materials.some((m) => m.id === id)).toBe(true);
  });
});

describe('filterMaterials', () => {
  it('returns everything with no filters', () => {
    expect(filterMaterials(materials, '', 'all')).toHaveLength(materials.length);
  });
  it('filters by colour family', () => {
    const black = filterMaterials(materials, '', 'black');
    expect(black.length).toBeGreaterThan(1);
    expect(black.every((m) => m.colorFamily === 'black')).toBe(true);
  });
  it('searches name, type and colour words, case-insensitively', () => {
    expect(filterMaterials(materials, 'GRANITE', 'all').every((m) => m.type === 'Granite')).toBe(true);
    expect(filterMaterials(materials, 'white', 'all').every((m) => m.colorFamily === 'white')).toBe(true);
  });
  it('combines search and colour filter, requiring every word', () => {
    const r = filterMaterials(materials, 'porcelain', 'black');
    expect(r.map((m) => m.id)).toEqual(['porcelain-charcoal']);
    expect(filterMaterials(materials, 'quartz marble', 'all')).toEqual([]);
  });
  it('lists only colour families that exist, in display order', () => {
    const families = availableColorFamilies(materials);
    expect(families).toEqual(COLOR_FAMILIES.filter((c) => families.includes(c)));
    expect(families).not.toContain('blue');
  });
});
