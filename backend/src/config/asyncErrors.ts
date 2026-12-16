import { createRequire } from "node:module";
import { addLog } from "../services/logs.service.js";

/**
 * One failed request must never stop the server.
 *
 * Express 4 only catches errors thrown straight away. Our handlers are
 * async, so an error inside one becomes a rejected promise that Express
 * ignores, and Node ends the whole process: web API, both Telegram bots,
 * payouts and refunds. This passes those rejections to the global error
 * handler in app.ts, so the caller gets a 500 and everyone else carries on.
 *
 * Express 5 does this by itself: delete catchAsyncErrors when upgrading.
 */
type Next = (err?: unknown) => void;
type Layer = { handle: (...args: unknown[]) => unknown };
type LayerClass = { prototype: { handle_request: (this: Layer, req: unknown, res: unknown, next: Next) => void } };

export function catchAsyncErrors() {
  const LayerCtor = createRequire(import.meta.url)("express/lib/router/layer.js") as LayerClass;
  if (typeof LayerCtor?.prototype?.handle_request !== "function") {
    throw new Error("catchAsyncErrors: Express internals changed, async errors would stop the server.");
  }

  LayerCtor.prototype.handle_request = function (req, res, next) {
    // Four arguments means an error handler, which Express skips here.
    if (this.handle.length > 3) return next();
    try {
      const result = this.handle(req, res, next);
      if (result instanceof Promise) result.catch((err: unknown) => next(err ?? new Error("Handler rejected without a reason.")));
    } catch (err) {
      next(err);
    }
  };
}

/** Last resort for work outside a request (jobs, alerts sent without waiting): record it and keep running. */
export function logUnhandledRejections() {
  process.on("unhandledRejection", (reason) => {
    console.error("Unhandled rejection:", reason);
    addLog({
      level: "error",
      message: "Unhandled rejection outside a request",
      detail: reason instanceof Error ? (reason.stack ?? reason.message) : String(reason),
    });
  });
}
