<script lang="ts" module>
  import type { TenantReadingDTO } from "#lib/types/billing-info.js";

  export type TenantPaymentsProps = { subMeter: TenantReadingDTO };

  // Local calendar day as yyyy-mm-dd, the value an <input type="date"> takes.
  function todayIso(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
</script>

<script lang="ts">
  import { Button } from "#lib/components/ui/button/index.js";
  import { Input } from "#lib/components/ui/input/index.js";
  import { Label } from "#lib/components/ui/label/index.js";
  import { Trash2 } from "#lib/assets/icons.js";
  import { recordTenantPayment, deleteTenantPayment } from "#lib/api/payment.remote.js";
  import { useBillingStore } from "#lib/stores/billing.svelte.js";
  import { notifyResult } from "#lib/utils/notify.js";
  import { formatDate, formatNumber } from "#lib/utils/format.js";
  import { settle } from "#lib/utils/settlement.js";

  let { subMeter }: TenantPaymentsProps = $props();

  const billingStore = useBillingStore();
  const id = $props.id();

  let busy = $state(false);
  // The Input component binds strings; parsed on submit.
  let amount = $state("");
  let date = $state(todayIso());

  const settlement = $derived(
    subMeter.payment ? settle(subMeter.payment.amount, subMeter.payments ?? []) : null
  );
  // A row marked paid by hand owes nothing even without payment records.
  const remaining = $derived(subMeter.status === "paid" ? 0 : (settlement?.remaining ?? 0));

  async function record(event: SubmitEvent) {
    event.preventDefault();
    const value = Number(amount);
    if (busy || !(value > 0)) return;
    busy = true;
    const saved = await notifyResult({
      loading: "Recording payment...",
      success: "Payment recorded",
      failure: "Failed to record payment",
      run: () => recordTenantPayment({ tenantReadingId: subMeter.id, amount: value, date }),
    });
    if (saved) {
      amount = "";
      await billingStore.refresh();
    }
    busy = false;
  }

  async function remove(paymentId: string) {
    if (busy) return;
    busy = true;
    const removed = await notifyResult({
      loading: "Removing payment...",
      success: "Payment removed",
      failure: "Failed to remove payment",
      run: () => deleteTenantPayment({ id: paymentId }),
    });
    if (removed) await billingStore.refresh();
    busy = false;
  }
</script>

{#if settlement}
  <div class="space-y-3">
    <dl class="grid grid-cols-3 gap-2 text-sm">
      <div>
        <dt class="text-muted-foreground">Charged</dt>
        <dd class="font-medium">{formatNumber(settlement.charged)}</dd>
      </div>
      <div>
        <dt class="text-muted-foreground">Paid</dt>
        <dd class="font-medium">{formatNumber(settlement.paid)}</dd>
      </div>
      <div>
        <dt class="text-muted-foreground">Remaining</dt>
        <dd class={["font-medium", remaining > 0 && "text-destructive"]}>
          {formatNumber(remaining)}
        </dd>
      </div>
    </dl>

    {#if subMeter.payments?.length}
      <ul class="divide-y rounded-md border text-sm">
        {#each subMeter.payments as p (p.id)}
          <li class="flex items-center justify-between gap-2 px-3 py-1.5">
            <span>{formatDate(p.date)}</span>
            <span class="ms-auto font-medium">{formatNumber(p.amount)}</span>
            <Button
              variant="ghost"
              size="sm"
              class="size-7 p-0 text-destructive hover:text-destructive"
              disabled={busy}
              aria-label="Remove payment of {formatNumber(p.amount)} on {formatDate(p.date)}"
              onclick={() => remove(p.id)}
            >
              <Trash2 class="size-4" />
            </Button>
          </li>
        {/each}
      </ul>
    {/if}

    {#if remaining > 0}
      <form class="flex flex-wrap items-end gap-2" onsubmit={record}>
        <div class="grid min-w-28 flex-1 gap-1">
          <Label for="{id}-amount" class="text-xs">Amount</Label>
          <Input
            id="{id}-amount"
            type="number"
            min={0.01}
            max={remaining}
            step={0.01}
            placeholder={remaining.toFixed(2)}
            required
            bind:value={amount}
          />
        </div>
        <div class="grid min-w-36 flex-1 gap-1">
          <Label for="{id}-date" class="text-xs">Paid on</Label>
          <Input id="{id}-date" type="date" required bind:value={date} />
        </div>
        <Button type="submit" size="sm" disabled={busy || !(Number(amount) > 0)}>
          Record payment
        </Button>
      </form>
    {/if}
  </div>
{:else}
  <p class="text-sm text-muted-foreground">No charge yet: the tenant's reading is pending.</p>
{/if}
