import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { SHAPE_LABELS } from '../geometry/layout';
import { formatMoney } from '../pricing/format';
import { useServices } from '../services/ServicesContext';

export function JobsPage() {
  const { jobs: jobService, quotes: quoteService } = useServices();
  const { data: jobs, error, refetch } = useQuery({ queryKey: ['jobs'], queryFn: () => jobService.listJobs() });
  // Quote totals are optional extras: the list still works if they cannot be read.
  const { data: quotes } = useQuery({ queryKey: ['quotes', 'list'], queryFn: () => quoteService.listQuotes() });

  if (error) {
    return (
      <div className="page">
        <p className="errors" role="alert">{error.message}</p>
        <button type="button" className="btn" onClick={() => void refetch()}>Try again</button>
      </div>
    );
  }
  if (!jobs) return <div className="page"><p className="muted" role="status">Loading…</p></div>;

  const quoteByJob = new Map((quotes ?? []).map((q) => [q.jobId, q]));

  return (
    <div className="page">
      <div className="page-head">
        <h1>Jobs</h1>
        <Link to="/jobs/new" className="btn">New job</Link>
      </div>
      {jobs.length === 0 ? (
        <div className="empty-state">
          <p>No jobs yet.</p>
          <Link to="/jobs/new" className="btn">Create the first job</Link>
        </div>
      ) : (
        <table className="jobs-table">
          <thead>
            <tr><th>#</th><th>Customer</th><th>Material</th><th>Layout</th><th className="num">Estimate</th><th>Created</th></tr>
          </thead>
          <tbody>
            {jobs.map((job) => {
              const quote = quoteByJob.get(job.id);
              return (
                <tr key={job.id}>
                  <td className="muted">{job.id}</td>
                  <td><Link to={`/jobs/${job.id}`}>{job.customerName}</Link></td>
                  <td>{job.material}</td>
                  <td>{quote ? SHAPE_LABELS[quote.layout.shape] : <span className="muted">Not drawn yet</span>}</td>
                  <td className="num">{quote ? formatMoney(quote.estimate.total, quote.estimate.currency) : <span className="muted">—</span>}</td>
                  <td className="muted">{new Date(job.createdDate).toLocaleDateString()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
