import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { JobPage } from './pages/JobPage';
import { JobsPage } from './pages/JobsPage';
import { NewJobPage } from './pages/NewJobPage';
import { createServices } from './services';
import { ServicesProvider } from './services/ServicesContext';
import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import './index.css';
import './workspace.css';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });
const services = createServices();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ServicesProvider services={services}>
        <BrowserRouter>
          <header className="app-header">
            <Link to="/" className="app-title">Counter Quote</Link>
            <Link to="/jobs/new" className="btn btn-on-dark">New job</Link>
          </header>
          <main>
            <Routes>
              <Route path="/" element={<JobsPage />} />
              <Route path="/jobs/new" element={<NewJobPage />} />
              <Route path="/jobs/:id" element={<JobPage />} />
            </Routes>
          </main>
        </BrowserRouter>
      </ServicesProvider>
    </QueryClientProvider>
  </StrictMode>,
);
