<script lang="ts">
  import { Separator } from "#lib/components/ui/separator/index.js";
  import { convertToNormalText } from "#lib/utils/text.js";
  import DynamicModal from "#lib/components/dynamic-modal.svelte";
  import { ScrollArea } from "#lib/components/ui/scroll-area/index.js";
  import { Table, TableBody, TableCell, TableRow } from "#lib/components/ui/table/index.js";
  import type { ExtendedBillingInfoTableView } from "#lib/types/billing-info.js";
  import type { TenantReadingDTO } from "#lib/types/billing-info.js";
  import TenantPayments from "./tenant-payments.svelte";
  import { Button } from "#lib/components/ui/button/index.js";

  interface Props {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    billingInfo: ExtendedBillingInfoTableView;
  }

  let { open = $bindable(false), onOpenChange, billingInfo }: Props = $props();
</script>

{#snippet paymentCard(subMeter: TenantReadingDTO, index: number)}
  <div class="space-y-2">
    <div class="mb-2 flex items-center justify-between gap-2">
      <h3 class="text-md font-semibold">Sub Meter [{subMeter.tenantName}]</h3>
      {#if subMeter.payment}
        <Button variant="outline" size="xs" href="/tenant/statement/{subMeter.id}">
          Statement
        </Button>
      {/if}
    </div>
    <div class="max-w-full overflow-x-auto rounded-md border bg-background">
      <Table class="min-w-0 table-fixed">
        <TableBody>
          <TableRow class="*:border-border hover:bg-transparent [&>:not(:last-child)]:border-r">
            <TableCell
              class="min-w-0 bg-muted/50 py-2 font-medium wrap-break-word whitespace-normal"
            >
              Status
            </TableCell>
            <TableCell class="min-w-0 py-2 wrap-break-word whitespace-normal">
              {convertToNormalText(subMeter.status)}
            </TableCell>
          </TableRow>
          <TableRow class="*:border-border hover:bg-transparent [&>:not(:last-child)]:border-r">
            <TableCell
              class="min-w-0 bg-muted/50 py-2 font-medium wrap-break-word whitespace-normal"
            >
              Reading
            </TableCell>
            <TableCell class="min-w-0 py-2 wrap-break-word whitespace-normal">
              {subMeter.reading}
            </TableCell>
          </TableRow>
          <TableRow class="*:border-border hover:bg-transparent [&>:not(:last-child)]:border-r">
            <TableCell
              class="min-w-0 bg-muted/50 py-2 font-medium wrap-break-word whitespace-normal"
            >
              Used kWh
            </TableCell>
            <TableCell class="min-w-0 py-2 wrap-break-word whitespace-normal">
              {subMeter.subkWh} kWh
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
    <TenantPayments {subMeter} />
  </div>
{/snippet}

<DynamicModal bind:open {onOpenChange} title="Sub Payments for [{billingInfo.dateFormatted}]">
  <!-- Tall enough for the payments list and form; scrolls past 70% of the viewport. -->
  <ScrollArea maxHeight="min(70vh, 44rem)" class="pr-2.5">
    {#each billingInfo.subMeters as subMeter, index (subMeter.id)}
      <div class="space-y-2">
        {@render paymentCard(subMeter, index)}
        {#if index < billingInfo.subMeters.length - 1}
          <Separator class="my-6 w-full" />
        {/if}
      </div>
    {/each}
  </ScrollArea>
</DynamicModal>
