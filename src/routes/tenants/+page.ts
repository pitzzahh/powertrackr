import { getPendingReviews, getTenants } from "#lib/api/tenant.remote.js";

// Navigation waits for the data, so the page never paints "Loading tenants…" first.
export async function load({ data }) {
  // A failed query is left to the page, which shows its own error notice.
  await Promise.all([getTenants({}), getPendingReviews({})]).catch(() => {});
  return data;
}
