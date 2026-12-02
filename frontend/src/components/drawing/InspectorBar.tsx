import { Trash2 } from 'lucide-react';
import type { Cutout, EdgeConfig, PieceId, PricingConfig } from '../../domain/types';
import { getEdges } from '../../geometry/layout';
import type { Piece } from '../../geometry/pieces';
import { formatInches } from '../../pricing/format';
import { EdgeControls } from '../panels/EdgeControls';
import type { Selection } from './selection';

interface Props {
  selection: Selection;
  pieces: Piece[];
  cutouts: Cutout[];
  config: PricingConfig;
  onPatchEdge: (piece: PieceId, edgeId: string, patch: Partial<Omit<EdgeConfig, 'edgeId'>>) => void;
  onRemoveCutout: (id: string) => void;
}

/** Context bar under the drawing: edits whatever is selected in the drawing. */
export function InspectorBar({ selection, pieces, cutouts, config, onPatchEdge, onRemoveCutout }: Props) {
  if (selection?.kind === 'edge') {
    const piece = pieces.find((p) => p.id === selection.piece);
    const geometry = piece ? getEdges(piece.layout).find((e) => e.id === selection.id) : undefined;
    if (piece && geometry) {
      const cfg = piece.edges.find((c) => c.edgeId === geometry.id) ?? { edgeId: geometry.id, condition: !piece.finishedByDefault && geometry.wallByDefault ? 'wall' as const : 'exposed' as const, profileId: config.defaultEdgeProfileId };
      return (
        <div className="inspector" role="region" aria-label="Selected edge">
          <div className="inspector-title">
            <strong>{pieces.length > 1 ? `${piece.label} · ` : ''}{geometry.label} edge</strong>
            <span className="muted">{formatInches(geometry.length)}</span>
          </div>
          <EdgeControls edge={cfg} label={geometry.label} config={config} onChange={(patch) => onPatchEdge(piece.id, geometry.id, patch)} />
        </div>
      );
    }
  }
  if (selection?.kind === 'cutout') {
    const cutout = cutouts.find((c) => c.id === selection.id);
    if (cutout) {
      const type = config.cutoutTypes.find((t) => t.id === cutout.typeId);
      return (
        <div className="inspector" role="region" aria-label="Selected cutout">
          <div className="inspector-title">
            <strong>{type?.name ?? 'Cutout'}</strong>
            <span className="muted">{cutout.width}" × {cutout.depth}"</span>
          </div>
          <span className="muted inspector-hint">Drag to move, or use arrow keys (Shift for 1 in).</span>
          <button type="button" className="btn btn-quiet" onClick={() => onRemoveCutout(cutout.id)}>
            <Trash2 size={15} aria-hidden="true" /> Remove
          </button>
        </div>
      );
    }
  }
  return (
    <div className="inspector idle">
      <span className="muted">Select an edge to mark it as wall or finished and pick a profile. Drag the round handles to resize.</span>
    </div>
  );
}
