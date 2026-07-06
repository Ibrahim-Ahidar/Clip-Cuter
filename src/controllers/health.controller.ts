import { Router } from 'express';
import type { Request, Response } from 'express';
import { APP } from '../constants/index.js';
import type { IController } from '../interfaces/IController.js';
import type { Env } from '../config/env.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiResponse } from '../utils/ApiResponse.js';

/**
 * Exposes liveness/readiness style information at `/health`.
 *
 * Implemented as an {@link IController} so it is mounted the same way every
 * future controller will be. Its dependencies (currently just `env`) are passed
 * in via the constructor rather than imported, illustrating the DI pattern the
 * rest of the app should follow.
 */
export class HealthController implements IController {
  public readonly basePath = '/health';

  constructor(private readonly env: Env) {}

  register(): Router {
    const router = Router();
    router.get('/', asyncHandler(this.getHealth));
    return router;
  }

  private readonly getHealth = async (
    _req: Request,
    res: Response,
  ): Promise<void> => {
    ApiResponse.ok(res, {
      status: 'ok',
      name: APP.NAME,
      version: APP.VERSION,
      environment: this.env.NODE_ENV,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  };
}
