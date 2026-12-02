import { useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Printer, Redo2, RotateCcw, Save, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Job } from '../api';
import type { DimensionKey, Material, PieceId, PricingConfig, Quote, QuoteDesign } from '../domain/types';
import { getEdges } from '../geometry/layout';
import { getPieces, islandClearance, islandOverlapsCounter } from '../geometry/pieces';
import { validateLayout } from '../geometry/validation';
import { useAutosave } from '../hooks/useAutosave';
import { calculateEstimate } from '../pricing/calculateEstimate';
import { formatMoney } from '../pricing/format';
import { useServices } from '../services/ServicesContext';
import { withDimension } from '../state/designOperations';
import { getDesignIssues } from '../state/designIssues';
import { useQuoteEditor } from '../state/useQuoteEditor';
import { CounterDrawing } from './drawing/CounterDrawing';
import { InspectorBar } from './drawing/InspectorBar';
import type { Selection } from './drawing/selection';
import { CutoutsSection } from './panels/CutoutsSection';
import { EdgesSection } from './panels/EdgesSection';
import { EstimatePanel } from './panels/EstimatePanel';
import { ExtrasSection } from './panels/ExtrasSection';
import { IslandSection } from './panels/IslandSection';
import { MaterialSection } from './panels/MaterialSection';
import { ShapeSection, dimensionInputId } from './panels/ShapeSection';
import { SaveStatus } from './SaveStatus';

interface Props {
  job: Job;
  materials: Material[];
  config: PricingConfig;
  /** The saved quote for this job, or the starting design for a new one. */
  initial: { design: QuoteDesign; quote: Quote | null };
}

