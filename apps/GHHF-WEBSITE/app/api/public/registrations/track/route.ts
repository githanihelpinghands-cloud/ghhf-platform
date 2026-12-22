import { forwardJsonToBackend } from '../../../../../lib/registration-api';

export const dynamic = 'force-dynamic';

export async function GET() {
  return Response.json(
    { message: 'Provide application reference, registered mobile number, and date of birth via verification form.' },
    { status: 400, headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  const body = await request.text();
  return forwardJsonToBackend('/track', body);
}
