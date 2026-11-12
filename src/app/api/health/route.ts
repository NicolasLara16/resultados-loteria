/**
 * Healthcheck (docs/00 §7). No C0 não há ingestão nem snapshot; o status de
 * dados é reportado como "not-configured" (nunca dado fictício).
 */
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json(
    { status: 'ok', data: 'not-configured', time: new Date().toISOString() },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
