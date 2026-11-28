import { Router } from 'express';

/** Liveness probe for the hosting platform (Render, Koyeb...) and uptime monitors. */
export function createHealthRouter(): Router {
  const router = Router();
  router.get('/', (_req, res) => {
    res.json({ status: 'ok', uptimeSec: Math.round(process.uptime()) });
  });
  return router;
}
