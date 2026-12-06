<script lang="ts" module>
  import type { Snippet } from "svelte";

  export type PageHeaderProps = {
    title: string;
    description: string;
    actions?: Snippet;
  };
</script>

<script lang="ts">
  let { title, description, actions }: PageHeaderProps = $props();
</script>

<header
  class="flex flex-col gap-4 border-b pb-6 sm:flex-row sm:items-end sm:justify-between sm:gap-6"
>
  <div class="min-w-0 space-y-1.5">
    <h1 class="text-3xl font-bold tracking-tight text-balance sm:text-4xl">{title}</h1>
    <p class="text-pretty text-muted-foreground">{description}</p>
  </div>
  {#if actions}
    <div class="flex shrink-0 gap-2">{@render actions()}</div>
  {/if}
</header>
