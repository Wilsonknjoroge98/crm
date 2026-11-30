import { Navigate } from 'react-router-dom';
import PageLoader from './PageLoader';
import { useAgent } from '../hooks/useAgent';

// Renders its page only for admins; everyone else lands on the home page.
// The API checks the role too, this just keeps agents off the page.
const AdminRoute = ({ children }) => {
  const agent = useAgent();

  if (agent === undefined) {
    return <PageLoader />;
  }

  if (agent?.role !== 'admin') return <Navigate to='/' replace />;

  return children;
};

export default AdminRoute;
