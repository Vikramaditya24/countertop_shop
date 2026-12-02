/**
 * EXAMPLE PRICING DATA - the one place to change rates in this prototype.
 *
 * These numbers are invented for demonstration. They are NOT verified against
 * any real fabricator and are not industry-standard prices. When a backend
 * exists, it should serve the same shapes (see domain/types.ts) and this file
 * can be deleted.
 *
 * Bump `version` whenever rates change so saved quotes can record which
 * version priced them.
 */
import type { Material, PricingConfig } from '../../domain/types';

export const EXAMPLE_MATERIALS: Material[] = [
  // The original five keep their ids and names so existing jobs/quotes still resolve.
  { id: 'quartz', name: 'Quartz', type: 'Quartz', colorFamily: 'white', pattern: 'speckled', description: 'Engineered, non-porous, consistent pattern', ratePerSqFt: 58, swatch: '#E4E1DA' },
  { id: 'granite', name: 'Granite', type: 'Granite', colorFamily: 'grey', pattern: 'speckled', description: 'Natural stone, heat resistant', ratePerSqFt: 52, swatch: '#BDB7AD' },
  { id: 'marble', name: 'Marble', type: 'Marble', colorFamily: 'white', pattern: 'veined', description: 'Natural stone, soft veining, needs sealing', ratePerSqFt: 78, swatch: '#EEEDEA' },
  { id: 'quartzite', name: 'Quartzite', type: 'Quartzite', colorFamily: 'grey', pattern: 'veined', description: 'Natural stone, harder than granite', ratePerSqFt: 85, swatch: '#D5D8D6' },
  { id: 'porcelain', name: 'Porcelain', type: 'Porcelain', colorFamily: 'grey', pattern: 'solid', description: 'Large-format ceramic slab, very low maintenance', ratePerSqFt: 62, swatch: '#DAD9D6' },
  { id: 'quartz-midnight', name: 'Quartz Midnight', type: 'Quartz', colorFamily: 'black', pattern: 'speckled', description: 'Engineered, deep black with fine flecks', ratePerSqFt: 62, swatch: '#2F3235' },
  { id: 'quartz-greige', name: 'Quartz Greige', type: 'Quartz', colorFamily: 'beige', pattern: 'speckled', description: 'Engineered, warm neutral', ratePerSqFt: 58, swatch: '#CFC5B6' },
  { id: 'granite-black', name: 'Granite Absolute Black', type: 'Granite', colorFamily: 'black', pattern: 'solid', description: 'Natural stone, uniform black', ratePerSqFt: 56, swatch: '#25282A' },
  { id: 'granite-tan', name: 'Granite Tan Brown', type: 'Granite', colorFamily: 'brown', pattern: 'speckled', description: 'Natural stone, brown with dark flecks', ratePerSqFt: 54, swatch: '#8C6B50' },
  { id: 'marble-grey', name: 'Marble Grey Veined', type: 'Marble', colorFamily: 'grey', pattern: 'veined', description: 'Natural stone, grey with white veining', ratePerSqFt: 82, swatch: '#B7BABB' },
  { id: 'quartzite-sand', name: 'Quartzite Sand', type: 'Quartzite', colorFamily: 'beige', pattern: 'veined', description: 'Natural stone, sandy tones with soft veins', ratePerSqFt: 88, swatch: '#D9CDB8' },
  { id: 'porcelain-white', name: 'Porcelain Matte White', type: 'Porcelain', colorFamily: 'white', pattern: 'solid', description: 'Large-format ceramic slab, matte white', ratePerSqFt: 64, swatch: '#F0EFEC' },
  { id: 'porcelain-charcoal', name: 'Porcelain Charcoal', type: 'Porcelain', colorFamily: 'black', pattern: 'solid', description: 'Large-format ceramic slab, charcoal', ratePerSqFt: 66, swatch: '#3A3E41' },
];

export const EXAMPLE_PRICING: PricingConfig = {
  id: 'example-pricing',
  version: 1,
  label: 'Example pricing',
  currency: 'USD',
  disclaimer:
    'Illustrative example rates for this prototype. They are configurable and are not verified fabricator or industry pricing.',
  wastePercent: 15,
  fabricationRatePerSqFt: 28,
  taxRatePercent: 8,
  defaultEdgeProfileId: 'eased',
  edgeProfiles: [
    { id: 'eased', name: 'Eased', description: 'Standard softened edge, included in fabrication', ratePerLinearFoot: 0 },
    { id: 'bullnose', name: 'Bullnose', description: 'Fully rounded edge', ratePerLinearFoot: 14 },
    { id: 'bevel', name: 'Bevel', description: 'Angled edge', ratePerLinearFoot: 10 },
    { id: 'ogee', name: 'Ogee', description: 'Decorative S-curve edge', ratePerLinearFoot: 24 },
  ],
  cutoutTypes: [
    { id: 'sink-undermount', name: 'Undermount sink cutout', description: 'Polished cutout edge', ratePerUnit: 175, defaultWidth: 30, defaultDepth: 18, appearance: 'sink' },
    { id: 'sink-dropin', name: 'Drop-in sink cutout', description: 'Sink sits on top of the stone', ratePerUnit: 95, defaultWidth: 25, defaultDepth: 22, appearance: 'sink' },
    { id: 'cooktop', name: 'Cooktop cutout', description: 'Rectangular appliance cutout', ratePerUnit: 120, defaultWidth: 30, defaultDepth: 21, appearance: 'cooktop' },
    { id: 'faucet-hole', name: 'Faucet hole', description: 'Drilled hole', ratePerUnit: 25, defaultWidth: 1.5, defaultDepth: 1.5, appearance: 'hole' },
  ],
  optionalCharges: [
    { id: 'installation', name: 'Installation', description: 'On-site install, per sq ft', basis: 'perSqFt', rate: 18, defaultEnabled: true },
    { id: 'template', name: 'Template & measure', description: 'Site visit to template', basis: 'flat', rate: 150, defaultEnabled: true },
    { id: 'delivery', name: 'Delivery', description: 'Truck delivery', basis: 'flat', rate: 120, defaultEnabled: false },
  ],
};
