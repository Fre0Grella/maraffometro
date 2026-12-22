import { onBeforeUnmount, onMounted } from "vue";

/** Keeps the screen on while the component is there, where the browser can. */
export function useWakeLock() {
  let wakeLock: { release(): Promise<void> } | null = null;
  async function holdScreen() {
    try {
      wakeLock = await (navigator as unknown as { wakeLock?: { request(t: "screen"): Promise<{ release(): Promise<void> }> } })
        .wakeLock?.request("screen") ?? null;
    } catch {
      wakeLock = null;
    }
  }
  function onVisible() {
    if (document.visibilityState === "visible") holdScreen();
  }
  onMounted(() => {
    holdScreen();
    document.addEventListener("visibilitychange", onVisible);
  });
  onBeforeUnmount(() => {
    wakeLock?.release().catch(() => {});
    document.removeEventListener("visibilitychange", onVisible);
  });
}
