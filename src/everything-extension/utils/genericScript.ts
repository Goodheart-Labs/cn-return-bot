import { browser } from "#imports";

// One registration covers every noted hostname. The browser keeps the whole
// script file in memory for each registration, so registering it once per
// hostname takes hundreds of megabytes.
const GENERIC_SCRIPT_ID = "cn-generic";

/** The custom-domain Substack detector (entrypoints/substack-domain.content.ts)
 *  sends this when the page it runs on is a Substack publication. */
export const SUBSTACK_DOMAIN_MESSAGE_TYPE = "cn-substack-domain";

export const hostnamePattern = (hostname: string) => `*://${hostname}/*`;

const registeredGenericScripts = () => browser.scripting.getRegisteredContentScripts({ ids: [GENERIC_SCRIPT_ID] });

export async function registeredGenericHostnames(): Promise<string[]> {
  const [script] = await registeredGenericScripts();
  return (script?.matches ?? []).map((pattern) => new URL(pattern.replace("*", "https")).hostname);
}

export async function setGenericHostnames(hostnames: string[]): Promise<void> {
  if (!hostnames.length) return browser.scripting.unregisterContentScripts({ ids: [GENERIC_SCRIPT_ID] });
  const script = {
    id: GENERIC_SCRIPT_ID,
    matches: hostnames.map(hostnamePattern),
    js: ["/content-scripts/generic.js"],
    runAt: "document_idle" as const,
    persistAcrossSessions: true,
  };
  if ((await registeredGenericScripts()).length) await browser.scripting.updateContentScripts([script]);
  else await browser.scripting.registerContentScripts([script]);
}
