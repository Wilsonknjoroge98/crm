import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MoonLoader } from 'react-spinners';
import HeadBoundary from '../src/views/ErrorBoundary';
import BaseBoundary from './ErrorBoundaryBase';
import PageLoader from '../src/components/PageLoader';

const q = new URLSearchParams(location.search);
const mode = q.get('mode');
const isBase = q.get('v') === 'base';
const n = Number(sessionStorage.getItem('loads') || 0) + 1;
sessionStorage.setItem('loads', String(n));

const Page = () => {
  if (mode === 'loader') {
    return isBase ? (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <MoonLoader color='#1A1A1A' size={150} loading={true} />
      </div>
    ) : <PageLoader />;
  }
  if (mode === 'persistent' || (mode === 'transient' && n === 1)) {
    throw new TypeError("Cannot read properties of undefined (reading 'map')");
  }
  return <div id='ok' style={{ font: '20px sans-serif', padding: 40 }}>Leads page loaded (page load #{n})</div>;
};

const router = createBrowserRouter([
  { path: '/', element: <Page />, errorElement: isBase ? <BaseBoundary /> : <HeadBoundary /> },
]);
createRoot(document.getElementById('root')).render(
  <QueryClientProvider client={new QueryClient()}><RouterProvider router={router} /></QueryClientProvider>,
);
