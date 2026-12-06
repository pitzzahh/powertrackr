<script lang="ts" module>
  export type StatRowProps = {
    label: string;
    value: string | number;
    emphasis?: boolean;
  };
</script>

<script lang="ts">
  let { label, value, emphasis = false }: StatRowProps = $props();
</script>

<!-- One row of a <dl>: callers wrap rows in <dl class="divide-y"> for the hairlines. -->
<div class="flex items-baseline justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
  <dt class="text-muted-foreground">{label}</dt>
  <dd
    class={[
      "min-w-0 truncate text-right tabular-nums",
      emphasis ? "text-base font-semibold" : "font-medium",
    ]}
  >
    {value}
  </dd>
</div>
