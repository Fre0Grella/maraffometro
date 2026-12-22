import { ref } from "vue";

/** The system share sheet, or else the link onto the clipboard (`copied` says so for a moment). */
export function useShare() {
  const copied = ref(false);
  async function share(data: { title?: string; text: string; url: string }) {
    try {
      if (navigator.share) {
        await navigator.share(data);
        return;
      }
      await navigator.clipboard.writeText(data.url);
      copied.value = true;
      setTimeout(() => (copied.value = false), 2000);
    } catch {
      // Share sheet dismissed, or no clipboard: the link is on screen anyway.
    }
  }
  return { copied, share };
}
