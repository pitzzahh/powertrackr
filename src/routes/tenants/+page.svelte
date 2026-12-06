<script lang="ts">
  import { Button } from "#lib/components/ui/button/index.js";
  import { CirclePlus } from "#lib/assets/icons.js";
  import { getPendingReviews, getTenants } from "#lib/api/tenant.remote.js";
  import type { TenantWithMeters } from "#lib/types/tenant.js";
  import TenantCard from "./(components)/tenant-card.svelte";
  import AddTenantDialog from "./(components)/add-tenant-dialog.svelte";
  import EditTenantDialog from "./(components)/edit-tenant-dialog.svelte";
  import DeleteTenantDialog from "./(components)/delete-tenant-dialog.svelte";
  import PendingReviews from "./(components)/pending-reviews.svelte";
  import PageHeader from "#routes/(components)/shell/page-header.svelte";

  // The query drives the page reactively. Mutations refresh it server-side
  // (single-flight), so `current` updates without any client-side re-fetch.
  const tenantsQuery = getTenants({});
  const reviewsQuery = getPendingReviews({});

  let openAdd = $state(false);
  let openEdit = $state(false);
  let openDelete = $state(false);
  let target = $state<TenantWithMeters | null>(null);
</script>

<div class="space-y-6 pb-4">
  <PageHeader
    title="Tenants"
    description="Each tenant is a sub-meter you can bill against, with their own login."
  >
    {#snippet actions()}
      <Button
        type="button"
        class="w-full justify-center sm:w-auto"
        onclick={() => (openAdd = true)}
        aria-haspopup="dialog"
        aria-expanded={openAdd}
      >
        <CirclePlus class="size-4" />
        Add Tenant
      </Button>
    {/snippet}
  </PageHeader>

  {#if reviewsQuery.current?.length}
    <PendingReviews reviews={reviewsQuery.current} />
  {/if}

  {#if tenantsQuery.error}
    <div class="flex items-center justify-center py-8 text-muted-foreground">
      Failed to load tenants
    </div>
  {:else if tenantsQuery.current === undefined}
    <div class="flex items-center justify-center py-8 text-muted-foreground">Loading tenants…</div>
  {:else if tenantsQuery.current.length === 0}
    <div
      class="flex items-center justify-center rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground"
    >
      No tenants yet. Create one to start.
    </div>
  {:else}
    <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {#each tenantsQuery.current as tenant (tenant.id)}
        <TenantCard
          {tenant}
          onedit={() => {
            target = tenant;
            openEdit = true;
          }}
          ondelete={() => {
            target = tenant;
            openDelete = true;
          }}
        />
      {/each}
    </div>
  {/if}
</div>

<AddTenantDialog bind:open={openAdd} />
<EditTenantDialog bind:open={openEdit} tenant={target} />
<DeleteTenantDialog bind:open={openDelete} tenant={target} />
