import { signUpForReminders } from '../../server/customer.js';

export default async function handler(request) {
  const body = await request.json().catch(() => null);
  const result = await signUpForReminders(request.method, body, process.env);
  return Response.json(result.body, { status: result.status, headers: { 'Cache-Control': 'no-store', ...(result.status === 405 ? { Allow: 'POST' } : {}) } });
}

export const config = { path: '/api/reminders' };
