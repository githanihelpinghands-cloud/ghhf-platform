import {configuredOrigin} from './deployment-origins';

export function registrationBackendUrl(path: string): string | null {
  const configured = configuredOrigin('GHHF_PUBLIC_API_ORIGIN');
  if (!configured) return null;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${configured}/api/public/registrations${normalized}`;
}

export async function forwardJsonToBackend(path: string, bodyText: string, method: 'POST' = 'POST') {
  const target = registrationBackendUrl(path);
  if (!target) {
    return Response.json({ message: 'Public registration service origin not configured' }, { status: 503 });
  }
  try {
    const upstream = await fetch(target, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: bodyText,
      signal: AbortSignal.timeout(15000),
      redirect: 'error',
      cache: 'no-store',
    });
    const text = await upstream.text();
    return new Response(text || '{}', {
      status: upstream.status,
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'application/json',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return Response.json({ message: 'Registration service temporarily unavailable' }, { status: 502 });
  }
}
