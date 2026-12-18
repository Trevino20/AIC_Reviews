import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Edit3,
  KeyRound,
  Plus,
  Power,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { PortalLayout } from '../../components/PortalLayout';
import { apiFetch, type BusinessRecord, type UserRecord, type UserRole } from '../../lib/api';

export function AdminUsers() {
  const [users, setUsers] = useState<UserRecord[]>([]);
  const [businesses, setBusinesses] = useState<BusinessRecord[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [error, setError] = useState('');

  // Create / Edit modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('B2C_OWNER');
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [selectedBizIds, setSelectedBizIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  // Activity modal
  const [activityLogs, setActivityLogs] = useState<
    Array<{ log_id: string; action: string; details: string | null; created_at: string }>
  >([]);
  const [activityUser, setActivityUser] = useState<UserRecord | null>(null);

  // Reset password modal
  const [resetTarget, setResetTarget] = useState<UserRecord | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const loadData = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (roleFilter) params.set('role', roleFilter);
      const [uData, bData] = await Promise.all([
        apiFetch<{ users: UserRecord[] }>(`/api/users?${params.toString()}`),
        apiFetch<{ businesses: BusinessRecord[] }>('/api/businesses'),
      ]);
      setUsers(uData.users);
      setBusinesses(bData.businesses);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users');
    }
  }, [search, roleFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreate = () => {
    setEditingUser(null);
    setFullName('');
    setEmail('');
    setPassword('');
    setRole('B2C_OWNER');
    setStatus('ACTIVE');
    setSelectedBizIds([]);
    setModalOpen(true);
  };

  const openEdit = (u: UserRecord) => {
    setEditingUser(u);
    setFullName(u.full_name);
    setEmail(u.email);
    setPassword('');
    setRole(u.role);
    setStatus(u.status);
    setSelectedBizIds(u.assigned_businesses.map((b) => b.business_id));
    setModalOpen(true);
  };

  const toggleBizCheckbox = (id: string) => {
    setSelectedBizIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingUser) {
        await apiFetch(`/api/users/${editingUser.user_id}`, {
          method: 'PUT',
          body: JSON.stringify({
            full_name: fullName,
            email,
            role,
            status,
            business_ids: selectedBizIds,
          }),
        });
      } else {
        await apiFetch('/api/users', {
          method: 'POST',
          body: JSON.stringify({
            full_name: fullName,
            email,
            password,
            role,
            status,
            business_ids: selectedBizIds,
          }),
        });
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save user');
    } finally {
      setSaving(false);
    }
  };

  const toggleUserStatus = async (u: UserRecord) => {
    if (u.role === 'SUPER_ADMIN') {
      setError('Super Admin accounts cannot be deactivated.');
      return;
    }
    try {
      await apiFetch(`/api/users/${u.user_id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: u.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    }
  };

  const handleDelete = async (u: UserRecord) => {
    if (!window.confirm(`Delete user ${u.full_name}?`)) return;
    try {
      await apiFetch(`/api/users/${u.user_id}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete user');
    }
  };

  const openActivity = async (u: UserRecord) => {
    setActivityUser(u);
    const res = await apiFetch<{ activity: typeof activityLogs }>(`/api/users/${u.user_id}/activity`);
    setActivityLogs(res.activity);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    await apiFetch(`/api/users/${resetTarget.user_id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ new_password: newPassword }),
    });
    setResetTarget(null);
    setNewPassword('');
  };

  return (
    <PortalLayout portalType="admin">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900">User & Role Management</h1>
            <p className="text-sm text-slate-500">
              Manage Super Admins, Business Admins, Staff, and Customers with strict tenant assignments.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Create User
          </button>
        </div>

        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search users by name or email..."
              className="w-full rounded-xl border border-slate-200 py-2 pl-10 pr-3 text-sm"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
          >
            <option value="">All Roles</option>
            <option value="SUPER_ADMIN">Super Admin</option>
            <option value="B2B_OWNER">B2B Owner</option>
            <option value="B2B_STAFF">B2B Staff</option>
            <option value="B2C_OWNER">B2C Owner</option>
            <option value="B2C_STAFF">B2C Staff</option>
            <option value="CUSTOMER">Customer</option>
          </select>
        </div>

        {error && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</div>}

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">User</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Assigned Businesses</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Last Login</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.user_id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-slate-900">{u.full_name}</div>
                      <div className="text-xs text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                        {u.role.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      {u.role === 'SUPER_ADMIN' ? (
                        <span className="text-xs font-medium text-slate-500">All Businesses</span>
                      ) : u.assigned_businesses.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {u.assigned_businesses.map((b) => (
                            <span
                              key={b.business_id}
                              className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700"
                            >
                              {b.business_name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">None assigned</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          u.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {u.last_login_at ? new Date(u.last_login_at).toLocaleString() : 'Never'}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          title="Edit user"
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(u);
                            setNewPassword('');
                          }}
                          title="Reset password"
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <KeyRound className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void openActivity(u)}
                          title="View user activity"
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                        >
                          <Activity className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={u.role === 'SUPER_ADMIN'}
                          onClick={() => void toggleUserStatus(u)}
                          title={
                            u.role === 'SUPER_ADMIN'
                              ? 'Super Admin accounts are always active'
                              : 'Toggle active status'
                          }
                          className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <Power className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={u.role === 'SUPER_ADMIN'}
                          onClick={() => void handleDelete(u)}
                          title={
                            u.role === 'SUPER_ADMIN'
                              ? 'Super Admin accounts cannot be deleted'
                              : 'Delete user'
                          }
                          className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-35"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Create/Edit User Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {editingUser ? 'Edit User' : 'Create User'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleSaveUser} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Full Name *</label>
                <input
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Email *</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              {!editingUser && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Password *</label>
                  <input
                    required
                    type="password"
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Role</label>
                  <select
                    disabled={editingUser?.role === 'SUPER_ADMIN'}
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                  >
                    <option value="SUPER_ADMIN">Super Admin</option>
                    <option value="B2B_OWNER">B2B Owner</option>
                    <option value="B2B_STAFF">B2B Staff</option>
                    <option value="B2C_OWNER">B2C Owner</option>
                    <option value="B2C_STAFF">B2C Staff</option>
                    <option value="CUSTOMER">Customer</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Status</label>
                  <select
                    disabled={editingUser?.role === 'SUPER_ADMIN'}
                    value={status}
                    onChange={(e) => setStatus(e.target.value as 'ACTIVE' | 'INACTIVE')}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </div>
              </div>

              {(role === 'B2C_OWNER' || role === 'B2C_STAFF' || role === 'B2B_STAFF') && (
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                    Assign to Businesses
                  </label>
                  <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 p-3">
                    {businesses.map((b) => (
                      <label key={b.business_id} className="flex items-center gap-2 text-sm text-slate-700">
                        <input
                          type="checkbox"
                          checked={selectedBizIds.includes(b.business_id)}
                          onChange={() => toggleBizCheckbox(b.business_id)}
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                        />
                        {b.business_name}
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  {saving ? 'Saving...' : 'Save User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="font-display text-base font-bold text-slate-900">
              Reset Password for {resetTarget.full_name}
            </h3>
            <form onSubmit={handleResetPassword} className="mt-4 space-y-4">
              <input
                type="password"
                required
                minLength={6}
                placeholder="New password (min 6 chars)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white"
                >
                  Update Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* User Activity Modal */}
      {activityUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">
                Activity Log: {activityUser.full_name}
              </h3>
              <button type="button" onClick={() => setActivityUser(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>
            {activityLogs.length === 0 ? (
              <p className="text-sm text-slate-500">No recorded activity yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {activityLogs.map((l) => (
                  <div key={l.log_id} className="py-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-semibold text-indigo-700">{l.action}</span>
                      <span className="text-slate-400">{new Date(l.created_at).toLocaleString()}</span>
                    </div>
                    {l.details && <div className="mt-1 text-slate-600">{l.details}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </PortalLayout>
  );
}
