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
    if (user.role === 'B2B_OWNER' || user.role === 'B2B_STAFF') {
      return <Navigate to="/business" replace />;
    }
    if (user.role === 'B2C_OWNER' || user.role === 'B2C_STAFF') {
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

          {/* Business Management Portal (B2C + B2B access during Phase 1) */}
          <Route
            path="/business"
            element={
              <ProtectedRoute allowedRoles={['B2C_OWNER', 'B2C_STAFF', 'B2B_OWNER', 'B2B_STAFF']}>
                <BusinessDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/business/profile"
            element={
              <ProtectedRoute allowedRoles={['B2C_OWNER', 'B2C_STAFF', 'B2B_OWNER', 'B2B_STAFF']}>
                <BusinessProfile />
              </ProtectedRoute>
            }
          />
          <Route
            path="/business/ai-prompt"
            element={
              <ProtectedRoute allowedRoles={['B2C_OWNER', 'B2C_STAFF', 'B2B_OWNER', 'B2B_STAFF']}>
                <BusinessAIPrompt />
              </ProtectedRoute>
            }
          />
          <Route
            path="/business/qr-nfc"
            element={
              <ProtectedRoute allowedRoles={['B2C_OWNER', 'B2C_STAFF', 'B2B_OWNER', 'B2B_STAFF']}>
                <BusinessQrNfc />
              </ProtectedRoute>
            }
          />
          <Route
            path="/business/history"
            element={
              <ProtectedRoute allowedRoles={['B2C_OWNER', 'B2C_STAFF', 'B2B_OWNER', 'B2B_STAFF']}>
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
