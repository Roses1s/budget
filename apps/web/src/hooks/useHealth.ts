import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';

export interface HealthResponse {
  status: string;
  version: string;
  stage?: string;
  time: string;
}

export function useHealthQuery() {
  return useQuery({
    queryKey: ['health'],
    queryFn: () => apiFetch<HealthResponse>('/api/health'),
    retry: 1,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
}
