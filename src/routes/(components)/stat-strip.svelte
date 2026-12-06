<script lang="ts" module>
  export type Stat = {
    label: string;
    value: string;
    /** Small text after the value, e.g. a percentage */
    hint?: string;
    tone?: "success" | "destructive";
  };

  export type StatStripProps = {
    /** The first stat is the lead: wider, larger, marked in volt yellow */
    stats: Stat[];
    loading?: boolean;
    label: string;
  };
</script>

<script lang="ts">
  import { Skeleton } from "#lib/components/ui/skeleton/index.js";

  let { stats, loading = false, label }: StatStripProps = $props();
</script>

<!-- gap-px over bg-border draws hairlines between cells at every breakpoint.
     On phones the lead spans both columns, and so does an odd last cell. -->
<section
  aria-label={label}
  aria-busy={loading}
  class="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border md:flex max-md:[&>:last-child:nth-child(even)]:col-span-2"
>
  {#each stats as stat, i (stat.label)}
    <div
      class={[
        "flex min-w-0 flex-col gap-2 bg-card p-4 sm:p-5",
        i === 0 ? "col-span-2 md:flex-[1.6]" : "md:flex-1",
      ]}
    >
      <span class="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        {#if i === 0}<span class="size-2 rounded-xs bg-highlight" aria-hidden="true"></span>{/if}
        {stat.label}
      </span>
      {#if loading}
        <Skeleton class={i === 0 ? "h-10 w-40" : "h-7 w-24"} />
      {:else}
        <span class="flex flex-wrap items-baseline gap-x-2">
          <span
            class={[
              "truncate font-semibold tracking-tight tabular-nums",
              i === 0 ? "text-4xl sm:text-5xl" : "text-xl lg:text-2xl",
              stat.tone === "success" && "text-success",
              stat.tone === "destructive" && "text-destructive",
            ]}
          >
            {stat.value}
          </span>
          {#if stat.hint}
            <span class="text-xs text-muted-foreground tabular-nums">{stat.hint}</span>
          {/if}
        </span>
      {/if}
    </div>
  {/each}
</section>
