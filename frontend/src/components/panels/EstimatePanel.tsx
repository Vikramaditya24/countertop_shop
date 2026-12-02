import { AlertTriangle, Info } from 'lucide-react';
import type { Estimate, LineItem, LineItemCategory, PricingConfig } from '../../domain/types';
import { describeLine, formatMoney, formatNumber } from '../../pricing/format';

const GROUPS: { title: string; categories: LineItemCategory[] }[] = [
  { title: 'Material', categories: ['material', 'waste'] },
  { title: 'Fabrication', categories: ['fabrication'] },
  { title: 'Edge finishing', categories: ['edge'] },
  { title: 'Cutouts', categories: ['cutout'] },
  { title: 'Services', categories: ['charge'] },
];

interface Props {
  estimate: Estimate;
  config: PricingConfig;
  /** Problems with the design itself (for example a cutout that no longer fits). */
  designIssues: string[];
}

export function EstimatePanel({ estimate, config, designIssues }: Props) {
  const money = (n: number) => formatMoney(n, estimate.currency);
  const problems = [...designIssues, ...estimate.issues];
  return (
    <div className="estimate">
      <div className="estimate-total" aria-live="polite" aria-atomic="true">
        <span className="estimate-label">Estimated total</span>
        <span className="estimate-amount">{money(estimate.total)}</span>
        <span className="estimate-sub">
          {formatNumber(estimate.areaSqFt)} sq ft{estimate.pieces.length > 1 ? ` (${estimate.pieces.map((p) => `${p.label.toLowerCase()} ${formatNumber(p.areaSqFt)}`).join(' + ')})` : ''} · {formatNumber(estimate.exposedEdgeLinearFeet)} lin ft finished edge · incl. {formatNumber(estimate.taxRatePercent)}% tax
        </span>
      </div>

      {problems.length > 0 && (
        <div className="alert" role="alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <ul>{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
      )}

      {GROUPS.map((group) => {
        const items = estimate.items.filter((i) => group.categories.includes(i.category));
        if (items.length === 0) return null;
        return (
          <section key={group.title} className="est-group" aria-label={group.title}>
            <h3>{group.title}</h3>
            <ul>{items.map((item) => <Row key={item.id} item={item} currency={estimate.currency} money={money} />)}</ul>
          </section>
        );
      })}

      <dl className="est-totals">
        <div><dt>Subtotal</dt><dd>{money(estimate.subtotal)}</dd></div>
        <div><dt>Sales tax ({formatNumber(estimate.taxRatePercent)}%)</dt><dd>{money(estimate.tax)}</dd></div>
        <div className="grand"><dt>Total</dt><dd>{money(estimate.total)}</dd></div>
      </dl>

      <p className="disclaimer">
        <Info size={14} aria-hidden="true" />
        <span>{config.label} v{config.version}. {config.disclaimer}</span>
      </p>
    </div>
  );
}

function Row({ item, currency, money }: { item: LineItem; currency: string; money: (n: number) => string }) {
  return (
    <li className="est-row">
      <div className="est-row-main">
        <span className="est-label">{item.label}</span>
        <span className="est-calc">{describeLine(item.quantity, item.unit, item.rate, currency)}</span>
        {item.detail && <span className="est-detail">{item.detail}</span>}
      </div>
      <span className={`est-amount${item.included ? ' included' : ''}`}>{item.included ? 'Included' : money(item.amount)}</span>
    </li>
  );
}
