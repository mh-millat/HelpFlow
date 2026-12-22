export class ApiClientError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
  }
}

function normalizeBaseUrl(baseUrl) {
  try {
    const url = new URL(baseUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:')
      throw new Error('Unsupported protocol');
    return url.toString().replace(/\/$/, '');
  } catch {
    throw new ApiClientError('The API base URL is invalid.');
  }
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    throw new ApiClientError('The API returned an invalid response.', response.status);
  }
}

export async function getApiHealth(baseUrl, fetcher = fetch) {
  const response = await fetcher(`${normalizeBaseUrl(baseUrl)}/health`, {
    headers: { accept: 'application/json' },
    cache: 'no-store',
  });
  const body = await readJson(response);
  if (!response.ok || body.status !== 'ok') {
    throw new ApiClientError('The API health check failed.', response.status);
  }
  return body;
}

export async function getApiReadiness(baseUrl, fetcher = fetch) {
  const response = await fetcher(`${normalizeBaseUrl(baseUrl)}/ready`, {
    headers: { accept: 'application/json' },
    cache: 'no-store',
  });
  const body = await readJson(response);
  if (response.status !== 200 && response.status !== 503) {
    throw new ApiClientError('The API readiness check failed.', response.status);
  }
  return body;
}
