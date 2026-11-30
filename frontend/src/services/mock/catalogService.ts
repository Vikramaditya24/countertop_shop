import type { CatalogService } from '../contracts';
import { EXAMPLE_MATERIALS, EXAMPLE_PRICING } from './catalogData';

const latency = () => new Promise((resolve) => setTimeout(resolve, 60));

/** Serves the example catalog. Replace with an HTTP implementation later. */
export const mockCatalogService: CatalogService = {
  async getMaterials() {
    await latency();
    return structuredClone(EXAMPLE_MATERIALS);
  },
  async getPricingConfig() {
    await latency();
    return structuredClone(EXAMPLE_PRICING);
  },
};
