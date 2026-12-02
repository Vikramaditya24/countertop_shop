import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { Workspace } from '../components/Workspace';
import type { Material, PricingConfig, Quote, QuoteDesign } from '../domain/types';
import { useServices } from '../services/ServicesContext';
import { createInitialDesign } from '../state/designOperations';

export function JobPage() {
  const id = Number(useParams().id);
  const { jobs, catalog, quotes } = useServices();

  const job = useQuery({ queryKey: ['jobs', id], queryFn: () => jobs.getJob(id) });
  const materials = useQuery({ queryKey: ['catalog', 'materials'], queryFn: () => catalog.getMaterials(), staleTime: Infinity });
  const config = useQuery({ queryKey: ['catalog', 'pricing'], queryFn: () => catalog.getPricingConfig(), staleTime: Infinity });
  // gcTime 0: always load the saved quote fresh when the page opens, never a cached older copy.
  const quote = useQuery({ queryKey: ['quote-for-job', id], queryFn: () => quotes.getQuoteForJob(id), gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false });

  const ready = job.data && materials.data && config.data && quote.data !== undefined;
  const initial = useMemo(
    () => (ready ? resolveInitial(job.data!.material, materials.data!, config.data!, quote.data!) : null),
    // Only compute once everything has loaded; later refetches must not reset the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [!!ready],
  );

  const failed = [job, materials, config, quote].find((q) => q.error);
  if (failed?.error) {
    return (
      <div className="page">
        <p className="errors" role="alert">{failed.error.message}</p>
        <button type="button" className="btn" onClick={() => void failed.refetch()}>Try again</button>
      </div>
    );
  }
  if (!ready || !initial) return <div className="page"><p className="muted" role="status">Loading job…</p></div>;

  return <Workspace key={id} job={job.data!} materials={materials.data!} config={config.data!} initial={initial} />;
}

function resolveInitial(jobMaterial: string, materials: Material[], config: PricingConfig, quote: Quote | null): { design: QuoteDesign; quote: Quote | null } {
  if (quote) {
    const { layout, island, materialId, edges, cutouts, enabledChargeIds, notes, wastePercentOverride } = quote;
    // Fields added later (island, waste override) are optional so older saved quotes still load.
    const design: QuoteDesign = { layout, materialId, edges, cutouts, enabledChargeIds, notes: notes ?? '' };
    if (island) design.island = island;
    if (wastePercentOverride !== undefined) design.wastePercentOverride = wastePercentOverride;
    return { design, quote };
  }
  // New quote: start from the material chosen when the job was created.
  const match = materials.find((m) => m.name.toLowerCase() === jobMaterial.toLowerCase()) ?? materials[0];
  return { design: createInitialDesign(config, match.id), quote: null };
}
