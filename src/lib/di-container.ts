/**
 * A tiny, type-safe dependency-injection container.
 *
 * Why a hand-rolled container instead of a framework?
 *  - zero dependencies, fully local, easy to read.
 *  - enough to honor Dependency Inversion: high-level code asks the container
 *    for an abstraction (a token) and receives whatever concrete implementation
 *    was registered.
 *
 * Registration styles:
 *  - `registerValue`   : an already-constructed instance (e.g. config, logger).
 *  - `registerFactory` : a lazy factory, resolved once and cached (singleton).
 *
 * Tokens are typed via {@link Token} so `resolve` returns the correct type.
 */

/** A branded string token carrying the type it resolves to. */
export type Token<T> = symbol & { readonly __type?: T };

export const createToken = <T>(description: string): Token<T> =>
  Symbol(description) as Token<T>;

type Factory<T> = (container: Container) => T;

interface Registration<T> {
  factory: Factory<T>;
  instance?: T;
  cached: boolean;
}

export class Container {
  private readonly registrations = new Map<symbol, Registration<unknown>>();

  registerValue<T>(token: Token<T>, value: T): this {
    this.registrations.set(token, {
      factory: () => value,
      instance: value,
      cached: true,
    });
    return this;
  }

  registerFactory<T>(token: Token<T>, factory: Factory<T>): this {
    this.registrations.set(token, { factory, cached: false });
    return this;
  }

  has(token: Token<unknown>): boolean {
    return this.registrations.has(token);
  }

  resolve<T>(token: Token<T>): T {
    const registration = this.registrations.get(token) as
      | Registration<T>
      | undefined;

    if (!registration) {
      throw new Error(
        `[Container] No provider registered for token: ${String(token.description)}`,
      );
    }

    if (registration.cached && registration.instance !== undefined) {
      return registration.instance;
    }

    const instance = registration.factory(this);
    registration.instance = instance;
    registration.cached = true;
    return instance;
  }
}
