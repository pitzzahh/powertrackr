<script lang="ts">
  import { useModalFooter } from "#lib/components/dynamic-modal.svelte";
  import { Button } from "#lib/components/ui/button/index.js";
  import { Download, Loader } from "#lib/assets/icons.js";
  import { showError, showSuccess } from "#lib/components/toast/index.js";
  import { getBackup } from "#lib/api/import.remote.js";
  import { countBackup } from "#lib/utils/backup.js";
  import type { BackupCounts } from "#lib/types/import.js";
  import DataPreview from "./data-preview.svelte";
  import ErrorList from "./error-list.svelte";

  let json = $state<string | null>(null);
  let preview = $state<BackupCounts | null>(null);
  let errors: string[] = $state([]);
  let busy = $state(false);

  async function generate() {
    errors = [];
    json = null;
    preview = null;
    busy = true;
    try {
      // Not rendered anywhere, so this fetches fresh from the server
      const backup = await getBackup();
      json = JSON.stringify(backup, null, 2);
      preview = countBackup(backup.data);
    } catch (err) {
      errors = [err instanceof Error ? err.message : String(err)];
    } finally {
      busy = false;
    }
  }

  function download() {
    if (!json) return;
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `powertrackr-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showSuccess("Export downloaded");
  }

  async function copy() {
    if (!json) return;
    try {
      await navigator.clipboard.writeText(json);
      showSuccess("Copied export to clipboard");
    } catch (err) {
      showError("Failed to copy to clipboard", String(err));
    }
  }

  useModalFooter(actions);
</script>

<div>
  <h2 class="text-lg font-semibold tracking-tight">Export Data</h2>
  <p class="mt-1 text-sm text-muted-foreground">
    Download a full backup: tenants (with their hashed passwords), billings, readings, payments and
    reading submissions. Import restores it exactly. Keep the file private.
  </p>
</div>

<div class="w-full">
  <ErrorList title="Export errors" {errors} />

  {#if json && preview}
    <DataPreview
      counts={[
        { label: "Tenants", value: preview.tenants },
        { label: "Billings", value: preview.billingInfos },
        { label: "Tenant readings", value: preview.tenantReadings },
        { label: "Payments", value: preview.payments },
        { label: "Tenant payments", value: preview.tenantPayments },
        { label: "Reading submissions", value: preview.readingSubmissions },
      ]}
      {json}
    />
  {:else if !errors.length}
    <div class="mt-4 text-sm text-muted-foreground">Click Generate to build a backup.</div>
  {/if}
</div>

{#snippet actions()}
  <div class="flex flex-wrap justify-end gap-2">
    <Button onclick={copy} variant="ghost" disabled={!json} title="Copy JSON to clipboard">
      Copy
    </Button>
    <Button onclick={download} variant="outline" disabled={!json} title="Download JSON">
      <Download />
      Download
    </Button>
    <Button onclick={generate} disabled={busy} class="min-w-28">
      {#if busy}
        <Loader class="h-4 w-4 animate-spin" />
        Generating…
      {:else}
        Generate
      {/if}
    </Button>
  </div>
{/snippet}
