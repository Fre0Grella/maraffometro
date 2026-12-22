import { ref } from "vue";
import { readStored, writeStored } from "./storage";

const KEY = "maraffometro.online-table";

/**
 * The online table this player is sitting at, to go back to it from anywhere.
 * shortcut: known only to the phone they sat down with, ask the server if people switch phones mid-match.
 */
export const openTable = ref(readStored(KEY));

/** `seated`: at table `id`, and its match isn't over. */
export function noteTable(id: string, seated: boolean): void {
  if (!seated && openTable.value !== id) return;
  openTable.value = seated ? id : null;
  writeStored(KEY, openTable.value);
}
