/* Runs the steps of cn-walk's 5-minute tidy so that one failing step does not
 * stop the steps after it (GOO-885). From 2026-11-22 to 11-25 a slow database
 * report failed at the top of the reader-demand step on every pass, the walk
 * restarted each time, and the retry step behind it never ran. Nobody was
 * told for three days. */

export type TidyStep = { name: string; run: () => Promise<unknown> };

/** A step that failed on this many passes in a row is told to Slack, once.
 *  An alert Slack refused is sent again on the next pass. */
export const FAILED_PASSES_BEFORE_ALERT = 3;

/** Returns the function that runs one tidy pass. A failed step is logged and
 *  the next step still runs. The alert names the steps only: an error's text
 *  can hold a database address, so it stays in the service's log. */
export function tidyRunner(alert: (text: string) => Promise<void>, log: (line: string) => void = console.error) {
  const failedInARow = new Map<string, number>();
  const alerted = new Set<string>();
  return async (steps: TidyStep[]): Promise<void> => {
    const toAlert: string[] = [];
    for (const step of steps) {
      try {
        await step.run();
        failedInARow.delete(step.name);
        alerted.delete(step.name);
      } catch (err) {
        const failed = (failedInARow.get(step.name) ?? 0) + 1;
        failedInARow.set(step.name, failed);
        log(`[walk] tidy step "${step.name}" failed, ${failed} in a row: ${(err as Error)?.message ?? err}`);
        if (failed >= FAILED_PASSES_BEFORE_ALERT && !alerted.has(step.name)) toAlert.push(step.name);
      }
    }
    if (!toAlert.length) return;
    try {
      await alert(`:warning: cn-walk's tidy has failed ${FAILED_PASSES_BEFORE_ALERT} or more times in a row at: ${toAlert.join(", ")}. Its other steps still run. The error is in cn-walk's log on the services box.`);
      for (const name of toAlert) alerted.add(name);
    } catch (err) {
      log(`[walk] could not tell Slack about the failing tidy steps: ${(err as Error)?.message ?? err}`);
    }
  };
}
