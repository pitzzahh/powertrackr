<script lang="ts" module>
  import type { Stat } from "#routes/(components)/stat-strip.svelte";

  function signedCurrency(value?: number | null): string {
    const v = value ?? 0;
    const absFormatted = formatNumber(Math.abs(v));
    if (v > 0) return `+${absFormatted}`;
    if (v < 0) return `-${absFormatted}`;
    return absFormatted;
  }

  function signedPercent(value?: number | null): string {
    const v = value ?? 0;
    // `formatNumber` with style 'percent' expects a decimal fraction (e.g. 0.12 => 12%)
    const formatted = formatNumber(Math.abs(v) / 100, { style: "percent" });
    if (v > 0) return `+${formatted}`;
    if (v < 0) return `-${formatted}`;
    return formatted;
  }

  function tone(value?: number | null): Stat["tone"] {
    const v = value ?? 0;
    if (v > 0) return "success";
    if (v < 0) return "destructive";
    return undefined;
  }
</script>

<script lang="ts">
  import { onMount } from "svelte";
  import { page } from "$app/state";
  import { showSuccess } from "#lib/components/toast/index.js";
  import { formatDate, formatNumber } from "#lib/utils/format.js";
  import {
    ChartArea,
    ChartBar,
    toAreaChartData,
    toBarChartData,
  } from "#routes/(components)/charts/index.js";
  import { useBillingStore } from "#lib/stores/billing.svelte.js";
  import { useConsumptionStore } from "#lib/stores/consumption.svelte.js";
  import { goto } from "$app/navigation";
  import PageHeader from "#routes/(components)/shell/page-header.svelte";
  import StatStrip from "#routes/(components)/stat-strip.svelte";
  import type { TimeRangeOption } from "#lib/types/chart.js";
  import * as Alert from "#lib/components/ui/alert/index.js";
  import { describeDue, isOverdue, nextDueBill } from "#lib/utils/due.js";

  let { data } = $props();

  const billingStore = useBillingStore();
  const consumptionStore = useConsumptionStore();
  // Shared by both charts: picking a range in either card filters both.
  let timeRange = $state<TimeRangeOption["value"]>("1y");
  const nextDue = $derived(nextDueBill(billingStore.extendedBillingInfos));
  // On error every figure reads as zero rather than a stale summary.
  const summary = $derived(billingStore.status === "error" ? undefined : billingStore.summary);
  const stats: Stat[] = $derived([
    { label: "Current bill", value: formatNumber(summary?.current ?? 0) },
    { label: "Total cost", value: formatNumber(summary?.invested ?? 0) },
    {
      label: "Total savings",
      value: signedCurrency(summary?.totalReturns),
      tone: tone(summary?.totalReturns),
    },
    {
      label: "Net savings",
      value: signedPercent(summary?.netReturns),
      tone: tone(summary?.netReturns),
    },
    {
      label: "Period change",
      value: signedCurrency(summary?.periodPaymentChange),
      hint: signedPercent(summary?.periodPaymentChangePct),
      tone: tone(summary?.periodPaymentChange),
    },
  ]);

  onMount(() => {
    if (!data.user) return;
    // only show skeleton on first load; afterwards refetch silently over the cached data
    if (billingStore.status === "idle") billingStore.setStatus("loading_data");
    billingStore.fetchData();
    if (page.url.searchParams.get("oauth") === "github" && data.user) {
      showSuccess("Logged in successfully");
      goto(page.url.pathname, { replace: true });
    }
  });
</script>

<div class="space-y-6 pb-4">
  <PageHeader title="Dashboard" description="Overview of your energy billing and savings" />

  {#if nextDue?.dueDate}
    <Alert.Root variant={isOverdue(nextDue) ? "destructive" : "warning"}>
      <Alert.Title>
        {describeDue(nextDue)}: bill of {formatDate(nextDue.date)}
      </Alert.Title>
      <Alert.Description>
        {formatNumber(nextDue.balance)} due {formatDate(nextDue.dueDate)}.
        <a href="/history" class="underline underline-offset-4">View history</a>
      </Alert.Description>
    </Alert.Root>
  {/if}

  <StatStrip label="Billing summary" loading={billingStore.status === "fetching"} {stats} />

  <section>
    <ChartArea
      bind:timeRange
      status={billingStore.status}
      refetch={(cb) => billingStore.reload().then(cb)}
      chartData={billingStore.extendedBillingInfos.map(toAreaChartData)}
    />
  </section>

  <section>
    <ChartBar
      bind:timeRange
      status={billingStore.status}
      refetch={(cb) => billingStore.reload().then(cb)}
      chartData={billingStore.extendedBillingInfos.map(toBarChartData)}
    />
  </section>
</div>
