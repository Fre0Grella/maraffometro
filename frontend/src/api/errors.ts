/**
 * What the player reads for each error code the API sends (see
 * backend/src/routes/errors.ts). The UI is in Italian; the code is not.
 */
const MESSAGES: Record<string, string> = {
  network_error: "Nessuna connessione",
  unauthenticated: "Devi accedere",
  invalid_request: "Dati non validi",
  invalid_match: "La partita registrata non è valida",
  duplicate_players: "Servono quattro giocatori diversi",
  unknown_player: "Uno dei giocatori non esiste più",
  future_date: "La data della partita è nel futuro",
  not_seated: "Puoi registrare solo le partite in cui hai giocato",
  admin_only: "Solo un amministratore può eliminare una partita direttamente",
  not_a_voter: "Solo i giocatori registrati di questa partita possono proporre o votare",
  proposal_open: "C'è già una proposta di eliminazione aperta per questa partita",
  match_deleted: "Questa partita è già stata eliminata",
  no_open_proposal: "Non c'è nessuna proposta di eliminazione aperta",
  claim_code_forbidden: "Solo chi ha creato l'ospite o ci ha giocato può generare il codice",
  not_a_member: "Non fai parte di questa compagnia",
  removed_from_group: "Sei stato rimosso da questa compagnia",
  seat_forbidden: "Puoi far sedere solo chi è nelle tue compagnie, o un ospite aggiunto da te",
  player_removed: "Uno dei giocatori è stato rimosso da questa compagnia",
  not_a_group_voter: "Solo i membri registrati della compagnia possono proporre o votare",
  cannot_remove_self: "Non puoi proporre di rimuovere te stesso",
  group_not_found: "Compagnia non trovata",
  member_not_found: "Non fa parte di questa compagnia",
  no_open_removal: "Questa votazione è già chiusa",
  removal_open: "C'è già una votazione aperta per rimuoverlo",
  player_not_found: "Giocatore non trovato",
  match_not_found: "Partita non trovata",
  not_a_guest: "Non è un profilo ospite",
  claim_code_invalid: "Codice non valido o scaduto",
  match_exists: "Questa partita è già stata registrata da qualcun altro",
  claim_overlap: "Hai giocato nella stessa partita di questo ospite: non può essere te",
  live_not_recorder: "Questa partita la sta segnando qualcun altro",
  lfg_not_found: "Ricerca non trovata",
  lfg_closed: "La ricerca è già chiusa",
  lfg_not_searcher: "Solo chi ha lanciato la ricerca può farlo",
  lfg_own_search: "Non puoi rispondere alla tua ricerca",
  lfg_table_full: "Il tavolo è già al completo",
  lfg_not_available: "Puoi prendere solo chi ha detto che viene",
  lfg_online_guest: "Un ospite non può giocare online: gli serve il suo accesso",
  lfg_needs_a_seat: "Siediti al tavolo e lascia almeno un posto libero",
  online_not_found: "Tavolo non trovato",
  push_unavailable: "Le notifiche non sono disponibili",
  google_not_configured: "L'accesso con Google non è ancora configurato",
  server_error: "Errore del server, riprova",
};

export function errorMessage(code: string): string {
  return MESSAGES[code] ?? "Qualcosa è andato storto";
}

/** Shown in place of a deleted account's name. */
export const DELETED_PLAYER_NAME = "Ex giocatore";
