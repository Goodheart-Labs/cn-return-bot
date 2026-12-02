/** The host name of the site that sent the visitor here, or null when there
 *  is none or it is this site. Only the host is kept, never the address: it
 *  says "from Google" or "from X" without saying what the visitor read there. */
export function referrerHost(referrer: string, ownHost: string): string | null {
  try {
    const host = new URL(referrer).hostname;
    return host && host !== ownHost ? host : null;
  } catch {
    return null;
  }
}
