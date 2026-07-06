import type { Router } from 'express';

/**
 * Contract for a controller module.
 *
 * Each controller exposes a `basePath` and a configured Express `Router`.
 * The route registrar mounts them uniformly, so adding a new feature is just:
 * implement `IController`, then register it. Controllers never know how they
 * are wired into the app (Open/Closed principle).
 */
export interface IController {
  readonly basePath: string;
  register(): Router;
}
