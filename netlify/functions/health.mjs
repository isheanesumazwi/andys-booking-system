import { vehicleHealthCheck } from '../../server/customer.js';
import { gmailSender } from '../../server/mail.js';

export default async function handler(request) {
  const body = request.method === 'POST' ? await request.json().catch(() => null) : null;
  const token = new URL(request.url).searchParams.get('t');
  const site = process.env.SITE_URL || process.env.URL || new URL(request.url).origin;
  const result = await vehicleHealthCheck(request.method, token, body, process.env, { send: gmailSender(process.env), site });
  return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store', ...(result.status === 405 ? { Allow: 'GET, POST' } : {}) } });
}

export const config = { path: '/api/health' };
