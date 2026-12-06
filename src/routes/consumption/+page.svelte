<script lang="ts">
  import { onMount } from "svelte";
  import { formatNumber, formatEnergy } from "#lib/utils/format.js";
  import { useConsumptionStore } from "#lib/stores/consumption.svelte.js";
  import { Loader } from "#lib/assets/icons.js";
  import PageHeader from "#routes/(components)/shell/page-header.svelte";
  import StatStrip from "#routes/(components)/stat-strip.svelte";
  import * as Card from "#lib/components/ui/card/index.js";
  import { ChartConsumption } from "#routes/(components)/charts/index.js";

  let { data } = $props();

  const consumptionStore = useConsumptionStore();

  // On error every figure reads as zero rather than a stale summary.
  const summary = $derived(
    consumptionStore.status === "error" ? undefined : consumptionStore.summary
  );
  const stats = $derived([
    { label: "Total consumption", value: formatEnergy(summary?.totalKWh ?? 0) },
    { label: "Average daily", value: `${formatEnergy(summary?.averageDailyKWh ?? 0)}/day` },
    { label: "Sub-meters", value: String(summary?.totalSubMeters ?? 0) },
    { label: "Latest bill", value: formatEnergy(summary?.latestReading ?? 0) },
  ]);

  onMount(() => {
    if (!data.user) {
      console.warn("No user available to fetch consumption data");
      return;
    }
    // only show skeleton on first load; afterwards refetch silently over the cached data
    if (consumptionStore.status === "idle") consumptionStore.setStatus("loading_data");
    consumptionStore.fetchData();
  });
</script>

<div class="space-y-6 pb-4">
  <PageHeader
    title="Consumption"
    description="Energy use over time and the latest reading on each sub-meter"
  />

  <StatStrip label="Consumption summary" loading={consumptionStore.status === "fetching"} {stats} />

  <section>
    <ChartConsumption
      chartData={consumptionStore.extendedBillingInfos.map((info) => ({
        date: new Date(info.date),
        kWh: info.totalkWh,
      }))}
      status={consumptionStore.status}
      refetch={(cb) => consumptionStore.reload().then(cb)}
    />
  </section>

  <section>
    <Card.Root>
      <Card.Header>
        <Card.Title>Sub-Meter Readings</Card.Title>
        <Card.Description>Latest readings from your sub-meters</Card.Description>
      </Card.Header>
      <Card.Content>
        {#if consumptionStore.status === "fetching"}
          <div class="flex h-32 items-center justify-center">
            <Loader class="h-6 w-6 animate-spin" />
          </div>
        {:else if consumptionStore.status === "error"}
          <div class="flex items-center justify-center text-muted-foreground">
            Failed to load sub-meter data
          </div>
        {:else if consumptionStore.extendedBillingInfos.length > 0}
          <ul class="divide-y">
            {#each consumptionStore.extendedBillingInfos[0].subMeters as subMeter (subMeter.id)}
              <li class="flex items-baseline justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div class="min-w-0">
                  <p class="truncate font-medium">{subMeter.tenantName}</p>
                  <p class="text-xs text-muted-foreground tabular-nums">
                    Reading {formatNumber(subMeter.reading ?? 0, { style: "decimal" })}
                  </p>
                </div>
                <p class="font-medium tabular-nums">
                  {formatEnergy(subMeter.subkWh ?? 0)}
                </p>
              </li>
            {/each}
          </ul>
        {:else}
          <div class="flex items-center justify-center text-muted-foreground">
            No sub-meter data available
          </div>
        {/if}
      </Card.Content>
    </Card.Root>
  </section>
</div>
