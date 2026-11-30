import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useServices } from '../services/ServicesContext';

export function NewJobPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { jobs, catalog } = useServices();
  const { data: materials } = useQuery({ queryKey: ['catalog', 'materials'], queryFn: () => catalog.getMaterials(), staleTime: Infinity });
  const [customerName, setCustomerName] = useState('');
  const [material, setMaterial] = useState('');

  const save = useMutation({
    mutationFn: jobs.createJob,
    onSuccess: (job) => {
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      navigate(`/jobs/${job.id}`);
    },
  });

  const selectedMaterial = material || materials?.[0]?.name || '';

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate({ customerName: customerName.trim(), material: selectedMaterial });
  };

  return (
    <div className="page">
      <h1>New job</h1>
      {save.error && <p className="errors" role="alert">{save.error.message}</p>}
      <form className="card form" onSubmit={handleSubmit}>
        <label>
          Customer
          <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} required autoFocus />
        </label>
        <label>
          Material
          <select value={selectedMaterial} onChange={(e) => setMaterial(e.target.value)} disabled={!materials}>
            {(materials ?? []).map((m) => <option key={m.id}>{m.name}</option>)}
          </select>
        </label>
        <button type="submit" className="btn" disabled={save.isPending || !materials || !customerName.trim()}>
          {save.isPending ? 'Saving…' : 'Create job and start drawing'}
        </button>
      </form>
    </div>
  );
}
