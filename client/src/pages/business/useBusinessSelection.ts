import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';

export function useBusinessSelection() {
  const { user } = useAuth();
  const [selectedBusinessId, setSelectedBusinessId] = useState<string>(() => {
    return localStorage.getItem('rp_selected_business_id') || '';
  });

  useEffect(() => {
    const list = user?.assigned_businesses || [];
    if (list.length === 0) return;
    const valid = list.some((b) => b.business_id === selectedBusinessId);
    if (!valid) {
      const firstId = list[0].business_id;
      setSelectedBusinessId(firstId);
      localStorage.setItem('rp_selected_business_id', firstId);
    }
  }, [user, selectedBusinessId]);

  const handleSelect = (id: string) => {
    setSelectedBusinessId(id);
    localStorage.setItem('rp_selected_business_id', id);
  };

  return {
    selectedBusinessId,
    setSelectedBusinessId: handleSelect,
    assignedBusinesses: user?.assigned_businesses || [],
  };
}
