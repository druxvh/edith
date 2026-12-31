/**
 * Runs when another tab of this browser has written one of these entries. What is kept in the browser belongs to all
 * of its tabs, and one that went on from an older copy would write the newer one away with its next change.
 */
export function onOtherTab(keys: readonly string[], run: () => void): void {
  if (typeof window === "undefined") return;
  window.addEventListener("storage", (event) => {
    if (event.storageArea === localStorage && event.key !== null && keys.includes(event.key)) run();
  });
}
