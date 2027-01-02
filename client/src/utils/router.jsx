import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate } from 'react-router-dom';
import App from '../App';
import PageLoader from '../components/PageLoader';
import AdminRoute from '../components/AdminRoute';

const Clients = lazy(() => import('../views/Clients'));
const Policies = lazy(() => import('../views/Policies'));
const Login = lazy(() => import('../views/Login'));
const Landing = lazy(() => import('../views/Landing'));
const SignUp = lazy(() => import('../views/SignUp'));
const Insights = lazy(() => import('../views/Insights'));
const Premiums = lazy(() => import('../views/Premiums'));
const CashFlow = lazy(() => import('../views/CashFlow'));
const LeadDemand = lazy(() => import('../views/LeadDemand'));
const Leads = lazy(() => import('../views/Leads'));
const Business = lazy(() => import('../views/Business'));
const Inbox = lazy(() => import('../views/Inbox'));
const BulkUpload = lazy(() => import('../views/BulkUpload'));
const Purchase = lazy(() => import('../views/Purchase'));
const Leaderboard = lazy(() => import('../views/Leaderboard'));
const Production = lazy(() => import('../views/Production'));
const Agents = lazy(() => import('../views/Agents'));
const ReviewTriage = lazy(() => import('../views/ReviewTriage'));
const LeadCredits = lazy(() => import('../views/LeadCredits'));
const AccessRequests = lazy(() => import('../views/AccessRequests'));
const SalesAnalytics = lazy(() => import('../views/SalesAnalytics'));
const ResetPassword = lazy(() => import('../views/ResetPassword'));
const ForgotPassword = lazy(() => import('../views/ForgotPassword'));
const Profile = lazy(() => import('../views/Profile'));
const AdPublish = lazy(() => import('../views/AdPublish'));
const MarketplaceStore = lazy(() => import('../views/marketplace/Store'));
const MarketplaceCart = lazy(() => import('../views/marketplace/Cart'));
const MarketplaceCheckout = lazy(() => import('../views/marketplace/Checkout'));
const MarketplaceOrderConfirmation = lazy(
  () => import('../views/marketplace/OrderConfirmation'),
);
const MarketplacePrivacyPolicy = lazy(
  () => import('../views/marketplace/PrivacyPolicy'),
);
const MarketplaceTermsOfService = lazy(
  () => import('../views/marketplace/TermsOfService'),
);
import ErrorBoundary from '../views/ErrorBoundary';

const lazyRoute = (path, Page) => ({
  path,
  element: (
    <Suspense
      fallback={<PageLoader />}
    >
      <Page />
    </Suspense>
  ),
});

// Lead storefront pages, nested under the Marketplace tab (/purchase-leads).
const marketplaceRoute = (path, Page) =>
  lazyRoute(`/purchase-leads${path}`, Page);

const router = createBrowserRouter([
  {
    path: '/',
    element: <App />,
    errorElement: <ErrorBoundary />,
    children: [
      // Public landing page; it sends logged-in agents on to /business.
      { index: true, element: lazyRoute('/', Landing).element },
      {
        path: '/premiums',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <Premiums />
          </Suspense>
        ),
      },

      {
        path: '/insights',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <Insights />
          </Suspense>
        ),
      },
      {
        path: '/team-production',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <Production />
          </Suspense>
        ),
      },

      {
        path: '/agents',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <Agents />
          </Suspense>
        ),
      },
      {
        path: '/review-triage',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <ReviewTriage />
          </Suspense>
        ),
      },
      {
        path: '/lead-credits',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <LeadCredits />
          </Suspense>
        ),
      },
      // the page was called Refunds; old bookmarks still land on it
      {
        path: '/refunds',
        element: <Navigate to='/lead-credits' replace />,
      },
      {
        path: '/access-requests',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <AccessRequests />
          </Suspense>
        ),
      },
      {
        path: '/sales-analytics',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <SalesAnalytics />
          </Suspense>
        ),
      },
      {
        path: '/purchase-leads',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <Purchase />
          </Suspense>
        ),
      },
      marketplaceRoute('/:leadType/store', MarketplaceStore),
      // One shared cart across segments.
      marketplaceRoute('/cart', MarketplaceCart),
      marketplaceRoute('/checkout', MarketplaceCheckout),
      marketplaceRoute('/order-confirmation', MarketplaceOrderConfirmation),
      // Per-segment URLs from before the shared cart. Stripe still returns
      // orders placed with an older client to the per-segment confirmation.
      {
        path: '/purchase-leads/:leadType/cart',
        element: <Navigate to='/purchase-leads/cart' replace />,
      },
      {
        path: '/purchase-leads/:leadType/checkout',
        element: <Navigate to='/purchase-leads/cart' replace />,
      },
      marketplaceRoute(
        '/:leadType/order-confirmation',
        MarketplaceOrderConfirmation,
      ),
      lazyRoute('/privacy-policy', MarketplacePrivacyPolicy),
      lazyRoute('/terms-of-service', MarketplaceTermsOfService),
      // Legal pages used to live under the Marketplace tab.
      {
        path: '/purchase-leads/privacy-policy',
        element: <Navigate to='/privacy-policy' replace />,
      },
      {
        path: '/purchase-leads/terms-of-service',
        element: <Navigate to='/terms-of-service' replace />,
      },
      {
        path: '/insights',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <Insights />
          </Suspense>
        ),
      },
      {
        path: '/business',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <Business />
          </Suspense>
        ),
      },
      {
        path: '/inbox',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <Inbox />
          </Suspense>
        ),
      },
      {
        path: '/leads',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <Leads />
          </Suspense>
        ),
      },
      {
        path: '/bulk-upload',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <BulkUpload />
          </Suspense>
        ),
      },
      {
        path: '/leaderboard',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <Leaderboard />
          </Suspense>
        ),
      },
      {
        path: '/cashflow',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <AdminRoute>
              <CashFlow />
            </AdminRoute>
          </Suspense>
        ),
      },
      {
        path: '/lead-demand',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <AdminRoute>
              <LeadDemand />
            </AdminRoute>
          </Suspense>
        ),
      },
      {
        path: '/clients',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <Clients />
          </Suspense>
        ),
      },
      {
        path: '/policies',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <Policies />
          </Suspense>
        ),
      },
      {
        path: '/login',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <Login />
          </Suspense>
        ),
      },
      {
        path: '/signup',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <SignUp />
          </Suspense>
        ),
      },
      {
        path: '/forgot-password',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <ForgotPassword />
          </Suspense>
        ),
      },
      {
        path: '/profile',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <Profile />
          </Suspense>
        ),
      },
      {
        path: '/ad-publish',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <AdPublish />
          </Suspense>
        ),
      },
      {
        path: '/reset-password',
        element: (
          <Suspense
            fallback={<PageLoader />}
          >
            <ResetPassword />
          </Suspense>
        ),
      },
    ],
  },
]);

export default router;
