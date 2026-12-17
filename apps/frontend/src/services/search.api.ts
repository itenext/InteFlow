import type { SearchKind, SearchResults } from '@inteflow/shared';
import { apiRequest } from './api-client';

/** Global search: everything the signed-in person can open that matches. */
export const search = (
  q: string,
  kind?: SearchKind,
  signal?: AbortSignal,
): Promise<SearchResults> => {
  const params = new URLSearchParams({ q });
  if (kind) params.set('kind', kind);
  return apiRequest(`/search?${params}`, { signal });
};
