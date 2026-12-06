<script lang="ts" module>
  import type { AsyncState } from "#lib/types/state.js";
  import type { HTMLFormAttributes } from "svelte/elements";
  import type { WithElementRef } from "#lib/index.js";

  export type VerifyEmailFormProps = WithElementRef<HTMLFormAttributes> & {
    code: string;
  };
</script>

<script lang="ts">
  import { releaseFocusDuringSubmit } from "#lib/utils/field.js";
  import {
    FieldGroup,
    Field,
    FieldLabel,
    FieldDescription,
    FieldError,
  } from "#lib/components/ui/field/index.js";
  import { Input } from "#lib/components/ui/input/index.js";
  import { Button } from "#lib/components/ui/button/index.js";
  import { cn } from "#lib/utils/style.js";
  import { Loader, MessageCircle } from "#lib/assets/icons.js";
  import { verifyEmail } from "#lib/api/auth.remote.js";
  import { toast } from "svelte-sonner";
  import { isHttpError } from "@sveltejs/kit";
  import { signout } from "#lib/api/auth.remote.js";
  import { resendVerification } from "#lib/api/email.remote.js";
  import {
    showError,
    showInspectorWarning,
    showLoading,
    showSuccess,
    showWarning,
  } from "#lib/components/toast/index.js";
  import { RESEND_COOLDOWN_SECONDS } from "$app/env/public";
  import { watch } from "runed";
  import { onMount } from "svelte";
  let {
    code,
    ref = $bindable(null),
    class: className,
    ...restProps
  }: VerifyEmailFormProps = $props();

  let status = $state<AsyncState>("idle");
  let cooldownUntil = $state<number>();
  let now = $state(Date.now());
  const countdown = $derived(
    cooldownUntil ? Math.max(0, Math.ceil((cooldownUntil - now) / 1000)) : 0
  );

  const id = $props.id();
  const resendCooldownSeconds = Number(RESEND_COOLDOWN_SECONDS ?? 60);

  onMount(() => {
    // restore a cooldown started before a reload; the cookie expires on its own via max-age
    const saved = Number(document.cookie.match(/(?:^|;\s*)resend_cooldown=(\d+)/)?.[1]);
    if (saved > Date.now()) cooldownUntil = saved;
    const timer = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(timer);
  });

  watch(
    () => code,
    () => {
      if (code && code.length > 0 && status !== "processing") {
        // the enhance handler below shows its own loading toast
        (ref as HTMLFormElement)?.requestSubmit();
      }
    }
  );
</script>

<form
  {...verifyEmail.enhance(
    releaseFocusDuringSubmit(async ({ submit }) => {
      status = "processing";
      const toastId = showLoading("Verifying your email...");
      try {
        await submit();
        const issues = verifyEmail.fields.allIssues?.() || [];
        if (issues.length > 0) {
          showWarning(issues.map((i) => i.message).join(", "));
        } else {
          showSuccess("Email verified successfully");
        }
      } catch (e) {
        const message = isHttpError(e) ? e.body.message : String(e);
        showError(message || "Failed to verify email. Please try again.");
      } finally {
        toast.dismiss(toastId);
        status = "idle";
      }
    })
  )}
  class={cn("flex flex-col gap-6", className)}
  bind:this={ref}
  {...restProps}
>
  <FieldGroup>
    <div class="flex flex-col items-center gap-1 text-center">
      <h1 class="text-2xl font-bold">Verify your email</h1>
      <p class="text-sm text-balance text-muted-foreground">
        Enter the verification code sent to your email address.
      </p>
    </div>
    <Field>
      <FieldLabel for="code-{id}">Verification Code</FieldLabel>
      <Input
        id="code-{id}"
        placeholder="Enter code"
        required
        autofocus
        autocomplete="one-time-code"
        class="text-center font-mono tracking-widest tabular-nums"
        spellcheck={false}
        oninput={(e) => verifyEmail.fields.code.set(e.currentTarget.value.toUpperCase())}
        {...verifyEmail.fields.code.as("text", code)}
      />
      <FieldError errors={verifyEmail.fields.code.issues()} />
    </Field>
    <Field>
      <Button type="submit" disabled={status === "processing"} aria-label="Verify email">
        {#if status === "processing"}
          <Loader class="size-5 animate-spin" />
        {:else}
          <MessageCircle class="size-5" />
          Verify Email
        {/if}
      </Button>
    </Field>
    <Field>
      <Button
        variant="outline"
        disabled={status === "processing" || countdown > 0}
        aria-label="Resend verification code"
        style="opacity: {countdown > 0
          ? 0.3 + ((resendCooldownSeconds - countdown) / resendCooldownSeconds) * 0.7
          : 1}"
        onclick={async () => {
          if (countdown > 0) {
            showInspectorWarning();
            return;
          }
          status = "processing";
          const toastId = showLoading("Resending verification code...");
          try {
            const res = await resendVerification();
            if (res?.success) {
              if (res.alreadyVerified) {
                showSuccess("Email already verified");
              } else if (res.sent) {
                showSuccess("Verification code sent");
              } else {
                showError("Failed to send verification code. Please try again.");
              }
            } else {
              showError("Failed to resend code. Please try again.");
            }
            if (res?.success && res.sent) {
              now = Date.now();
              cooldownUntil = now + resendCooldownSeconds * 1000;
              document.cookie = `resend_cooldown=${cooldownUntil}; path=/; max-age=${resendCooldownSeconds};`;
            }
          } catch (e) {
            const message = isHttpError(e) ? e.body.message : String(e);
            showError(message || "Failed to resend code. Please try again.");
          } finally {
            toast.dismiss(toastId);
            status = "idle";
          }
        }}
      >
        {#if status === "processing"}
          <Loader class="size-5 animate-spin" />
        {:else if countdown > 0}
          Resend in {countdown}s
        {:else}
          Resend Code
        {/if}
      </Button>
      <FieldDescription class="text-center">
        Didn't receive the code? Check your spam folder or resend {#if countdown > 0}
          in {countdown}s{/if}.
      </FieldDescription>
    </Field>
  </FieldGroup>
</form>

<div class="mt-4 flex justify-center">
  <form
    {...signout.enhance(
      releaseFocusDuringSubmit(async ({ submit }) => {
        const toastId = showLoading("Logging out...");
        try {
          await submit();
          showSuccess("Logged out successfully");
        } catch (e) {
          showError("Failed to logout. Please try again.");
        } finally {
          toast.dismiss(toastId);
        }
      })
    )}
    class="flex"
  >
    <Button
      type="submit"
      variant="link"
      disabled={status === "processing"}
      aria-label="Login with another account"
    >
      Login with another account
    </Button>
  </form>
</div>
