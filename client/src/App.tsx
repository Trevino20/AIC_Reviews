import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import type { UserRole } from './lib/api';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { CustomerReviewPage } from './pages/CustomerReviewPage';
import { AdminDashboard } from './pages/admin/AdminDashboard';
import { AdminBusinesses } from './pages/admin/AdminBusinesses';
import { AdminUsers } from './pages/admin/AdminUsers';
import { AdminAIConfig } from './pages/admin/AdminAIConfig';
import { AdminQrNfc } from './pages/admin/AdminQrNfc';
import { BusinessDashboard } from './pages/business/BusinessDashboard';
import { BusinessProfile } from './pages/business/BusinessProfile';
import { BusinessAIPrompt } from './pages/business/BusinessAIPrompt';
import { BusinessQrNfc } from './pages/business/BusinessQrNfc';
import { BusinessHistory } from './pages/business/BusinessHistory';

function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
        Verifying session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (!allowedRoles.includes(user.role)) {
    if (user.role === 'SUPER_ADMIN') return <Navigate to="/admin" replace />;
    if (user.role === 'BUSINESS_ADMIN' || user.role === 'BUSINESS_STAFF') {
      return <Navigate to="/business" replace />;
    }
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />

          {/* Super Admin Portal */}
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/businesses"
            element={
              <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                <AdminBusinesses />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/users"
            element={
              <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                <AdminUsers />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/ai-config"
            element={
              <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                <AdminAIConfig />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/qr-nfc"
            element={
              <ProtectedRoute allowedRoles={['SUPER_ADMIN']}>
                <AdminQrNfc />
              </ProtectedRoute>
            }
          />

          {/* Business Management Portal */}
          <Route
            path="/business"
            element={
              <ProtectedRoute allowedRoles={['BUSINESS_ADMIN', 'BUSINESS_STAFF']}>
                <BusinessDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/business/profile"
            element={
              <ProtectedRoute allowedRoles={['BUSINESS_ADMIN', 'BUSINESS_STAFF']}>
                <BusinessProfile />
              </ProtectedRoute>
            }
          />
          <Route
            path="/business/ai-prompt"
            element={
              <ProtectedRoute allowedRoles={['BUSINESS_ADMIN', 'BUSINESS_STAFF']}>
                <BusinessAIPrompt />
              </ProtectedRoute>
            }
          />
          <Route
            path="/business/qr-nfc"
            element={
              <ProtectedRoute allowedRoles={['BUSINESS_ADMIN', 'BUSINESS_STAFF']}>
                <BusinessQrNfc />
              </ProtectedRoute>
            }
          />
          <Route
            path="/business/history"
            element={
              <ProtectedRoute allowedRoles={['BUSINESS_ADMIN', 'BUSINESS_STAFF']}>
                <BusinessHistory />
              </ProtectedRoute>
            }
          />

          {/* Customer-Facing Dedicated Business Review Page */}
          <Route path="/:slug" element={<CustomerReviewPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
