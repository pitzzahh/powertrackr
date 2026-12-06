<script lang="ts" module>
  import type { AsyncState } from "#lib/types/state.js";

  export type SidebarContentProps = {
    open: boolean;
    user: App.Locals["user"];
    /** Whether this is rendered in mobile sheet (no collapse toggle) */
    isMobileSheet?: boolean;
  };

  type SidebarContentState = {
    status: AsyncState;
    logoutAttempt: boolean;
    openAccountSettings: boolean;
  };
</script>

<script lang="ts">
  import { releaseFocusDuringSubmit } from "#lib/utils/field.js";
  import { Button, buttonVariants } from "#lib/components/ui/button/index.js";
  import { cn } from "#lib/utils/style.js";
  import * as AlertDialog from "#lib/components/ui/alert-dialog/index.js";
  import SettingsDialog from "./settings-dialog.svelte";
  import { useSidebarStore } from "#lib/stores/sidebar.svelte.js";
  import { Separator } from "#lib/components/ui/separator/index.js";
  import { signout } from "#lib/api/auth.remote.js";
  import {
    Loader,
    PanelLeftClose,
    LogOut,
    BadgeCheck,
    Bell,
    ChevronsUpDown,
  } from "#lib/assets/icons.js";
  import { navigating, page } from "$app/state";
  import { onDestroy } from "svelte";
  import * as Avatar from "#lib/components/ui/avatar/index.js";
  import * as DropdownMenu from "#lib/components/ui/dropdown-menu/index.js";
  import { IsMobile } from "#lib/hooks/is-mobile.svelte.js";
  import { toShortName } from "#lib/utils/text.js";
  import { showLoading, showSuccess, toast } from "#lib/components/toast/index.js";
  import { goto } from "$app/navigation";
  import { AccountSettings } from ".";
  import { usePendingFetch } from "#lib/hooks/use-pending-fetch.svelte.js";

  let { open = $bindable(false), user, isMobileSheet = false }: SidebarContentProps = $props();

  const sidebar = useSidebarStore();

  let { status, logoutAttempt, openAccountSettings }: SidebarContentState = $state({
    status: "idle",
    logoutAttempt: false,
    openAccountSettings: false,
  });

  const pendingFetch = usePendingFetch();

  const collapsed = $derived(sidebar.collapsed && !isMobileSheet);
  // The target lights up as soon as navigation starts, and only one item is ever lit.
  const currentPath = $derived(navigating.to?.url.pathname ?? page.url.pathname);

  onDestroy(() => {
    sidebar.navItems = sidebar.navItems.map((navItem) => ({
      ...navItem,
      active: false,
    }));
  });
</script>

<nav
  class={[
    "flex flex-col gap-1",
    {
      "justify-center": collapsed,
      "items-center": collapsed,
    },
  ]}
