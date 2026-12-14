import type { HealthStatus } from '@inteflow/shared';
import { apiRequest } from './api-client';

export function getHealth(): Promise<HealthStatus> {
  return apiRequest<HealthStatus>('/health', { cache: 'no-store' });
}
