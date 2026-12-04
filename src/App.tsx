import { useEffect, useState } from 'react';
import { AppShell, type AppRoute } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import { AdminPage } from './pages/AdminPage';
import { AuthPage } from './pages/AuthPage';
import { ContactPage } from './pages/ContactPage';
import { DashboardPage } from './pages/DashboardPage';
import { PackagesPage } from './pages/PackagesPage';
import { ReferralsPage } from './pages/ReferralsPage';
import { TasksPage } from './pages/TasksPage';
import { WalletPage } from './pages/WalletPage';

const VALID_ROUTES: AppRoute[] = [
  '/',
  '/tasks',
  '/wallet',
  '/referrals',
  '/packages',
  '/contact',
  '/admin',
  '/auth',
];

function parseRoute(pathname: string): AppRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/dashboard') return '/';
  if (clean === '/community') return '/referrals';
  if (VALID_ROUTES.includes(clean as AppRoute)) {
    return clean as AppRoute;
  }
  return '/';
}

function AppRouter() {
  const [route, setRoute] = useState<AppRoute>(() => parseRoute(window.location.pathname));

  useEffect(() => {
    const onPop = () => setRoute(parseRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  function navigate(nextRoute: AppRoute) {
    if (nextRoute !== route) {
      window.history.pushState({}, '', nextRoute);
      setRoute(nextRoute);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  return (
    <AppShell currentRoute={route} onNavigate={navigate}>
      {route === '/' && <DashboardPage onNavigate={navigate} />}
      {route === '/tasks' && <TasksPage onNavigate={navigate} />}
      {route === '/wallet' && <WalletPage onNavigate={navigate} />}
      {route === '/referrals' && <ReferralsPage onNavigate={navigate} />}
      {route === '/packages' && <PackagesPage onNavigate={navigate} />}
      {route === '/contact' && <ContactPage />}
      {route === '/admin' && <AdminPage onNavigate={navigate} />}
      {route === '/auth' && <AuthPage onNavigate={navigate} />}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
