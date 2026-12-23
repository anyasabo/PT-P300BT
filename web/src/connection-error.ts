/*
 * connection-error.ts — what a failed connection means for the user.
 */

import { errorMessage, errorName } from './printer';

export interface FailedConnection {
  error: unknown;
  /** Seconds from the start of the connection, or null if no port was open. */
  seconds: number | null;
  bluetooth: boolean;
}

export function connectionErrorText({ error, seconds, bluetooth }: FailedConnection): string {
  const message = errorMessage(error) || String(error);
  if (/user gesture/i.test(message)) {
    return 'The browser did not show its list of printers. Click “Connect printer” again.';
  }
  if (/secure context|insecure/i.test(message) || window.location.protocol === 'file:') {
    return 'The browser connects only from a page with HTTPS or from http://localhost.';
  }
  if (seconds === null) return `Connection failed: ${message}`;

  let text =
    `Connection failed: ${message} (${errorName(error)}, after ${seconds.toFixed(1)} s). ` +
    'Check that the printer is on: it turns itself off when idle.';
  if (errorName(error) === 'NetworkError' && bluetooth) {
    // Chrome on macOS can keep an old connection to the printer after a
    // disconnect. Each new open then fails until the browser quits: a
    // restart of the printer or of Bluetooth does not help. The error is
    // the same as for a printer that is off, so give both causes.
    text +=
      ' If it is on, quit the browser fully (Cmd+Q on a Mac) and open it again:' +
      ' it can hold an old connection to the printer.';
  }
  return text;
}
