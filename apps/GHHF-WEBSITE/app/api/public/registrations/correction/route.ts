import { forwardJsonToBackend } from '../../../../../lib/registration-api';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const body = await request.text();
  return forwardJsonToBackend('/correction', body);
}
