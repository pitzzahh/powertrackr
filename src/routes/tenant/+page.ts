import { getCurrentBilling, getMyMeter, getPendingBillings } from "#lib/api/tenant.remote.js";

// Navigation waits for the data, so the page never paints "Loading your meter…" first.
export async function load({ data }) {
  // A failed query is left to the page, which shows its own error notice.
  await Promise.all([getMyMeter({}), getPendingBillings({}), getCurrentBilling({})]).catch(
    () => {}
  );
  return data;
}
