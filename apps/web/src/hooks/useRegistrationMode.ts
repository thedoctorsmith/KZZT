import { useEffect, useState } from 'react';
import type { RegistrationMode } from '@kzzt/shared';
import { API_BASE_URL } from '../lib/api';

/** Registration mode set in the console (null until known, or if the API does not answer). */
export function useRegistrationMode(): RegistrationMode | null {
  const [mode, setMode] = useState<RegistrationMode | null>(null);
  useEffect(() => {
    fetch(`${API_BASE_URL}/api/auth/registration-config`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => setMode(data?.mode ?? null))
      .catch(() => {});
  }, []);
  return mode;
}
