// Lightweight health endpoint for Vercel & uptime checks (GET /api/health).
import { VERSION } from '../lib/keys.js';

export default function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.statusCode = 200;
  res.end(JSON.stringify({
    ok: true,
    service: 'anticodex',
    version: VERSION,
    time: new Date().toISOString()
  }));
}
