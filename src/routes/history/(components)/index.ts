import { DataTableCheckbox, DataTableColumnHeader } from "#lib/components/data-table/index.js";
import { Badge } from "#lib/components/ui/badge/index.js";
import { renderComponent } from "#lib/components/ui/data-table/index.js";
import type { ExtendedBillingInfoTableView } from "#lib/types/billing-info.js";
import type {
  SvelteColumnDef as ColumnDef,
  SvelteTable as Table,
} from "#lib/components/ui/data-table/index.js";
import { createRawSnippet } from "svelte";
import { HistoryDataTableRowActions, SubPaymentsButton } from ".";
import { formatDate, formatNumber } from "#lib/utils/format.js";
import { convertToNormalText } from "#lib/utils/text.js";
import { describeDue, isOverdue, OVERDUE_FILTER } from "#lib/utils/due.js";

export function historyTableColumns() {
  return [
    {
      id: "select",
      header: ({ table }: { table: Table<ExtendedBillingInfoTableView> }) =>
        renderComponent(DataTableCheckbox, {
          checked: table.getIsAllPageRowsSelected(),
          indeterminate: table.getIsSomePageRowsSelected(),
          onCheckedChange: (value) => table.toggleAllPageRowsSelected(!!value),
          "aria-label": "Select all",
          class: "translate-y-[2px]",
        }),
      cell: ({ row }) =>
        renderComponent(DataTableCheckbox, {
          checked: row.getIsSelected(),
          onCheckedChange: (value) => row.toggleSelected(!!value),
          "aria-label": "Select row",
          class: "translate-y-[2px]",
        }),
      enableSorting: false,
      enableHiding: false,
    },
    {
      accessorKey: "date",
      header: ({ column }) =>
        renderComponent(DataTableColumnHeader<ExtendedBillingInfoTableView, unknown>, {
          column,
          title: "Date",
        }),
      cell: ({ row }) =>
        renderComponent(Badge, {
          children: createRawSnippet(() => {
            return {
              render: () => `<span>${row.original.dateFormatted}</span>`,
            };
          }),
        }),
      filterFn: (row, id, value) => {
        const dateStr = formatDate(row.getValue(id)) as string;
        return dateStr === value || dateStr.toLowerCase().includes(value.toLowerCase());
      },
    },
    {
      id: "dueDate",
      // Sort by time, bills without a due date last.
      accessorFn: (row) => (row.dueDate ? new Date(row.dueDate).getTime() : undefined),
      sortUndefined: "last",
      header: ({ column }) =>
        renderComponent(DataTableColumnHeader<ExtendedBillingInfoTableView, unknown>, {
          column,
          title: "Due",
        }),
      cell: ({ row }) => {
        const bill = row.original;
        if (!bill.dueDate) return "—";
        const formatted = formatDate(bill.dueDate);
        const hint = describeDue(bill);
        return renderComponent(Badge, {
          variant: isOverdue(bill) ? "destructive" : "outline",
          title: hint ?? formatted,
          children: createRawSnippet(() => ({
            render: () => `<span>${hint ? `${formatted} · ${hint}` : formatted}</span>`,
          })),
        });
      },
      filterFn: (row, _id, value) => {
        if (value === OVERDUE_FILTER) return isOverdue(row.original);
        const { dueDate } = row.original;
        return !!dueDate && formatDate(dueDate).toLowerCase().includes(String(value).toLowerCase());
      },
    },
    {
      accessorKey: "totalKwh",
      header: ({ column }) => {
        return renderComponent(DataTableColumnHeader<ExtendedBillingInfoTableView, unknown>, {
          column,
          title: "Total kWh",
        });
      },
      cell: ({ row }) => {
        const totalkWh = row.original.totalkWh;
        return totalkWh ? `${totalkWh}kWh` : "N/A";
      },
      filterFn: (row, id, value) => {
        return (
          value.includes(row.getValue(id)) ||
          row.original.totalkWh?.toString()?.toLowerCase().includes(value.toLowerCase()) ||
          row.original.totalkWh?.toString()?.toLowerCase().startsWith(value.toLowerCase())
        );
      },
    },
    {
      accessorKey: "payPerkWh",
      header: ({ column }) => {
        return renderComponent(DataTableColumnHeader<ExtendedBillingInfoTableView, unknown>, {
          column,
          title: "Pay Per kWh",
        });
      },
      cell: ({ row }) => formatNumber(row.original.payPerkWh),
      filterFn: (row, id, value) => {
        return (
          value.includes(row.getValue(id)) ||
          row.original.payPerkWh?.toString()?.toLowerCase().includes(value.toLowerCase()) ||
          row.original.payPerkWh?.toString()?.toLowerCase().startsWith(value.toLowerCase())
        );
      },
    },
    {
      accessorKey: "balance",
      header: ({ column }) => {
        return renderComponent(DataTableColumnHeader<ExtendedBillingInfoTableView, unknown>, {
          column,
          title: "Balance",
        });
      },
      cell: ({ row }) => formatNumber(row.original.balance),
      filterFn: (row, id, value) => {
        const balanceStr = String(row.getValue(id));
        return balanceStr === value || balanceStr.toLowerCase().includes(value.toLowerCase());
      },
    },
    {
      accessorKey: "payment",
      header: ({ column }) => {
        return renderComponent(DataTableColumnHeader<ExtendedBillingInfoTableView, unknown>, {
          column,
          title: "Payment",
        });
      },
      cell: ({ row }) => formatNumber(row.original.payment?.amount ?? 0),
      filterFn: (row, id, value) => {
        const payment = row.original.payment;
        if (!payment || payment.amount == null) return false;
        const paymentStr = payment.amount.toString();
        return paymentStr === value || paymentStr.toLowerCase().includes(value.toLowerCase());
      },
    },
    {
      accessorKey: "status",
      header: ({ column }) => {
        return renderComponent(DataTableColumnHeader<ExtendedBillingInfoTableView, unknown>, {
          column,
          title: "Status",
        });
      },
      cell: ({ row }) => {
        const status = row.original.status;
        return renderComponent(Badge, {
          title: status,
          variant:
            status === "paid"
              ? "default"
              : status === "pending"
                ? "outline"
                : status === "partial"
                  ? "secondary"
                  : "destructive",
          children: createRawSnippet(() => {
            return {
              render: () => `<span>${convertToNormalText(status)}</span>`,
            };
          }),
        });
      },
      filterFn: (row, id, value) => {
        if (Array.isArray(value)) {
          return (value as string[]).some(
            (v) => v.toLowerCase() === row.original.status.toLowerCase()
          );
        }
        const statusStr = row.getValue(id) as string;
        return statusStr === value || statusStr.toLowerCase().includes(value.toLowerCase());
      },
    },
    {
      accessorKey: "createdAtFormatted",
      header: ({ column }) =>
        renderComponent(DataTableColumnHeader<ExtendedBillingInfoTableView, unknown>, {
          column,
          title: "Created",
        }),
      cell: ({ row }) =>
        renderComponent(Badge, {
          variant: "outline",
          children: createRawSnippet(() => {
            return {
              render: () => `<span>${row.original.createdAtFormatted}</span>`,
            };
          }),
        }),
      filterFn: (row, id, value) => {
        const dateStr = row.getValue(id) as string;
        return dateStr === value || dateStr.toLowerCase().includes(value.toLowerCase());
      },
    },
    {
      accessorKey: "updatedAtFormatted",
      header: ({ column }) =>
        renderComponent(DataTableColumnHeader<ExtendedBillingInfoTableView, unknown>, {
          column,
          title: "Updated",
        }),
      cell: ({ row }) =>
        renderComponent(Badge, {
          variant: "outline",
          children: createRawSnippet(() => {
            return {
              render: () => `<span>${row.original.updatedAtFormatted}</span>`,
            };
          }),
        }),
      filterFn: (row, id, value) => {
        const dateStr = row.getValue(id) as string;
        return dateStr === value || dateStr.toLowerCase().includes(value.toLowerCase());
      },
    },
    {
      id: "sub-payments",
      header: ({ column }) =>
        renderComponent(DataTableColumnHeader<ExtendedBillingInfoTableView, unknown>, {
          column,
          title: "Sub Payments",
        }),
      cell: ({ row }) => {
        return renderComponent(SubPaymentsButton, {
          row: row.original,
          size: "sm",
        });
      },
      enableSorting: false,
      enableHiding: false,
    },
    {
      id: "actions",
      header: ({ column }) =>
        renderComponent(DataTableColumnHeader<ExtendedBillingInfoTableView, unknown>, {
          column,
          title: "ACTIONS",
          class: "font-semibold text-center",
        }),
      cell: ({ row }) => {
        return renderComponent(HistoryDataTableRowActions, {
          row,
        });
      },
    },
  ] as ColumnDef<ExtendedBillingInfoTableView, any>[];
}

export { default as HistoryDataTableToolbar } from "./history-data-table-toolbar.svelte";
export { default as HistoryDataTable } from "./history-data-table.svelte";
export { default as HistoryDataTableRowActions } from "./history-data-table-row-actions.svelte";
export { default as SubPaymentsDialog } from "./sub-payments-dialog.svelte";

export { default as SubPaymentsButton } from "./sub-payments-button.svelte";
export { default as BillingInfoForm } from "./billing-info-form.svelte";
