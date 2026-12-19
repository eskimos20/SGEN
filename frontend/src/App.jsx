import { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CalendarProvider } from './context/CalendarContext';
import Layout from './components/shared/Layout';

const Login = lazy(() => import('./pages/Login'));
const ChangePassword = lazy(() => import('./pages/ChangePassword'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const AdminPanel = lazy(() => import('./pages/AdminPanel'));
const Profile = lazy(() => import('./pages/Profile'));
const Statistics = lazy(() => import('./pages/Statistics'));
const WorkoutMode = lazy(() => import('./pages/WorkoutMode'));
const Gear = lazy(() => import('./pages/Gear'));
const Calendar = lazy(() => import('./pages/Calendar'));
const WorkoutCreator = lazy(() => import('./pages/WorkoutCreator'));
const SearchWorkouts = lazy(() => import('./pages/SearchWorkouts'));
const BikeFit = lazy(() => import('./pages/BikeFit'));
const Achievements = lazy(() => import('./pages/Achievements'));
const Nutrition = lazy(() => import('./pages/Nutrition'));
const Monitoring = lazy(() => import('./pages/Monitoring'));

const ProtectedRoute = ({ children, adminOnly = false, userOnly = false, allowChangePassword = false }) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (user.bootstrapMode && location.pathname !== '/admin') {
    return <Navigate to="/admin" replace />;
  }

  // Allow access to change-password page even if mustChangePassword is true
  if (user.mustChangePassword && !allowChangePassword && location.pathname !== '/change-password') {
    return <Navigate to="/change-password" replace />;
  }

  if (adminOnly && user.role !== 'ADMIN') {
    return <Navigate to="/dashboard" replace />;
  }

  // Redirect admin away from user-only pages
  if (userOnly && user.role === 'ADMIN') {
    return <Navigate to="/admin" replace />;
  }

  return children;
};

const AppRoutes = () => {
  const { user } = useAuth();

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to={user.role === 'ADMIN' ? '/admin' : '/dashboard'} replace /> : <Login />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }
      >
        <Route path="change-password" element={<ChangePassword />} />
        <Route index element={<Navigate to={user?.role === 'ADMIN' ? '/admin' : '/dashboard'} replace />} />
        <Route path="dashboard" element={
          <ProtectedRoute userOnly>
            <Dashboard />
          </ProtectedRoute>
        } />
        <Route path="profile" element={
          <ProtectedRoute userOnly>
            <Profile />
          </ProtectedRoute>
        } />
        <Route path="workout-mode" element={
          <ProtectedRoute userOnly>
            <WorkoutMode />
          </ProtectedRoute>
        } />
        <Route path="statistics" element={
          <ProtectedRoute userOnly>
            <Statistics />
          </ProtectedRoute>
        } />
        <Route path="gear" element={
          <ProtectedRoute userOnly>
            <Gear />
          </ProtectedRoute>
        } />
        <Route path="connections" element={
          <ProtectedRoute userOnly>
            <Navigate to="/profile" replace />
          </ProtectedRoute>
        } />
        <Route path="calendar" element={
          <ProtectedRoute userOnly>
            <Calendar />
          </ProtectedRoute>
        } />
        <Route path="workout-creator" element={
          <ProtectedRoute userOnly>
            <WorkoutCreator />
          </ProtectedRoute>
        } />
        <Route path="search-workouts" element={
          <ProtectedRoute userOnly>
            <SearchWorkouts />
          </ProtectedRoute>
        } />
        <Route path="bikefit" element={
          <ProtectedRoute userOnly>
            <BikeFit />
          </ProtectedRoute>
        } />
        <Route path="achievements" element={
          <ProtectedRoute userOnly>
            <Achievements />
          </ProtectedRoute>
        } />
        <Route path="nutrition" element={
          <ProtectedRoute userOnly>
            <Nutrition />
          </ProtectedRoute>
        } />
        <Route
          path="admin"
          element={
            <ProtectedRoute adminOnly>
              <AdminPanel />
            </ProtectedRoute>
          }
        />
        <Route
          path="monitoring"
          element={
            <ProtectedRoute adminOnly>
              <Monitoring />
            </ProtectedRoute>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to={user?.role === 'ADMIN' ? '/admin' : '/dashboard'} replace />} />
    </Routes>
  );
};

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <CalendarProvider>
          <Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600"></div>
              </div>
            }
          >
            <AppRoutes />
          </Suspense>
        </CalendarProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
