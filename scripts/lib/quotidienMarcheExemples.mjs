// scripts/lib/quotidienMarcheExemples.mjs — correspondance adresse → échantillon figé, pour les sources de presse et
// les indicateurs INSEE du quotidien immobilier (décision de Matthieu du 14/12/2026). Les fichiers presse-*, google-*
// et insee-bdm-* sont des ÉCHANTILLONS RÉELS du 14/12/2026 (voir quotidien-echantillons/LISEZMOI.md) ; les autres
// sont des exemples issus des tests, données fictives. Utilisé par verif-quotidien-collecte et apercu-actualites-marche.
export const ECHANTILLONS_PRESSE = {
  presse_figaro_immobilier: "presse-figaro-immobilier-20261214.xml",
  presse_le_monde_immobilier: "presse-le-monde-immobilier-20261214.xml",
  presse_bfm_immo: "presse-bfm-immo-20261214.xml",
  presse_journal_agence: "presse-journal-agence-20261214.xml",
  presse_vingt_minutes: "presse-20-minutes-20261214.xml",
  presse_angers: "google-immobilier-angers-20261214.xml",
  presse_angers_logement: "google-logement-angers-20261214.xml",
  presse_pays_de_la_loire: "google-immobilier-pays-de-la-loire-20261214.xml",
};
export const ECHANTILLONS_INSEE = {
  insee_irl: "insee-bdm-001515333-20261214.xml",
  insee_prix_anciens: "insee-bdm-010567059-20261214.xml",
  insee_prix_anciens_province: "insee-bdm-010567073-20261214.xml",
  insee_icc: "insee-bdm-000008630-20261214.xml",
  insee_index_batiment: "insee-bdm-001710986-20261214.xml",
  insee_ilc: "insee-bdm-001532540-20261214.xml",
};
const OFFICIELLES = { "data-api.ecb.europa.eu": "bce-mir-fr-20261214.csv", "bofip.impots.gouv.fr": "bofip.xml", "www.insee.fr": "insee.xml",
  "www.service-public.gouv.fr": "service-public.html", "www.anil.org": "anil.html" };
/** Fichier d'échantillon pour une adresse demandée par le job (« PANNE » pour l'ANIL, qui simule une source muette). */
export function ECHANTILLON_URL(url, { sources } = {}) {
  const u = new URL(url);
  if (u.hostname === "www.anil.org") return "PANNE";
  if (OFFICIELLES[u.hostname]) return OFFICIELLES[u.hostname];
  if (u.hostname === "bdm.insee.fr") {
    const idbank = u.pathname.split("/").pop();
    const f = Object.values(ECHANTILLONS_INSEE).find((x) => x.includes(`-${idbank}-`));
    if (f) return f;
  }
  for (const s of sources || []) if (s.url === url && ECHANTILLONS_PRESSE[s.id]) return ECHANTILLONS_PRESSE[s.id];
  const q = u.searchParams.get("q") || "";
  if (u.hostname === "news.google.com") return q.startsWith("logement") ? ECHANTILLONS_PRESSE.presse_angers_logement : q.includes("Pays de la Loire") ? ECHANTILLONS_PRESSE.presse_pays_de_la_loire : ECHANTILLONS_PRESSE.presse_angers;
  const parHote = { "www.lefigaro.fr": "presse_figaro_immobilier", "www.lemonde.fr": "presse_le_monde_immobilier", "www.bfmtv.com": "presse_bfm_immo",
    "www.journaldelagence.com": "presse_journal_agence", "www.20minutes.fr": "presse_vingt_minutes" };
  if (parHote[u.hostname]) return ECHANTILLONS_PRESSE[parHote[u.hostname]];
  throw new Error(`aucun échantillon pour ${url}`);
}
