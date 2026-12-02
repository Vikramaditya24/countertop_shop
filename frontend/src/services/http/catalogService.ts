import { request } from '../../api';
import type { Material, PricingConfig } from '../../domain/types';
import type { CatalogService } from '../contracts';

/** Catalog (materials and pricing configuration) served by the backend database. */
export const httpCatalogService: CatalogService = {
  getMaterials: () => request<Material[]>('/api/materials'),
  getPricingConfig: () => request<PricingConfig>('/api/pricing-config'),
};
