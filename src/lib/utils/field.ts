/**
 * Adapts a SvelteKit remote-form `.as()` spread (or any input prop bag) to the
 * UI `Input`, which takes `value: string` and has no `defaultValue`.
 * Non-null values stringify; `defaultValue` is dropped (no form here uses
 * `reset()`, the only thing it affects).
 */
export function fieldInputProps<T extends { value?: unknown; defaultValue?: unknown }>(
  props: T
): Omit<T, "value" | "defaultValue"> & { value: string } {
  const out = { ...(props as Record<string, unknown>) };
  out.value = out.value == null ? "" : String(out.value);
  delete out.defaultValue;
  return out as Omit<T, "value" | "defaultValue"> & { value: string };
}

/**
 * Wrap a remote form's `enhance` callback so submitting can never remove the
 * focused field mid-update. SvelteKit marks a field touched on `focusout`; when
 * a successful submit swaps the form out (dialog closes, "submitted" message,
 * navigation) while the cursor is still in a named field, that `focusout` fires
 * during Svelte's update and throws `state_unsafe_mutation`. So: blur the field
 * here, inside the submit event, and give focus back afterwards if the field is
 * still on the page and nothing else took focus.
 */
export function releaseFocusDuringSubmit<A extends { element: HTMLFormElement }>(
  callback: (args: A) => unknown
): (args: A) => Promise<void> {
  return async (args) => {
    const field = document.activeElement;
    const held =
      field instanceof HTMLElement && args.element.contains(field) && !!field.getAttribute("name");
    if (held) field.blur();
    try {
      await callback(args);
    } finally {
      const idle = document.activeElement === null || document.activeElement === document.body;
      if (held && field.isConnected && idle) field.focus();
    }
  };
}
