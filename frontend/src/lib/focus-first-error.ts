/**
 * After a rejected submit, bring the first problem into view. In the listing dialogs and on
 * phones it is often off screen, so the submit button would seem to do nothing.
 */
export function focusFirstError(form: HTMLElement) {
  // Wait a frame so the messages (and any section opened to show them) are rendered
  requestAnimationFrame(() => {
    const target = form.querySelector<HTMLElement>('[aria-invalid="true"], [data-form-error]');
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center" });
  });
}
