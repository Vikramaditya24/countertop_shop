import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Cutout, Layout, PricingConfig } from '../../domain/types';
import { getCutoutProblem, type CutoutProblem } from '../../geometry/validation';
import { formatMoney } from '../../pricing/format';
import type { Selection } from '../drawing/selection';
import { NumberField } from '../ui/NumberField';
import { Section } from '../ui/Section';

interface Props {
  layout: Layout;
  cutouts: Cutout[];
  config: PricingConfig;
  selection: Selection;
  onSelect: (s: Selection) => void;
  onAdd: (typeId: string) => boolean;
  onPatch: (id: string, patch: Partial<Omit<Cutout, 'id'>>) => void;
  onRemove: (id: string) => void;
}

export const PROBLEM_TEXT: Record<CutoutProblem, string> = {
  outside: 'Must stay inside the countertop, at least 1 in from the edges.',
  overlap: 'Overlaps another cutout.',
};

export function CutoutsSection({ layout, cutouts, config, selection, onSelect, onAdd, onPatch, onRemove }: Props) {
  const [notice, setNotice] = useState<string | null>(null);
  const add = (typeId: string, name: string) => {
    setNotice(onAdd(typeId) ? null : `No room to place a ${name.toLowerCase()}. Make the countertop larger or remove a cutout.`);
  };

  return (
    <Section title="Cutouts" id="cutouts" aside={<span className="muted">{cutouts.length} added</span>}>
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
            const problem = getCutoutProblem(cutout, layout, cutouts);
            const check = (patch: Partial<Cutout>) => {
              const p = getCutoutProblem({ ...cutout, ...patch }, layout, cutouts);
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
      <p className="hint">Drag a cutout in the drawing, or select it and use the arrow keys. Positions are measured from the back-left corner.</p>
    </Section>
  );
}
