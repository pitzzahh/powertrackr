<script lang="ts" module>
  import type { BackupCounts } from "#lib/types/import.js";

  const LABELS: Record<keyof BackupCounts, string> = {
    tenants: "Tenants",
    billingInfos: "Billings",
    tenantReadings: "Tenant readings",
    payments: "Payments",
    tenantPayments: "Tenant payments",
    readingSubmissions: "Reading submissions",
  };

  const toRows = (counts: BackupCounts) =>
    (Object.keys(LABELS) as (keyof BackupCounts)[]).map((k) => ({
      label: LABELS[k],
      value: counts[k],
    }));
</script>

<script lang="ts">
  import { releaseFocusDuringSubmit } from "#lib/utils/field.js";
  import { useModalFooter } from "#lib/components/dynamic-modal.svelte";
  import { Button } from "#lib/components/ui/button/index.js";
  import { Input } from "#lib/components/ui/input/index.js";
  import * as Field from "#lib/components/ui/field/index.js";
  import * as Alert from "#lib/components/ui/alert/index.js";
  import * as AlertDialog from "#lib/components/ui/alert-dialog/index.js";
  import * as FileDropZone from "#lib/components/file-drop-zone/index.js";
  import { Loader, X } from "#lib/assets/icons.js";
  import { showInspectorWarning, showLoading, showSuccess } from "#lib/components/toast/index.js";
  import { getBackupCounts, importBackupFile } from "#lib/api/import.remote.js";
  import { IMPORT_CONFIRM_PHRASE, parseBackup } from "#lib/validators/import.js";
  import { countBackup } from "#lib/utils/backup.js";
  import { useBillingStore } from "#lib/stores/billing.svelte.js";
  import { useConsumptionStore } from "#lib/stores/consumption.svelte.js";
  import { isHttpError } from "@sveltejs/kit";
  import { toast } from "svelte-sonner";
  import DataPreview from "./data-preview.svelte";
  import ErrorList from "./error-list.svelte";

  const billingStore = useBillingStore();
  const consumptionStore = useConsumptionStore();

  let formEl = $state<HTMLFormElement | null>(null);
  let incoming = $state<BackupCounts | null>(null);
  let json = $state("");
  let errors: string[] = $state([]);
  let busy = $state(false);
  let confirmOpen = $state(false);

  const fields = importBackupFile.fields;
  const file = $derived(fields.file.value());
  const confirmed = $derived(fields.confirm.value() === IMPORT_CONFIRM_PHRASE);
  // What the import will delete; refetched for each picked file.
  const current = $derived(incoming ? getBackupCounts() : null);

  async function handleUpload(files: File[]) {
    incoming = null;
    errors = [];
    const picked = files[0];
    if (!picked) return;
    if (!picked.name.endsWith(".json") && picked.type !== "application/json") {
      errors = ["Choose a backup file exported from PowerTrackr (.json)."];
      return;
    }
    // FileDropZone clears the native input (so the same file can be re-picked),
    // so the remote form field has to hold the File itself
    fields.file.set(picked);
    let parsed: unknown;
    try {
      json = await picked.text();
      parsed = JSON.parse(json);
    } catch {
      errors = ["The file is not valid JSON. Choose a backup exported from PowerTrackr."];
      return;
    }
    // Same schema the server applies, so problems show before anything is sent
    const result = parseBackup(parsed);
    if (result.success) incoming = countBackup(result.backup.data);
    else errors = result.errors;
  }

  function clear() {
    incoming = null;
    errors = [];
    json = "";
    formEl?.reset();
    // @ts-expect-error the file field accepts no value to clear it
    fields.file.set(null);
    fields.confirm.set("");
  }

  useModalFooter(actions);
</script>

<div>
  <h2 class="text-lg font-semibold tracking-tight">Import Backup</h2>
  <p class="mt-1 text-sm text-muted-foreground">
    Restore a backup file made with Export. Importing <strong>replaces everything</strong>: all
    current tenants (and their logins), billings, readings and payments are deleted first.
  </p>
