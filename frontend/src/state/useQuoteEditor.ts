import { useCallback, useMemo, useReducer, useRef } from 'react';
import type { DimensionKey, EdgeConfig, Placement, PricingConfig, QuoteDesign, ShapeType } from '../domain/types';
import * as ops from './designOperations';

interface History {
  past: QuoteDesign[];
  present: QuoteDesign;
  future: QuoteDesign[];
  /** Consecutive edits with the same group (typing, dragging) become one undo step. */
  group: string | null;
  at: number;
}

type Action =
  | { type: 'edit'; recipe: (d: QuoteDesign) => QuoteDesign; group?: string; now: number }
  | { type: 'undo' }
  | { type: 'redo' };

const COALESCE_MS = 1200;
const MAX_HISTORY = 100;

function reducer(state: History, action: Action): History {
  switch (action.type) {
    case 'edit': {
      const next = action.recipe(state.present);
      if (next === state.present) return state;
      const group = action.group ?? null;
      if (group && state.group === group && action.now - state.at < COALESCE_MS) {
        return { ...state, present: next, at: action.now, future: [] };
      }
      return {
        past: [...state.past, state.present].slice(-MAX_HISTORY),
        present: next,
        future: [],
        group,
        at: action.now,
      };
    }
    case 'undo': {
      if (state.past.length === 0) return state;
      const previous = state.past[state.past.length - 1];
      return { past: state.past.slice(0, -1), present: previous, future: [state.present, ...state.future], group: null, at: 0 };
    }
    case 'redo': {
      if (state.future.length === 0) return state;
      const [next, ...rest] = state.future;
      return { past: [...state.past, state.present], present: next, future: rest, group: null, at: 0 };
    }
  }
}

/** Design state with undo/redo. All edits go through the named actions below. */
export function useQuoteEditor(initial: QuoteDesign, config: PricingConfig) {
  const [state, dispatch] = useReducer(reducer, initial, (d): History => ({ past: [], present: d, future: [], group: null, at: 0 }));
  const latest = useRef(state.present);
  latest.current = state.present;

  const edit = useCallback(
    (recipe: (d: QuoteDesign) => QuoteDesign, group?: string) => dispatch({ type: 'edit', recipe, group, now: Date.now() }),
    [],
  );

  const actions = useMemo(
    () => ({
      setShape: (shape: ShapeType) => edit((d) => ops.changeShape(d, shape, config)),
      setPlacement: (placement: Placement) => edit((d) => ops.setPlacement(d, placement, config)),
      /** null resets to the pricing config default. */
      setWastePercent: (percent: number | null) => edit((d) => ops.setWastePercent(d, percent, config), 'waste'),
      setDimension: (key: DimensionKey, value: number) => edit((d) => ops.withDimension(d, key, value), `dim:${key}`),
      setMirrored: (mirrored: boolean) => edit((d) => ops.setMirrored(d, mirrored)),
      setMaterial: (materialId: string) => edit((d) => ({ ...d, materialId })),
      patchEdge: (edgeId: string, patch: Partial<Omit<EdgeConfig, 'edgeId'>>) => edit((d) => ops.patchEdge(d, edgeId, patch)),
      setProfileOnExposedEdges: (profileId: string) => edit((d) => ops.setProfileOnExposedEdges(d, profileId)),
      /** Returns false when there is no room for the cutout. */
      addCutout: (typeId: string): boolean => {
        const next = ops.addCutout(latest.current, typeId, config);
        if (!next) return false;
        edit(() => next);
        return true;
      },
      patchCutout: (id: string, patch: Parameters<typeof ops.patchCutout>[2], group?: string) =>
        edit((d) => ops.patchCutout(d, id, patch), group ?? `cutout:${id}`),
      removeCutout: (id: string) => edit((d) => ops.removeCutout(d, id)),
      toggleCharge: (chargeId: string) => edit((d) => ops.toggleCharge(d, chargeId)),
      setNotes: (notes: string) => edit((d) => ({ ...d, notes }), 'notes'),
      reset: (materialId: string) => edit(() => ops.createInitialDesign(config, materialId)),
      undo: () => dispatch({ type: 'undo' }),
      redo: () => dispatch({ type: 'redo' }),
    }),
    [edit, config],
  );

  return { design: state.present, canUndo: state.past.length > 0, canRedo: state.future.length > 0, actions };
}
