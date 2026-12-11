import { waitUntil } from '@vercel/functions';

/**
 * Lets work carry on after the response is sent. A long-running server just keeps going;
 * on Vercel the function would be frozen, so waitUntil keeps it alive until the work ends.
 */
export function runInBackground(work: Promise<unknown>): void {
  const settled = work.catch(() => undefined);
  if (process.env.VERCEL) waitUntil(settled);
}
