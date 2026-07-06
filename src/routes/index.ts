import { Router } from 'express';
import type { Container } from '../lib/di-container.js';
import { TOKENS } from '../lib/tokens.js';
import type { IController } from '../interfaces/IController.js';
import { HealthController } from '../controllers/health.controller.js';
import { VideosController } from '../controllers/videos.controller.js';
import { ClipsController } from '../controllers/clips.controller.js';

/**
 * Central route registrar (the app's routing table).
 *
 * It builds each controller — resolving dependencies from the DI container —
 * and mounts it at its own `basePath`. Adding a feature later is a one-line
 * change here: construct the controller and push it into `controllers`. Nothing
 * else in the app needs to know about the new routes (Open/Closed principle).
 */
export function createRouter(container: Container): Router {
  const router = Router();

  const env = container.resolve(TOKENS.Env);

  const controllers: IController[] = [
    new HealthController(env),
    new VideosController(
      container.resolve(TOKENS.VideoRepository),
      container.resolve(TOKENS.JobRunner),
      container.resolve(TOKENS.StoragePaths),
      container.resolve(TOKENS.ClipRepository),
    ),
    new ClipsController(container.resolve(TOKENS.ClipRepository)),
  ];

  for (const controller of controllers) {
    router.use(controller.basePath, controller.register());
  }

  return router;
}
