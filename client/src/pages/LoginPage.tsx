import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Lock, Mail, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(email, password);
      if (user.role === 'SUPER_ADMIN') {
        navigate('/admin');
      } else if (
        user.role === 'B2C_OWNER' ||
        user.role === 'B2C_STAFF' ||
        user.role === 'B2B_OWNER' ||
        user.role === 'B2B_STAFF'
      ) {
        navigate('/business');
      } else {
        navigate('/taj-restaurant');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoEmail: string, demoPass: string) => {
    setEmail(demoEmail);
    setPassword(demoPass);
    setError('');
  };

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <Link
          to="/"
          className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Home
        </Link>

        <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-xl shadow-slate-200/50">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/25">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900">Sign in to ReviewPulse</h1>
              <p className="text-xs text-slate-500">Super Admin & Business Management Portals</p>
            </div>
          </div>

          {error && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@reviewpulse.ai"
                  className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-6 border-t border-slate-100 pt-5">
            <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Quick Demo Credentials
            </p>
            <div className="grid gap-2">
              <button
                type="button"
                onClick={() => fillDemo('admin@reviewpulse.ai', 'Admin@123456')}
                className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-left text-xs hover:bg-slate-50"
              >
                <span className="font-semibold text-slate-800">Super Admin</span>
                <span className="font-mono text-slate-500">admin@reviewpulse.ai</span>
              </button>
              <button
                type="button"
                onClick={() => fillDemo('b2b@abcagency.com', 'B2B@123456')}
                className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-left text-xs hover:bg-slate-50"
              >
                <span className="font-semibold text-slate-800">B2B Agency Owner</span>
                <span className="font-mono text-slate-500">b2b@abcagency.com</span>
              </button>
              <button
                type="button"
                onClick={() => fillDemo('rajesh@tajrestaurant.com', 'Business@123')}
                className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-left text-xs hover:bg-slate-50"
              >
                <span className="font-semibold text-slate-800">B2C Owner (Taj)</span>
                <span className="font-mono text-slate-500">rajesh@tajrestaurant.com</span>
              </button>
              <button
                type="button"
                onClick={() => fillDemo('priya@tajrestaurant.com', 'Staff@123')}
                className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-left text-xs hover:bg-slate-50"
              >
                <span className="font-semibold text-slate-800">B2C Staff (Taj)</span>
                <span className="font-mono text-slate-500">priya@tajrestaurant.com</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
