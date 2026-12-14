'use client';

import { useCallback, useEffect, useState } from 'react';
import type { HealthStatus } from '@inteflow/shared';
import { getHealth } from '@/services/health.api';
import { ApiRequestError } from '@/services/api-client';

interface HealthState {
  data: HealthStatus | null;
  error: string | null;
  loading: boolean;
  checkedAt: Date | null;
}

/** Polls GET /api/v1/health. */
export function useHealth(intervalMs = 30_000) {
  const [state, setState] = useState<HealthState>({
    data: null,
    error: null,
    loading: true,
    checkedAt: null,
  });

  const refresh = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    try {
      const data = await getHealth();
      setState({ data, error: null, loading: false, checkedAt: new Date() });
    } catch (error) {
      setState({
        data: null,
        error:
          error instanceof ApiRequestError
            ? error.message
            : 'Unexpected error while checking the API.',
        loading: false,
        checkedAt: new Date(),
      });
    }
  }, []);

  useEffect(() => {
    // Initial check, then poll. The first call is deferred so state is not
    // set synchronously inside the effect.
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, intervalMs);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [refresh, intervalMs]);

  return { ...state, refresh };
}