export function Workspace({ job, materials, config, initial }: Props) {
  const services = useServices();
  const queryClient = useQueryClient();
  const { design, canUndo, canRedo, actions } = useQuoteEditor(initial.design, config);
  const [customerName, setCustomerName] = useState(job.customerName);
  const [selection, setSelection] = useState<Selection>(null);

  // ----- derived data (all from the same design) -----
  const material = materials.find((m) => m.id === design.materialId);
  const estimate = useMemo(() => calculateEstimate(design, { config, materials }), [design, config, materials]);
  const pieces = useMemo(() => getPieces(design), [design]);
  const edgeGeometry = useMemo(() => Object.fromEntries(pieces.map((p) => [p.id, getEdges(p.layout)])) as Record<PieceId, ReturnType<typeof getEdges>>, [pieces]);
  const designIssues = useMemo(() => getDesignIssues(design, config), [design, config]);
  const clearance = useMemo(() => islandClearance(design), [design]);

  // ----- persistence -----
  const meta = useRef({
    id: initial.quote?.id ?? `quote_${job.id}`,
    createdAt: initial.quote?.createdAt ?? new Date().toISOString(),
    exists: initial.quote !== null,
  });
  const jobRef = useRef(job);

  const save = useCallback(
    async (value: { design: QuoteDesign; customerName: string }) => {
      const now = new Date().toISOString();
      const quote: Quote = {
        ...value.design,
        id: meta.current.id,
        jobId: job.id,
        createdAt: meta.current.createdAt,
        updatedAt: now,
        pricing: { configId: config.id, configVersion: config.version },
        estimate: calculateEstimate(value.design, { config, materials }),
      };
      if (meta.current.exists) await services.quotes.updateQuote(quote);
      else {
        await services.quotes.createQuote(quote);
        meta.current.exists = true;
      }
      // Keep the backend's job record (customer + material) in step.
      const materialName = materials.find((m) => m.id === value.design.materialId)?.name ?? jobRef.current.material;
      const name = value.customerName.trim();
      if (name && (name !== jobRef.current.customerName || materialName !== jobRef.current.material)) {
        jobRef.current = await services.jobs.updateJob({ ...jobRef.current, customerName: name, material: materialName });
        queryClient.setQueryData(['jobs', job.id], jobRef.current);
      }
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      void queryClient.invalidateQueries({ queryKey: ['quotes'] });
    },
    [config, materials, job.id, queryClient, services],
  );

  const saveValue = useMemo(() => ({ design, customerName }), [design, customerName]);
  const autosave = useAutosave({ value: saveValue, save, initiallyDirty: initial.quote === null });

  // ----- actions wired to the drawing -----
  const handleDimension = useCallback((piece: PieceId, key: DimensionKey, value: number) => actions.setDimension(piece, key, value), [actions]);
  /** A dimension is allowed when the piece stays valid and the pieces do not overlap. */
  const isDimensionAllowed = useCallback((piece: PieceId, key: DimensionKey, value: number) => {
    const next = withDimension(design, piece, key, value);
    const layout = piece === 'island' ? next.island?.layout : next.layout;
    return !!layout && validateLayout(layout).length === 0 && !islandOverlapsCounter(next);
  }, [design]);
  const isIslandPositionAllowed = useCallback((x: number, y: number) => {
    if (!design.island || y < 0) return false;
    return !islandOverlapsCounter({ ...design, island: { ...design.island, x, y } });
  }, [design]);
  const focusDimension = useCallback((piece: PieceId, key: DimensionKey) => {
    const input = document.getElementById(dimensionInputId(key, piece)) as HTMLInputElement | null;
    input?.focus();
    input?.select();
  }, []);
  const removeCutout = useCallback((id: string) => {
    actions.removeCutout(id);
    setSelection(null);
  }, [actions]);

  const handleShape = (shape: Parameters<typeof actions.setShape>[0]) => {
    setSelection(null);
    actions.setShape(shape);
  };

  // ----- keyboard shortcuts -----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const key = e.key.toLowerCase();
      if (key === 's') { e.preventDefault(); void autosave.saveNow(); }
      else if (!typing && key === 'z') { e.preventDefault(); if (e.shiftKey) actions.redo(); else actions.undo(); }
      else if (!typing && key === 'y') { e.preventDefault(); actions.redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [actions, autosave]);

  const nameInvalid = customerName.trim() === '';

  return (
    <div className="workspace">
      <div className="toolbar">
        <Link to="/" className="back-link"><ChevronLeft size={16} aria-hidden="true" /> Jobs</Link>
        <div className="job-title">
          <label htmlFor="customer-name" className="sr-only">Customer name</label>
          <input
            id="customer-name"
            className={`title-input${nameInvalid ? ' invalid' : ''}`}
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            aria-invalid={nameInvalid || undefined}
            placeholder="Customer name"
          />
          <span className="muted job-id">Job #{job.id}</span>
          {nameInvalid && <span className="field-error">Name is required to save it.</span>}
        </div>
        <div className="toolbar-total" aria-hidden="true">{formatMoney(estimate.total, estimate.currency)}</div>
        <div className="toolbar-actions">
          <SaveStatus status={autosave.status} savedAt={autosave.savedAt} error={autosave.error} onRetry={() => void autosave.saveNow()} />
          <button type="button" className="icon-btn" onClick={actions.undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)"><Undo2 size={17} aria-hidden="true" /></button>
          <button type="button" className="icon-btn" onClick={actions.redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><Redo2 size={17} aria-hidden="true" /></button>
          <button type="button" className="btn btn-quiet" onClick={() => { setSelection(null); actions.reset(design.materialId); }} title="Back to the starting design (can be undone)">
            <RotateCcw size={15} aria-hidden="true" /> Reset
          </button>
          <button type="button" className="btn btn-quiet" onClick={() => window.print()}><Printer size={15} aria-hidden="true" /> Print</button>
          <button type="button" className="btn" onClick={() => void autosave.saveNow()} disabled={autosave.status === 'saving' || autosave.status === 'saved'}>
            <Save size={15} aria-hidden="true" /> Save
          </button>
        </div>
      </div>

      <header className="print-header">
        <h1>Counter quote</h1>
        <p><strong>Customer:</strong> {customerName.trim() || 'Unnamed customer'} <span>·</span> <strong>Job:</strong> #{job.id}</p>
      </header>

      <aside className="panel panel-config" aria-label="Configuration">
        <ShapeSection
          layout={design.layout}
          conflict={(key, value) => (islandOverlapsCounter(withDimension(design, 'main', key, value)) ? 'Would overlap the island.' : null)}
          onShape={handleShape}
          onDimension={(key, value) => handleDimension('main', key, value)}
          onMirrored={actions.setMirrored}
        />
        <IslandSection
          island={design.island}
          mainLayout={design.layout}
          clearance={clearance}
          onAdd={actions.addIsland}
          onRemove={() => { setSelection(null); actions.removeIsland(); }}
          onDimension={(key, value) => handleDimension('island', key, value)}
          onPosition={actions.setIslandPosition}
        />
        <MaterialSection materials={materials} config={config} selectedId={design.materialId}
          onSelect={actions.setMaterial}
          wastePercent={estimate.wastePercent}
          wasteOverridden={design.wastePercentOverride !== undefined}
          onWaste={actions.setWastePercent}
        />
        {pieces.map((piece) => (
          <EdgesSection
            key={piece.id}
            piece={piece.id}
            title={piece.id === 'island' ? 'Island edges' : 'Edges'}
            finishedByDefault={piece.finishedByDefault}
            edges={edgeGeometry[piece.id]}
            configs={piece.edges}
            config={config}
            selection={selection}
            onSelect={setSelection}
            onPatch={(edgeId, patch) => actions.patchEdge(piece.id, edgeId, patch)}
            onSetAllFinished={(profileId) => actions.setProfileOnExposedEdges(piece.id, profileId)}
          />
        ))}
        <CutoutsSection
          pieces={pieces}
          cutouts={design.cutouts}
          config={config}
          selection={selection}
          onSelect={setSelection}
          onAdd={actions.addCutout}
          onMovePiece={actions.moveCutoutToPiece}
          onPatch={(id, patch) => actions.patchCutout(id, patch)}
          onRemove={removeCutout}
        />
        <ExtrasSection config={config} enabledIds={design.enabledChargeIds} notes={design.notes} onToggle={actions.toggleCharge} onNotes={actions.setNotes} />
      </aside>

      <section className="stage" aria-label="Drawing">
        <div className="legend" aria-hidden="true">
          <span><i className="lg lg-wall" /> Wall</span>
          <span><i className="lg lg-edge" /> Finished edge</span>
          <span><i className="lg lg-premium" /> Premium profile</span>
          <span><i className="lg lg-cutout" /> Cutout</span>
        </div>
        <CounterDrawing
          pieces={pieces}
          cutouts={design.cutouts}
          config={config}
          material={material}
          selection={selection}
          onSelect={setSelection}
          onDimensionChange={handleDimension}
          isDimensionAllowed={isDimensionAllowed}
          onFocusDimension={focusDimension}
          onMoveIsland={actions.setIslandPosition}
          isIslandPositionAllowed={isIslandPositionAllowed}
          onMoveCutout={(id, x, y) => actions.patchCutout(id, { x, y }, `move:${id}`)}
          onRemoveCutout={removeCutout}
        />
        <InspectorBar
          selection={selection}
          pieces={pieces}
          cutouts={design.cutouts}
          config={config}
          onPatchEdge={actions.patchEdge}
          onRemoveCutout={removeCutout}
        />
      </section>

      <aside className="panel panel-estimate" aria-label="Estimate">
        <EstimatePanel estimate={estimate} config={config} designIssues={designIssues} />
      </aside>

      {design.notes.trim() && (
        <section className="print-notes" aria-label="Quote notes">
          <h2>Quote notes</h2>
          <p>{design.notes}</p>
        </section>
      )}
    </div>
  );
}
