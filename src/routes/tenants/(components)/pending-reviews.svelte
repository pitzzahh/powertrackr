<script lang="ts" module>
  import type { PendingReview } from "#lib/types/tenant.js";

  export type PendingReviewsProps = { reviews: PendingReview[] };
</script>

<script lang="ts">
  import * as Card from "#lib/components/ui/card/index.js";
  import { Button } from "#lib/components/ui/button/index.js";
  import { Input } from "#lib/components/ui/input/index.js";
  import { Label } from "#lib/components/ui/label/index.js";
  import { approveSubmission, rejectSubmission } from "#lib/api/tenant.remote.js";
  import { notifyResult } from "#lib/utils/notify.js";
  import { formatDate } from "#lib/utils/format.js";

  let { reviews }: PendingReviewsProps = $props();

  let busy = $state<string | null>(null);
  // Review being rejected, and the reason the tenant will see.
  let rejecting = $state<string | null>(null);
  let reason = $state("");

  async function approve(id: string) {
    busy = id;
    await notifyResult({
      loading: "Approving reading...",
      success: "Reading approved",
      failure: "Failed to approve reading",
      run: () => approveSubmission({ id }),
    });
    busy = null;
  }

  async function reject(event: SubmitEvent, id: string) {
    event.preventDefault();
    busy = id;
    const done = await notifyResult({
      loading: "Rejecting reading...",
      success: "Reading rejected; the tenant can resubmit",
      failure: "Failed to reject reading",
      run: () => rejectSubmission({ id, reason }),
    });
    if (done) {
      rejecting = null;
      reason = "";
    }
    busy = null;
  }
</script>

<Card.Root>
  <Card.Header class="border-b">
    <h2 class="text-sm leading-none font-semibold tracking-tight">Readings to review</h2>
    <Card.Description class="text-xs">
      Approving applies the reading to the bill; rejecting asks the tenant to resubmit.
    </Card.Description>
  </Card.Header>
  <Card.Content>
    <ul class="divide-y">
      {#each reviews as review (review.id)}
        <li class="space-y-3 py-3 first:pt-0 last:pb-0">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="min-w-0 text-sm">
              <p class="font-medium">{review.tenantName}: {review.reading}</p>
              <p class="text-xs text-muted-foreground">
                Billing {formatDate(review.billingDate)} · previous {review.lastBilledReading ??
                  "none"} · usage {review.lastBilledReading === null
                  ? "—"
                  : review.reading - review.lastBilledReading} kWh
              </p>
            </div>
            <div class="flex gap-2">
              <Button size="sm" disabled={busy !== null} onclick={() => approve(review.id)}>
                Approve
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy !== null}
                aria-expanded={rejecting === review.id}
                onclick={() => {
                  rejecting = rejecting === review.id ? null : review.id;
                  reason = "";
                }}
              >
                Reject
              </Button>
            </div>
          </div>
          {#if rejecting === review.id}
            <form class="flex flex-wrap items-end gap-2" onsubmit={(e) => reject(e, review.id)}>
              <div class="grid min-w-48 flex-1 gap-1">
                <Label for="reject-{review.id}" class="text-xs">Reason shown to the tenant</Label>
                <Input id="reject-{review.id}" required maxlength={500} bind:value={reason} />
              </div>
              <Button
                type="submit"
                size="sm"
                variant="destructive"
                disabled={busy !== null || !reason.trim()}
              >
                Reject reading
              </Button>
            </form>
          {/if}
        </li>
      {/each}
    </ul>
  </Card.Content>
</Card.Root>
