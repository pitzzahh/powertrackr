<script lang="ts">
  import { page } from "$app/state";
  import { Button } from "#lib/components/ui/button/index.js";
  import { getStatement } from "#lib/api/tenant.remote.js";
  import { formatDate, formatEnergy, formatNumber } from "#lib/utils/format.js";
  import { convertToNormalText } from "#lib/utils/text.js";

  const statement = $derived(getStatement({ id: page.params.id ?? "" }));
</script>

<svelte:head>
  <title>Statement • PowerTrackr</title>
</svelte:head>

<div class="mx-auto w-full max-w-2xl space-y-4 pb-4">
  <div class="flex items-center justify-between gap-3 print:hidden">
    <Button variant="outline" size="sm" onclick={() => history.back()}>Back</Button>
    <Button size="sm" disabled={!statement.current} onclick={() => window.print()}>
      Print / Save as PDF
    </Button>
  </div>

  {#if statement.error}
    <p class="py-8 text-center text-muted-foreground">Statement not found.</p>
  {:else if !statement.current}
    <p class="py-8 text-center text-muted-foreground">Loading statement…</p>
  {:else}
    {@const s = statement.current}
    <article class="statement space-y-6 rounded-lg border bg-card p-6 text-sm">
      <header class="space-y-1">
        <h1 class="text-xl font-semibold">Electricity statement</h1>
        <p class="text-muted-foreground">
          {s.tenantName} · billing period of {formatDate(s.billingDate)}
        </p>
        {#if s.dueDate}
          <p class="text-muted-foreground">Due {formatDate(s.dueDate)}</p>
        {/if}
      </header>

      <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 tabular-nums">
        <dt class="text-muted-foreground">Previous reading</dt>
        <dd class="text-right">{s.previousReading ?? "—"}</dd>
        <dt class="text-muted-foreground">Current reading</dt>
        <dd class="text-right">{s.reading}</dd>
        <dt class="text-muted-foreground">Usage</dt>
        <dd class="text-right">{formatEnergy(s.usageKwh)}</dd>
        <dt class="text-muted-foreground">Rate</dt>
        <dd class="text-right">{formatNumber(s.payPerkWh)}/kWh</dd>
      </dl>
      <dl class="-mt-4 grid grid-cols-[auto_1fr] gap-x-6 border-t pt-2 tabular-nums">
        <dt class="font-medium">Amount charged</dt>
        <dd class="text-right font-semibold">{formatNumber(s.amount)}</dd>
      </dl>

      <section class="space-y-2">
        <h2 class="font-medium">Payments</h2>
        {#if s.payments.length}
          <ul class="divide-y rounded-md border tabular-nums">
            {#each s.payments as p (p.id)}
              <li class="flex justify-between px-3 py-1.5">
                <span>{formatDate(p.date)}</span>
                <span>{formatNumber(p.amount)}</span>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="text-muted-foreground">No payments recorded.</p>
        {/if}
      </section>

      <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 tabular-nums">
        <dt class="text-muted-foreground">Paid</dt>
        <dd class="text-right">{formatNumber(s.paid)}</dd>
        <dt class="font-medium">Remaining</dt>
        <dd class="text-right font-semibold">{formatNumber(s.remaining)}</dd>
        <dt class="text-muted-foreground">Status</dt>
        <dd class="text-right">{convertToNormalText(s.status)}</dd>
      </dl>
    </article>
  {/if}
</div>

<style>
  /* Print only the statement: hide the app shell (sidebar, header) around it. */
  @media print {
    :global(body *) {
      visibility: hidden;
    }
    .statement,
    .statement :global(*) {
      visibility: visible;
    }
    .statement {
      position: absolute;
      inset: 0 0 auto 0;
      border: none;
      color: #000;
      background: #fff;
    }
  }
</style>
