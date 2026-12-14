// scripts/lib/actualitesExemples.mjs — exemple issu des tests, données fictives (aucune donnée réelle).
// États de la page « Actualités immobilières » de l'espace Invest (décision de Matthieu du 14/12/2026), utilisés par
// scripts/verif-quotidien-collecte.mjs et scripts/apercu-actualites.mjs.
import { COLLECTES_LUNDI, LECTURES, MAINTENANT } from "./quotidienCollecteExemples.mjs";

export { MAINTENANT };
const P = "00000000-0000-0000-0000-00000000f001";
const ok = (d) => ({ data: d, error: null });
const passage = (statut, debut = "2026-12-14T05:15:02Z", edition = "2026-12-14") => ({ id: P, edition, statut, declencheur: "planifie", debut_le: debut, fin_le: statut === "termine" ? debut.replace(":02Z", ":09Z") : null });
const el = (source_id, rubrique, titre, edition, date_publication, periode = "jour", resume = "Résumé fictif repris tel que publié par la source, pour les tests.") => ({
  source_id, rubrique, titre, resume, edition, date_publication, periode, cree_le: `${edition}T05:15:08Z`,
  lien: `https://${{ bofip: "bofip.impots.gouv.fr", insee: "www.insee.fr", anil: "www.anil.org", service_public: "www.service-public.gouv.fr" }[source_id]}/exemple-fictif/${encodeURIComponent(titre.slice(16, 40))}`,
});
export const ELEMENTS_SEMAINE = [
  el("bofip", "fiscalite", "Exemple fictif : précisions sur les revenus fonciers", "2026-12-14", "2026-12-12", "week_end"),
  el("bofip", "fiscalite", "Exemple fictif : taxe foncière des locaux vacants", "2026-12-14", "2026-12-14"),
  el("insee", "marche", "Exemple fictif : indice des loyers du trimestre", "2026-12-14", "2026-12-13", "week_end"),
  el("anil", "lois", "Exemple fictif : encadrement des loyers prolongé", "2026-12-14", null),
  el("service_public", "lois", "Exemple fictif : nouvelle aide à la rénovation", "2026-12-11", "2026-12-11"),
  el("insee", "marche", "Exemple fictif : mises en chantier du mois", "2026-12-10", "2026-12-10"),
  el("bofip", "fiscalite", "Exemple fictif : élément hors de la fenêtre de 7 jours", "2026-12-01", "2026-12-01"),
];
const COLLECTES_TOUTES_LUES = COLLECTES_LUNDI.map((c) => ({ ...c, statut: "reussie", motif: null }));
export const LECTURES_ACTUALITES = {
  actualites: { passages: ok([passage("termine")]), collectes: ok(COLLECTES_TOUTES_LUES), elements: ok(ELEMENTS_SEMAINE) },
  actualitesSourcesNonLues: { passages: ok([passage("termine")]), collectes: ok(COLLECTES_LUNDI), elements: ok(ELEMENTS_SEMAINE) },
  aucuneNouveaute: { passages: ok([passage("termine")]), collectes: ok(COLLECTES_LUNDI), elements: ok(ELEMENTS_SEMAINE.filter((e) => e.edition !== "2026-12-14")) },
  aucuneNouveauteToutLu: { passages: ok([passage("termine")]), collectes: ok(COLLECTES_TOUTES_LUES), elements: ok([]) },
  enRetard: { passages: ok([passage("termine", "2026-12-07T05:15:02Z", "2026-12-07")]), collectes: ok(COLLECTES_TOUTES_LUES), elements: ok([]) },
  pasEnRetard: { passages: ok([passage("termine", "2026-12-08T05:15:02Z", "2026-12-08")]), collectes: ok(COLLECTES_TOUTES_LUES), elements: ok([]) },
  interrompu: LECTURES.interrompu,
  enCours: { passages: ok([passage("en_cours", "2026-12-14T06:15:02Z")]), collectes: ok([]), elements: ok([]) },
  jamais: LECTURES.jamais,
  erreur: LECTURES.erreur,
  base: LECTURES.base,
};
