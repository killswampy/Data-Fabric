// Start at the dialog itself. Tab then reaches its first control normally.
export function openDialog(dialog) {
  dialog.showModal();
  dialog.focus({preventScroll: true});
}
