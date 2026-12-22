import { signUpForReminders } from '../server/customer.js';

export default async function handler(req, res) {
  const result = await signUpForReminders(req.method, req.body, process.env);
  res.setHeader('Cache-Control', 'no-store');
  if (result.status === 405) res.setHeader('Allow', 'POST');
  res.status(result.status).json(result.body);
}
