import { Navigate } from 'react-router-dom';
import { MoonLoader } from 'react-spinners';
import { useAgent } from '../hooks/useAgent';

// Renders its page only for admins; everyone else lands on the home page.
// The API checks the role too, this just keeps agents off the page.
const AdminRoute = ({ children }) => {
  const agent = useAgent();

  if (agent === undefined) {
    return (
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          height: '100vh',
        }}
      >
        <MoonLoader color='#1A1A1A' size={150} loading={true} />
      </div>
    );
  }

  if (agent?.role !== 'admin') return <Navigate to='/' replace />;

  return children;
};

export default AdminRoute;
