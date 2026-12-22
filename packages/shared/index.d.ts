export type ServiceState = 'ok' | 'unavailable';

export interface ApiHealthResponse {
  status: 'ok';
  service: 'helpflow-api';
  timestamp: string;
}

export interface ApiReadinessResponse {
  status: 'ready' | 'not_ready';
  service: 'helpflow-api';
  timestamp: string;
  checks: {
    database: ServiceState;
    redis: ServiceState;
  };
}

export class ApiClientError extends Error {
  statusCode?: number;
  constructor(message: string, statusCode?: number);
}

export function getApiHealth(baseUrl: string, fetcher?: typeof fetch): Promise<ApiHealthResponse>;
export function getApiReadiness(
  baseUrl: string,
  fetcher?: typeof fetch,
): Promise<ApiReadinessResponse>;
