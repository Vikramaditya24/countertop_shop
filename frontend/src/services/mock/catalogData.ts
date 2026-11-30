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
  { id: 'quartz', name: 'Quartz', description: 'Engineered, non-porous, consistent pattern', ratePerSqFt: 58, swatch: '#E4E1DA' },
  { id: 'granite', name: 'Granite', description: 'Natural stone, heat resistant', ratePerSqFt: 52, swatch: '#BDB7AD' },
  { id: 'marble', name: 'Marble', description: 'Natural stone, soft veining, needs sealing', ratePerSqFt: 78, swatch: '#EEEDEA' },
  { id: 'quartzite', name: 'Quartzite', description: 'Natural stone, harder than granite', ratePerSqFt: 85, swatch: '#D5D8D6' },
  { id: 'porcelain', name: 'Porcelain', description: 'Large-format ceramic slab, very low maintenance', ratePerSqFt: 62, swatch: '#DAD9D6' },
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
