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

// ── Marché immobilier et presse (décision de Matthieu du 14/12/2026) — exemple issu des tests, données fictives ──
// Indicateurs INSEE, presse nationale et presse locale lus à part par la page (lectures `indicateurs`, `presse`,
// `locale`). Les adresses d'images sont fictives (domaine exemple.fr).
const carte = (source_id, titre, date_publication, extra = {}) => ({
  source_id, rubrique: "marche", titre, resume: null, edition: "2026-12-14", date_publication, periode: "jour", cree_le: "2026-12-14T05:15:08Z",
  cle: `fictif-${encodeURIComponent(titre.slice(16, 40))}`, lien: `https://journal.exemple.fr/${source_id}/${encodeURIComponent(titre.slice(16, 40))}`,
  image_url: null, journal: null, ...extra,
});
export const PRESSE_SEMAINE = [
  carte("presse_figaro_immobilier", "Exemple fictif : les prix de l'ancien marquent une pause", "2026-12-14", { image_url: "https://images.exemple.fr/visuel-1.jpg", journal: "Le Figaro Immobilier" }),
  carte("presse_bfm_immo", "Exemple fictif : le crédit immobilier se resserre", "2026-12-13", { image_url: "http://images.exemple.fr/non-securise.jpg", journal: "BFM Immo" }),
  carte("presse_journal_agence", "Exemple fictif : les agences face aux mandats exclusifs", "2026-12-12", { journal: "Journal de l'Agence" }),
  carte("presse_le_monde_immobilier", "Exemple fictif : LES PRIX de l’ancien marquent une pause !", "2026-12-11", { journal: "Le Monde Immobilier" }), // même article, autre journal
  carte("presse_vingt_minutes", "Exemple fictif : hors de la fenêtre de la semaine", "2026-12-01", { edition: "2026-12-01" }),
];
export const LOCALE_SEMAINE = [
  carte("presse_angers", "Exemple fictif : 48 logements neufs à Montreuil-Juigné", "2026-12-14", { journal: "Ouest-France" }),
  carte("presse_pays_de_la_loire", "Exemple fictif : le marché vendéen ralentit", "2026-12-12"), // migration non appliquée : pas de journal
];
const indicateur = (source_id, cle, titre, edition = "2026-12-14") => ({ source_id, cle, titre, rubrique: "marche", resume: "Série INSEE fictive pour les tests.",
  lien: `https://www.insee.fr/fr/statistiques/serie/${cle.split(":")[0]}`, edition, date_publication: null, periode: "jour", cree_le: `${edition}T05:15:08Z` });
export const INDICATEURS = [
  indicateur("insee_irl", "001515333:2026-Q3", "Exemple fictif : indice de référence des loyers — 3e trimestre 2026"),
  indicateur("insee_irl", "001515333:2026-Q2", "Exemple fictif : ancienne valeur de l'IRL", "2026-09-14"),
  indicateur("insee_prix_anciens", "010567059:2026-Q3", "Exemple fictif : prix des logements anciens — 3e trimestre 2026"),
];
const avecMarche = (base, collectes) => ({ ...base, collectes: ok(collectes), indicateurs: ok(INDICATEURS), presse: ok(PRESSE_SEMAINE), locale: ok(LOCALE_SEMAINE) });
const COLLECTES_MARCHE_PANNE = COLLECTES_TOUTES_LUES.map((c) => (c.source_id === "insee_icc" || c.source_id === "presse_bfm_immo" ? { ...c, statut: "echec", motif: "pas de réponse en 20 s" } : c));
export const LECTURES_MARCHE = {
  complet: avecMarche(LECTURES_ACTUALITES.actualites, COLLECTES_TOUTES_LUES),
  uneSerieEtUnJournalEnPanne: avecMarche(LECTURES_ACTUALITES.actualites, COLLECTES_MARCHE_PANNE),
  presseToutEnPanne: { ...avecMarche(LECTURES_ACTUALITES.actualites, COLLECTES_TOUTES_LUES.map((c) => (/^presse_/.test(c.source_id) ? { ...c, statut: "echec", motif: "HTTP 403" } : c))), presse: ok([]), locale: ok([]) },
  presseRienCetteSemaine: { ...avecMarche(LECTURES_ACTUALITES.actualites, COLLECTES_TOUTES_LUES), presse: ok([]), locale: ok([]) },
  presseJamais: { ...avecMarche(LECTURES_ACTUALITES.actualites, COLLECTES_TOUTES_LUES.filter((c) => !/^(presse_|insee_)/.test(c.source_id))), presse: ok([]), locale: ok([]), indicateurs: ok([]) },
  lecturesImpossibles: { ...avecMarche(LECTURES_ACTUALITES.actualites, COLLECTES_TOUTES_LUES), presse: { data: null, error: { message: "Failed to fetch" } }, locale: { data: null, error: { message: "Failed to fetch" } }, indicateurs: { data: null, error: { message: "Failed to fetch" } } },
};
