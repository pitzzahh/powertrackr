<script lang="ts">
  import { extendedBillingInfoToTableView } from "#lib/utils/mapper/billing-info.js";
  import { HistoryDataTable } from "#routes/history/(components)/index.js";
  import { onMount } from "svelte";
  import { useBillingStore } from "#lib/stores/billing.svelte.js";
  import { formatNumber, formatEnergy } from "#lib/utils/format.js";
  import PageHeader from "#routes/(components)/shell/page-header.svelte";
  import StatStrip from "#routes/(components)/stat-strip.svelte";

  let { data } = $props();

  const billingStore = useBillingStore();

  const { totalBillingPeriods } = $derived({
    totalBillingPeriods: billingStore.extendedBillingInfos.length,
  });

  const { totalEnergyConsumed, totalPaymentsMade, averageBalance, paidBills, pendingBills } =
    $derived({
      totalEnergyConsumed: billingStore.extendedBillingInfos.reduce(
        (sum, info) => sum + info.totalkWh,
        0
      ),
      totalPaymentsMade: billingStore.extendedBillingInfos.reduce(
        (sum, info) => sum + (info.payment?.amount || 0),
        0
      ),
      averageBalance:
        totalBillingPeriods > 0
          ? billingStore.extendedBillingInfos.reduce((sum, info) => sum + info.balance, 0) /
            totalBillingPeriods
          : 0,
      paidBills: billingStore.extendedBillingInfos.filter((info) => info.status === "paid").length,
      pendingBills: billingStore.extendedBillingInfos.filter((info) => info.status === "pending")
        .length,
    });

  const failed = $derived(billingStore.status === "error");
  const stats = $derived([
    { label: "Billing periods", value: String(failed ? 0 : totalBillingPeriods) },
    { label: "Total energy", value: formatEnergy(failed ? 0 : totalEnergyConsumed) },
    { label: "Total payments", value: formatNumber(failed ? 0 : totalPaymentsMade) },
    { label: "Average balance", value: formatNumber(failed ? 0 : averageBalance) },
    { label: "Paid / pending", value: failed ? "0 / 0" : `${paidBills} / ${pendingBills}` },
  ]);

  onMount(() => {
    if (!data.user) return;
    // only show skeleton on first load; afterwards refetch silently over the cached data
    if (billingStore.status === "idle") billingStore.setStatus("loading_data");
    billingStore.fetchData();
  });
</script>

<div class="space-y-6 pb-4">
  <PageHeader title="History" description="Every bill you've recorded, with its payments" />

  <StatStrip label="History summary" loading={billingStore.status === "fetching"} {stats} />

  <HistoryDataTable
    status={billingStore.status}
    data={billingStore.extendedBillingInfos.map(extendedBillingInfoToTableView)}
  />
</div>
