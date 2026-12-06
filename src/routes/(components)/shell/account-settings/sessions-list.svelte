<script lang="ts" module>
  export type SessionsListProps = { busy?: boolean };
</script>

<script lang="ts">
  import { Button } from "#lib/components/ui/button/index.js";
  import { Badge } from "#lib/components/ui/badge/index.js";
  import { Desktop, DeviceMobile, Loader, LogOut } from "#lib/assets/icons.js";
  import { getMySessions, revokeSession, revokeOtherSessions } from "#lib/api/session.remote.js";
  import { notifyResult } from "#lib/utils/notify.js";
  import { DateFormat, formatDate } from "#lib/utils/format.js";
  import { describeUserAgent, isMobileUserAgent } from "#lib/utils/user-agent.js";

  let { busy = $bindable(false) }: SessionsListProps = $props();

  const sessionsQuery = getMySessions({});
  const others = $derived((sessionsQuery.current ?? []).filter((s) => !s.current).length);

  async function revoke(id: string) {
    if (busy) return;
    busy = true;
    await notifyResult({
      loading: "Signing out device...",
      success: "Device signed out",
      failure: "Failed to sign out device",
      run: () => revokeSession({ id }),
    });
    busy = false;
  }

  async function revokeOthers() {
    if (busy) return;
    busy = true;
    await notifyResult({
      loading: "Signing out other devices...",
      success: "Signed out everywhere else",
      failure: "Failed to sign out other devices",
      run: () => revokeOtherSessions(),
    });
    busy = false;
  }

  const when = (date: Date | null) =>
    date ? formatDate(date, { format: DateFormat.DateTime }) : "Unknown";
</script>

<div class="space-y-4">
  <div class="flex items-center justify-between gap-2">
    <h4 class="text-sm font-medium tracking-wide text-muted-foreground uppercase">
      Active sessions
    </h4>
    {#if others > 0}
      <Button variant="outline" size="sm" disabled={busy} onclick={revokeOthers}>
        <LogOut class="size-4" />
        Sign out everywhere else
      </Button>
    {/if}
  </div>

  {#if sessionsQuery.error}
    <p class="text-sm text-muted-foreground">Failed to load sessions.</p>
  {:else if sessionsQuery.current === undefined}
    <p class="flex items-center gap-2 text-sm text-muted-foreground">
      <Loader class="size-4 animate-spin" /> Loading sessions…
    </p>
  {:else}
    <ul class="divide-y rounded-lg border">
      {#each sessionsQuery.current as s (s.id)}
        {@const Icon = isMobileUserAgent(s.userAgent) ? DeviceMobile : Desktop}
        <li class="flex items-center justify-between gap-3 p-3">
          <div class="flex min-w-0 items-center gap-3">
            <Icon class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div class="min-w-0 space-y-0.5">
              <div class="flex items-center gap-2">
                <span class="truncate font-medium">{describeUserAgent(s.userAgent)}</span>
                {#if s.current}
                  <Badge class="bg-success/12 text-success-strong">This device</Badge>
                {/if}
              </div>
              <p class="text-xs text-muted-foreground">
                Signed in {when(s.createdAt)} · Last active {when(s.lastSeenAt)}
              </p>
            </div>
          </div>
          {#if !s.current}
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              aria-label="Sign out {describeUserAgent(s.userAgent)}"
              onclick={() => revoke(s.id)}
            >
              Sign out
            </Button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>
