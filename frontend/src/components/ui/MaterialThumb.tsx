import type { Material } from '../../domain/types';

/** Slab photo if the material has one, otherwise a swatch with a pattern placeholder. */
export function MaterialThumb({ material, size = 44 }: { material: Material; size?: number }) {
  if (material.imageUrl) {
    return <img className="thumb" src={material.imageUrl} alt="" width={size} height={size} />;
  }
  return <span className={`thumb ${material.pattern}`} style={{ backgroundColor: material.swatch, width: size, height: size }} aria-hidden="true" />;
}