>
  {#each sidebar.navItems.filter( (item) => (user?.ownerId ? item.route === "/tenant" : item.route !== "/tenant") ) as item (item.label)}
    {@const Icon = item.icon}
    {@const isActive = currentPath === item.route}
    <Button
      onclick={() => {
        open = false;
        pendingFetch.delete();
        sidebar.navItems = sidebar.navItems.map((navItem) => ({
          ...navItem,
          active: navItem.label === item.label,
        }));
        goto(item.route);
      }}
      data-active={isActive}
      variant="link"
      size={collapsed ? "icon" : "default"}
      class={cn([
        {
          "relative flex w-full cursor-pointer items-center justify-center gap-3 rounded-md no-underline! transition-colors before:absolute before:top-1/2 before:left-0 before:h-5 before:w-1 before:-translate-y-1/2 before:rounded-full before:bg-primary before:transition-opacity data-[active=false]:text-muted-foreground data-[active=false]:before:opacity-0 data-[active=false]:hover:bg-accent data-[active=false]:hover:text-foreground data-[active=true]:bg-accent data-[active=true]:font-semibold data-[active=true]:text-foreground data-[active=true]:before:opacity-100": true,
          "justify-start": !collapsed,
        },
      ])}
      title={collapsed && !isMobileSheet ? item.label : undefined}
    >
      <Icon class="size-5" />
      {#if !collapsed}
        <span class="text-sm font-medium">{item.label}</span>
      {/if}
    </Button>
  {/each}
</nav>

<div class="mt-auto flex flex-col gap-1">
  <Separator class="my-2" orientation="horizontal" />

  <SettingsDialog {collapsed} />

  <DropdownMenu.Root>
    <DropdownMenu.Trigger
      class={[
        buttonVariants({ variant: "ghost" }),
        "flex w-full items-center rounded-lg p-0 transition-all duration-150 ease-in-out",
        {
          "justify-center": collapsed,
          "p-1": collapsed,
          "gap-2 px-2!": !collapsed,
          "hover:text-sidebar-accent-foreground": !collapsed,
          "data-[state=open]:text-sidebar-accent-foreground": !collapsed,
        },
      ]}
      aria-label="User menu"
    >
      <Avatar.Root class="size-8 shrink-0 rounded-lg">
        <Avatar.Image src={user?.image} alt={user?.name} />
        <Avatar.Fallback class="rounded-lg">
          {toShortName(user?.name || "Power Trackr")}
        </Avatar.Fallback>
      </Avatar.Root>
      {#if !collapsed}
        <div class="grid flex-1 text-start text-sm leading-tight">
          <span class="truncate font-medium">{user?.name}</span>
          <span class="truncate text-xs">{user?.email}</span>
        </div>
        <ChevronsUpDown class="ms-auto size-4 shrink-0" />
      {/if}
    </DropdownMenu.Trigger>
    <DropdownMenu.Content
      class="w-(--bits-dropdown-menu-anchor-width) min-w-56 rounded-lg"
      side={new IsMobile().current ? "bottom" : "right"}
      align="end"
      sideOffset={4}
    >
      <DropdownMenu.Label class="p-0 font-normal">
        <div class="flex items-center gap-2 px-1 py-1.5 text-start text-sm">
          <Avatar.Root class="size-8 rounded-lg">
            <Avatar.Image src={user?.image} alt={user?.name} />
            <Avatar.Fallback class="rounded-lg">
              {toShortName(user?.name || "Power Trackr")}
            </Avatar.Fallback>
          </Avatar.Root>
          <div class="grid flex-1 text-start text-sm leading-tight">
            <span class="truncate font-medium">{user?.name ?? "PowerTrackr"}</span>
            <span class="truncate text-xs">{user?.email}</span>
          </div>
        </div>
      </DropdownMenu.Label>
      <DropdownMenu.Separator />
      <DropdownMenu.Item onclick={() => (openAccountSettings = true)}>
        <BadgeCheck />
        Account
      </DropdownMenu.Item>
      <DropdownMenu.Item>
        <Bell />
        Notifications
      </DropdownMenu.Item>
      <DropdownMenu.Separator />
      <DropdownMenu.Item onclick={() => (logoutAttempt = true)} destructive>
        <LogOut class="h-6 w-6" />
        <span class="text-sm font-medium">Log out</span>
      </DropdownMenu.Item>
    </DropdownMenu.Content>
  </DropdownMenu.Root>
</div>

<div class="flex justify-center">
  <Button
    variant="ghost"
    onclick={() => sidebar.toggleCollapse()}
    size={collapsed ? "icon" : "default"}
    aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
    title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
    class={cn([
      "mt-2 text-muted-foreground",
      {
        "w-full justify-start": !collapsed,
      },
    ])}
  >
    <PanelLeftClose
      class={[
        "size-4 transition-transform duration-150 ease-in-out",
        {
          "rotate-180": collapsed,
          "rotate-0": !collapsed,
        },
      ]}
    />
    {#if !collapsed}
      Collapse
    {/if}
  </Button>
</div>

<AlertDialog.Root bind:open={logoutAttempt}>
  <AlertDialog.Content>
    <AlertDialog.Header>
      <AlertDialog.Title>Are you absolutely sure?</AlertDialog.Title>
      <AlertDialog.Description>
        Any unsaved changes will be lost. You can log back in at any time.
      </AlertDialog.Description>
    </AlertDialog.Header>
    <AlertDialog.Footer class="flex flex-row justify-end gap-2">
      <AlertDialog.Cancel>Cancel</AlertDialog.Cancel>
      <form
        {...signout.enhance(
          releaseFocusDuringSubmit(({ submit }) => {
            const toastId = showLoading("Logging out");
            status = "processing";
            submit().finally(() => {
              status = "idle";
              toast.dismiss(toastId);
              showSuccess("Logged out successfully");
            });
          })
        )}
        class="flex"
      >
        <AlertDialog.Action type="submit" aria-busy={status === "processing"}>
          {#if status === "processing"}
            <Loader class="size-5 animate-spin" />
          {:else}
            Logout
          {/if}
        </AlertDialog.Action>
      </form>
    </AlertDialog.Footer>
  </AlertDialog.Content>
</AlertDialog.Root>

<AccountSettings {user} bind:openAccountSettings />
