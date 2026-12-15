// Client final d'un bien — module pur (aucun accès Supabase, aucune horloge).
//
// La carte « Clients associés » de la fiche bien n'affiche plus que le client
// final ; toutes les propositions restent consultables dans l'historique.
//
// Règle : parmi les propositions non refusées, la plus avancée
// (offre en cours > intéressé > en analyse > proposé), la plus récente en cas
// d'égalité. Une proposition « refusé » n'est jamais client final.
// Si plusieurs propositions sont au même niveau « offre en cours », le doute
// reste visible (`aVerifier`) : on ne choisit pas en silence.

const RANG = new Map([
  ["offre en cours", 4],
  ["interesse", 3],
  ["en analyse", 2],
  ["propose", 1],
]);

function norm(v) {
  return String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
}

/** Rang d'avancement d'une proposition (0 = refusée ou statut inconnu). */
export function rangProposition(p) {
  return RANG.get(norm(p?.statut)) || 0;
}

function horodatage(p) {
  const t = Date.parse(p?.date_proposition || p?.created_at || "");
  return Number.isFinite(t) ? t : -Infinity;
}

/** Propositions triées de la plus récente à la plus ancienne (copie). */
export function historiquePropositions(propositions = []) {
  return (Array.isArray(propositions) ? propositions.filter(Boolean) : [])
    .slice()
    .sort((a, b) => horodatage(b) - horodatage(a));
}

/**
 * → { final, aVerifier, concurrents, historique }
 *  - final : la proposition retenue comme client final, ou null ;
 *  - aVerifier : true si plusieurs propositions sont « offre en cours » ;
 *  - concurrents : les autres propositions « offre en cours » dans ce cas ;
 *  - historique : toutes les propositions, plus récente d'abord.
 */
export function clientFinalDuBien(propositions = []) {
  const historique = historiquePropositions(propositions);
  let final = null;
  for (const p of historique) {
    const r = rangProposition(p);
    if (r > 0 && (!final || r > rangProposition(final))) final = p;
  }
  const concurrents = final && rangProposition(final) === RANG.get("offre en cours")
    ? historique.filter((p) => p !== final && rangProposition(p) === rangProposition(final))
    : [];
  return { final, aVerifier: concurrents.length > 0, concurrents, historique };
}
