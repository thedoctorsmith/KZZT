import { useEffect, useState } from 'react';
import { socket } from '../lib/socket';
import { fetchWithAuth } from '../lib/api';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

/** Open reports (shield badge, administrators only), updated live. */
export function useAdminOpenReports(isAdmin: boolean | undefined, userId: string | undefined) {
  const [adminOpenReports, setAdminOpenReports] = useState(0);

  useEffect(() => {
    if (!isAdmin) {
      setAdminOpenReports(0);
      return;
    }
    fetchWithAuth(`${API_BASE_URL}/api/admin/reports/open-count`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (typeof data?.count === 'number') setAdminOpenReports(data.count);
      })
      .catch(() => {});
    const onReportsOpen = (data: { count: number }) => setAdminOpenReports(data.count);
    socket.on('admin:reports_open', onReportsOpen);
    return () => {
      socket.off('admin:reports_open', onReportsOpen);
    };
  }, [isAdmin, userId]);

  return adminOpenReports;
}
