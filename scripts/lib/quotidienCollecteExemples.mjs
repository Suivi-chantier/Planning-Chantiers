// scripts/lib/quotidienCollecteExemples.mjs — exemple issu des tests, données fictives (aucune donnée réelle).
// États de l'onglet « Quotidien » des Réglages Invest (tâche 15 du projet portail-client-invest), utilisés par
// scripts/verif-quotidien-collecte.mjs et scripts/apercu-quotidien-collecte.mjs.
import { SOURCES_QUOTIDIEN } from "../../src/Invest/quotidien/quotidienCollecte.mjs";
export const MAINTENANT = "2026-12-14T06:20:00Z"; // lundi 14/12/2026, 7 h 20 à Paris
const P = "00000000-0000-0000-0000-00000000f001", P0 = "00000000-0000-0000-0000-00000000f000";
const ok = (d) => ({ data: d, error: null });
const passage = (statut, debut = "2026-12-14T05:15:02Z") => ({ id: P, edition: "2026-12-14", statut, declencheur: "planifie", debut_le: debut, fin_le: statut === "termine" ? "2026-12-14T05:15:09Z" : null });
const c = (source_id, statut, extra = {}) => ({ passage_id: P, source_id, statut, nb_lus: 0, nb_retenus: 0, nb_nouveaux: 0, motif: null, cree_le: "2026-12-14T05:15:08Z", ...extra });
export const COLLECTES_LUNDI = [
  c("banque_de_france", "echec", { motif: "la source a répondu HTTP 404" }),
  c("legifrance", "non_configuree", { motif: "clé d'accès absente : PISTE_CLIENT_ID, PISTE_CLIENT_SECRET — à obtenir : application PISTE (piste.gouv.fr, gratuit) abonnée à l'API Légifrance" }),
  c("judilibre", "non_configuree", { motif: "clé d'accès absente : PISTE_CLIENT_ID, PISTE_CLIENT_SECRET — à obtenir : même application PISTE, abonnée aussi à l'API Judilibre" }),
  c("bofip", "reussie", { nb_lus: 3, nb_retenus: 2, nb_nouveaux: 2 }),
  c("service_public", "echec", { motif: "pas de réponse en 20 s" }),
  c("anil", "reussie", { nb_lus: 15, nb_retenus: 5, nb_nouveaux: 0 }),
  c("insee", "echec", { motif: "la réponse n'est pas un flux RSS (page d'erreur ou format changé)" }),
  // Presse et indicateurs INSEE (14/12/2026) : lus avec succès dans ce passage fictif.
  ...SOURCES_QUOTIDIEN.filter((s) => s.famille).map((s) => c(s.id, "reussie", { nb_lus: 4, nb_retenus: 1, nb_nouveaux: 1 })),
];
export const ELEMENTS_LUNDI = [
  { source_id: "bofip", titre: "Exemple fictif : précisions sur les revenus fonciers", lien: "https://bofip.impots.gouv.fr/bofip/99001-PGP.html/ACTU-2099-00001", date_publication: "2026-12-12", periode: "week_end", edition: "2026-12-14", cree_le: "2026-12-14T05:15:08Z" },
  { source_id: "bofip", titre: "Exemple fictif : taxe foncière", lien: "https://bofip.impots.gouv.fr/bofip/99002-PGP.html/ACTU-2099-00002", date_publication: "2026-12-14", periode: "jour", edition: "2026-12-14", cree_le: "2026-12-14T05:15:08Z" },
];
export const LECTURES = {
  lundi: { passages: ok([passage("termine")]), collectes: ok(COLLECTES_LUNDI), elements: ok(ELEMENTS_LUNDI) },
  jamais: { passages: ok([]), collectes: ok([]), elements: ok([]) },
  erreur: { passages: { data: null, error: { message: "Failed to fetch" } }, collectes: ok([]), elements: ok([]) },
  base: { passages: { data: null, error: { code: "42P01", message: "relation \"public.invest_quotidien_passages\" does not exist" } }, collectes: ok([]), elements: ok([]) },
  interrompu: { passages: ok([passage("en_cours", "2026-12-14T05:15:02Z")]), collectes: ok([c("bofip", "reussie", { nb_lus: 3, nb_retenus: 2, nb_nouveaux: 2 })]), elements: ok([]) },
  ancien: { passages: ok([{ ...passage("termine", "2026-12-08T05:15:02Z"), edition: "2026-12-08" }]), collectes: ok(COLLECTES_LUNDI.map((x) => ({ ...x, cree_le: "2026-12-08T05:15:08Z" }))), elements: ok([]) },
  pasLue: { passages: ok([passage("termine")]), collectes: ok([...COLLECTES_LUNDI.filter((x) => x.source_id !== "anil"), { ...c("anil", "reussie", { nb_lus: 4, nb_retenus: 2, nb_nouveaux: 2 }), passage_id: P0, cree_le: "2026-12-11T05:15:08Z" }]), elements: ok([]) },
};
