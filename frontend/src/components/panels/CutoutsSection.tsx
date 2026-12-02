import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Cutout, PieceId, PricingConfig } from '../../domain/types';
import { cutoutsOnPiece, pieceOf, type Piece } from '../../geometry/pieces';
import { CUTOUT_PROBLEM_TEXT as PROBLEM_TEXT, getCutoutProblem } from '../../geometry/validation';
import { formatMoney } from '../../pricing/format';
import type { Selection } from '../drawing/selection';
import { NumberField } from '../ui/NumberField';
import { Section } from '../ui/Section';

interface Props {
  /** Counter and (if present) island. */
  pieces: Piece[];
  cutouts: Cutout[];
  config: PricingConfig;
  selection: Selection;
  onSelect: (s: Selection) => void;
  onAdd: (typeId: string, piece: PieceId) => boolean;
  /** Returns false when the other piece has no room. */
  onMovePiece: (id: string, piece: PieceId) => boolean;
  onPatch: (id: string, patch: Partial<Omit<Cutout, 'id'>>) => void;
  onRemove: (id: string) => void;
}

export function CutoutsSection({ pieces, cutouts, config, selection, onSelect, onAdd, onMovePiece, onPatch, onRemove }: Props) {
  const [notice, setNotice] = useState<string | null>(null);
  const [target, setTarget] = useState<PieceId>('main');
  const hasIsland = pieces.length > 1;
  const addTo: PieceId = hasIsland ? target : 'main';
  const add = (typeId: string, name: string) => {
    setNotice(onAdd(typeId, addTo) ? null : `No room to place a ${name.toLowerCase()} on the ${addTo === 'island' ? 'island' : 'counter'}. Make it larger or remove a cutout.`);
  };

  return (
    <Section title="Cutouts" id="cutouts" aside={<span className="muted">{cutouts.length} added</span>}>
      {hasIsland && (
        <div className="segmented small" role="radiogroup" aria-label="Add cutouts to">
          {pieces.map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={addTo === p.id} className={addTo === p.id ? 'active' : ''} onClick={() => setTarget(p.id)}>
              Add to {p.label.toLowerCase()}
            </button>
          ))}
        </div>
      )}
      <div className="add-grid" role="group" aria-label="Add a cutout">
        {config.cutoutTypes.map((type) => (
          <button key={type.id} type="button" className="btn-add" onClick={() => add(type.id, type.name.replace(/ cutout$/i, ''))} title={`${type.description}, ${formatMoney(type.ratePerUnit, config.currency)} each`}>
            <Plus size={14} aria-hidden="true" />
            <span>{type.name.replace(/ cutout$/i, '')}</span>
          </button>
        ))}
      </div>
      <p className="notice" role="status">{notice}</p>

      {cutouts.length === 0 ? (
        <p className="empty">No cutouts yet. Add a sink or cooktop and it will appear in the drawing.</p>
      ) : (
        <ul className="cutout-list">
          {cutouts.map((cutout) => {
            const type = config.cutoutTypes.find((t) => t.id === cutout.typeId);
            const selected = selection?.kind === 'cutout' && selection.id === cutout.id;
            const piece = pieces.find((p) => p.id === pieceOf(cutout)) ?? pieces[0];
            const here = cutoutsOnPiece(cutouts, piece.id);
            const problem = getCutoutProblem(cutout, piece.layout, here);
            const check = (patch: Partial<Cutout>) => {
              const p = getCutoutProblem({ ...cutout, ...patch }, piece.layout, here);
              return p ? PROBLEM_TEXT[p] : null;
            };
            const fixedSize = type?.appearance === 'hole';
            return (
              <li key={cutout.id} className={`${selected ? 'selected' : ''}${problem ? ' problem' : ''}`}>
                <div className="cutout-head">
                  <button type="button" className="cutout-title" onClick={() => onSelect({ kind: 'cutout', id: cutout.id })} aria-pressed={selected}>
                    {type?.name ?? 'Cutout'}
                  </button>
                  <span className="muted">{type ? formatMoney(type.ratePerUnit, config.currency) : ''}</span>
                  <button type="button" className="icon-btn" aria-label={`Remove ${type?.name ?? 'cutout'}`} onClick={() => onRemove(cutout.id)}>
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
                {hasIsland && (
                  <div className="field">
                    <label htmlFor={`piece-${cutout.id}`}>On</label>
                    <select
                      id={`piece-${cutout.id}`}
                      value={piece.id}
                      onChange={(e) => setNotice(onMovePiece(cutout.id, e.target.value as PieceId) ? null : `No room on the ${e.target.value === 'island' ? 'island' : 'counter'} for that cutout.`)}
                    >
                      {pieces.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                    </select>
                  </div>
                )}
                {problem && <p className="field-error">{PROBLEM_TEXT[problem]}</p>}
                <div className="field-grid">
                  <NumberField label="From left (center)" value={cutout.x} validate={(v) => check({ x: v })} onCommit={(x) => onPatch(cutout.id, { x })} />
                  <NumberField label="From back (center)" value={cutout.y} validate={(v) => check({ y: v })} onCommit={(y) => onPatch(cutout.id, { y })} />
                  {!fixedSize && (
                    <>
                      <NumberField label="Width" value={cutout.width} validate={(v) => (v <= 0 ? 'Must be greater than 0.' : check({ width: v }))} onCommit={(width) => onPatch(cutout.id, { width })} />
                      <NumberField label="Depth" value={cutout.depth} validate={(v) => (v <= 0 ? 'Must be greater than 0.' : check({ depth: v }))} onCommit={(depth) => onPatch(cutout.id, { depth })} />
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="hint">Drag a cutout in the drawing, or select it and use the arrow keys. Positions are measured from the back-left corner of the counter or island the cutout is on.</p>
    </Section>
  );
}
