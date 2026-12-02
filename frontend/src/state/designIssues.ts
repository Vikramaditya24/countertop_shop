import type { PricingConfig, QuoteDesign } from '../domain/types';
import { CUTOUT_PROBLEM_TEXT, getCutoutProblem } from '../geometry/validation';
import { WALKWAY_MIN, cutoutsOnPiece, getPieces, islandClearance, islandOverlapsCounter } from '../geometry/pieces';

/** Human-readable problems with the design itself (not with pricing). Empty when all is well. */
export function getDesignIssues(design: QuoteDesign, config: PricingConfig): string[] {
  const issues: string[] = [];
  for (const piece of getPieces(design)) {
    const here = cutoutsOnPiece(design.cutouts, piece.id);
    for (const cutout of here) {
      const problem = getCutoutProblem(cutout, piece.layout, here);
      if (!problem) continue;
      const name = config.cutoutTypes.find((t) => t.id === cutout.typeId)?.name ?? 'Cutout';
      issues.push(`${name}${piece.id === 'island' ? ' (island)' : ''}: ${CUTOUT_PROBLEM_TEXT[problem]}`);
    }
  }
  if (design.island) {
    if (islandOverlapsCounter(design)) issues.push('The island overlaps the counter. Move or resize it.');
    else {
      const gap = islandClearance(design);
      if (gap !== null && gap < WALKWAY_MIN) {
        issues.push(`Only ${+gap.toFixed(1)} in between the island and the counter. Walkways are usually at least ${WALKWAY_MIN} in.`);
      }
    }
  }
  return issues;
}