</div>
<div class="w-full">
  <form
    id="settings-import-form"
    {...importBackupFile.enhance(
      releaseFocusDuringSubmit(async ({ submit }) => {
        if (!file || !incoming || !confirmed) {
          showInspectorWarning();
          return;
        }
        if (busy) return;
        busy = true;
        errors = [];
        const toastId = showLoading("Replacing data", "Please wait...");
        try {
          await submit();
          const issues = fields.allIssues() ?? [];
          if (issues.length > 0) {
            errors = issues.map((i) => i.message);
          } else {
            showSuccess("Import complete", "Your data was replaced with the backup.");
            clear();
            billingStore.refresh();
            consumptionStore.refresh();
          }
        } catch (e) {
          errors = [(isHttpError(e) && e.body.message) || "Import failed. Nothing was changed."];
        } finally {
          toast.dismiss(toastId);
          busy = false;
        }
      })
    )}
    enctype="multipart/form-data"
    bind:this={formEl}
    class="flex w-full flex-col gap-2"
  >
    <input hidden {...fields.file.as("file")} />
    <div>
      <FileDropZone.Root
        maxFileSize={10 * FileDropZone.MEGABYTE}
        maxFiles={1}
        accept=".json,application/json"
        onUpload={handleUpload}
      >
        <FileDropZone.Trigger />
      </FileDropZone.Root>
    </div>

    <div class="flex place-items-center justify-between gap-2">
      {#if file}
        <div class="flex flex-col">
          <span>{file.name}</span>
          <span class="text-xs text-muted-foreground">{FileDropZone.displaySize(file.size)}</span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          class="hover:text-destructive"
          aria-label="Remove file"
          onclick={clear}
        >
          <X />
        </Button>
      {/if}
    </div>

    <ErrorList title="This file cannot be imported" {errors} />

    {#if incoming}
      <Alert.Root variant="destructive">
        <Alert.Title>This deletes all of your current data</Alert.Title>
        <Alert.Description>
          {#await current}
            Counting your current data…
          {:then counts}
            {#if counts}
              It will permanently delete {counts.tenants} tenant(s), {counts.billingInfos} billing(s),
              {counts.tenantReadings} reading(s) and {counts.tenantPayments + counts.payments} payment
              record(s), then load the backup below. Tenants are signed out and log in with the passwords
              they had when the backup was made. This cannot be undone: export a backup of your current
              data first if you might need it.
            {/if}
          {:catch}
            Could not count your current data. All of it will still be deleted and replaced.
          {/await}
        </Alert.Description>
      </Alert.Root>

      <Field.Field>
        <Field.Label for="import-confirm" class="px-1">
          Type <code>{IMPORT_CONFIRM_PHRASE}</code> to confirm
        </Field.Label>
        <Input
          id="import-confirm"
          autocomplete="off"
          aria-describedby="import-confirm-error"
          {...fields.confirm.as("text")}
        />
        <Field.Error id="import-confirm-error" errors={fields.confirm.issues()} />
      </Field.Field>

      <h3 class="mt-2 text-sm font-medium">The backup contains</h3>
      <DataPreview counts={toRows(incoming)} {json} />
    {/if}
  </form>
</div>

<AlertDialog.Root bind:open={confirmOpen}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Replace all data with this backup?</AlertDialog.Title>
      <AlertDialog.Description>
        Every current tenant, billing, reading and payment is deleted and replaced with the contents
        of {file?.name ?? "the backup"}. This cannot be undone.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer class="flex flex-row justify-end gap-2">
      <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
      <AlertDialog.Action
        destructive
        onclick={() => {
          // bits-ui's Action does not close the dialog, which would hide the result
          confirmOpen = false;
          formEl?.requestSubmit();
        }}
      >
        Delete and replace
      </AlertDialog.Action>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

{#snippet actions()}
  <div class="flex justify-end gap-2">
    <Button variant="outline" disabled={busy || !file} onclick={clear}>Clear</Button>
    <Button
      variant="destructive"
      disabled={busy || !incoming || !confirmed}
      onclick={() => (confirmOpen = true)}
      class="min-w-32"
    >
      {#if busy}
        <Loader class="h-4 w-4 animate-spin" />
        Importing…
      {:else}
        Replace all data
      {/if}
    </Button>
  </div>
{/snippet}
