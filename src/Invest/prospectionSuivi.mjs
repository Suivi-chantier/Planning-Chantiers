// src/Invest/prospectionSuivi.mjs — Règles de suivi des prospects (module pur).
//
// Trois règles de la page Prospection :
//   1. Motif de perte : un prospect ne passe en « Perdu » qu'avec un motif.
//   2. Prochaine action : un prospect actif a toujours une suite (quoi + quand,
//      date du jour ou à venir) quand on change son étape ou qu'on note un échange.
//   3. Remise à plat : la file des prospects actifs dont la suite est dépassée
//      ou absente, du plus ancien retard au plus récent.
//
// Aucun accès Supabase, aucune horloge : le jour (« AAAA-MM-JJ ») arrive en
// paramètre. Façade front : prospectionSuivi.js.

/** Motifs de perte proposés. L'identifiant est écrit dans invest_prospects.raison_perte. */
export const MOTIFS_PERTE = [
  { id: "prix", label: "Trop cher / honoraires" },
  { id: "pas_le_moment", label: "Pas le bon moment" },
  { id: "financement", label: "Financement refusé ou insuffisant" },
  { id: "injoignable", label: "Injoignable" },
  { id: "concurrent", label: "Parti ailleurs (concurrent, agence, seul)" },
  { id: "pas_serieux", label: "Projet pas sérieux / hors cible" },
  { id: "autre", label: "Autre" },
];

const STATUTS_TERMINES = ["perdu", "signe", "converti"];

/** Un prospect actif est encore dans le tunnel (ni perdu, ni signé, ni converti). */
export function estActif(statut) {
  return !STATUTS_TERMINES.includes(statut || "nouveau");
}

/** Libellé d'un motif enregistré ; texte libre ancien affiché tel quel ; vide = null. */
export function libelleMotifPerte(raison) {
  const r = String(raison || "").trim();
  if (!r) return null;
  const [id, ...reste] = r.split(" — ");
  const motif = MOTIFS_PERTE.find((m) => m.id === id);
  if (!motif) return r;
  const detail = reste.join(" — ").trim();
  return detail ? `${motif.label} — ${detail}` : motif.label;
}

/**
 * Contrôle d'une perte. Renvoie { ok, erreur, raison_perte } ; raison_perte est
 * la valeur à écrire en base (« id » ou « id — précision »).
 */
export function validerPerte({ motif, precision } = {}) {
  const m = MOTIFS_PERTE.find((x) => x.id === motif);
  if (!m) return { ok: false, erreur: "Choisis le motif de la perte." };
  const p = String(precision || "").trim();
  if (m.id === "autre" && !p) return { ok: false, erreur: "Pour « Autre », précise le motif en quelques mots." };
  return { ok: true, erreur: null, raison_perte: p ? `${m.id} — ${p}` : m.id };
}

function dateValide(v) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(v || "").slice(0, 10)) && Number.isFinite(Date.parse(String(v).slice(0, 10)));
}

/**
 * Contrôle d'une suite (prochaine action). Renvoie { ok, erreur }.
 * La date doit être le jour même ou plus tard : une suite déjà dépassée
 * n'est pas une suite.
 */
export function validerSuite({ prochaine_action, date_prochaine_action } = {}, jour) {
  if (!String(prochaine_action || "").trim()) return { ok: false, erreur: "Indique la prochaine action (appeler, envoyer un message…)." };
  if (!date_prochaine_action) return { ok: false, erreur: "Indique la date de la prochaine action." };
  if (!dateValide(date_prochaine_action)) return { ok: false, erreur: "Date de la prochaine action illisible." };
  if (jour && String(date_prochaine_action).slice(0, 10) < String(jour).slice(0, 10)) {
    return { ok: false, erreur: "La date de la prochaine action est déjà passée : choisis aujourd'hui ou plus tard." };
  }
  return { ok: true, erreur: null };
}

/** Une suite est à jour quand l'action est écrite et que sa date n'est pas dépassée. */
export function suiteAJour(p, jour) {
  return validerSuite(p || {}, jour).ok;
}

/** Ajoute n jours à une date « AAAA-MM-JJ » (calcul en UTC, sans horloge). */
export function ajouterJours(jour, n) {
  const d = new Date(`${String(jour).slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Ajoute n mois ; un 31 devient le dernier jour du mois visé. */
export function ajouterMois(jour, n) {
  const [a, m, j] = String(jour).slice(0, 10).split("-").map(Number);
  const cible = new Date(Date.UTC(a, m - 1 + n, 1));
  const dernier = new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth() + 1, 0)).getUTCDate();
  cible.setUTCDate(Math.min(j, dernier));
  return cible.toISOString().slice(0, 10);
}

/** Reports proposés dans la remise à plat. */
export const REPORTS = [
  { id: "3j", label: "+3 jours" },
  { id: "1s", label: "+1 semaine" },
  { id: "1m", label: "+1 mois" },
];

/** Nouvelle date d'un report, comptée à partir du jour (pas de l'ancienne date dépassée). */
export function dateReport(jour, id) {
  if (id === "3j") return ajouterJours(jour, 3);
  if (id === "1s") return ajouterJours(jour, 7);
  if (id === "1m") return ajouterMois(jour, 1);
  throw new Error(`Report inconnu : ${id}`);
}

/** Jours de retard d'une suite (0 si à jour ; null si aucune date). */
export function joursRetardSuite(p, jour) {
  const d = p?.date_prochaine_action;
  if (!d || !dateValide(d)) return null;
  const ecart = Math.round((Date.parse(String(jour).slice(0, 10)) - Date.parse(String(d).slice(0, 10))) / 86400000);
  return ecart > 0 ? ecart : 0;
}

/**
 * File de la remise à plat. Prospects actifs dont la suite est dépassée ou
 * absente. Les fiches du CRM Clients affichées en lecture (_depuisCrm) ne se
 * modifient pas ici : elles sont comptées à part, jamais mêlées à la file.
 * Ordre : sans date d'abord, puis du plus ancien retard au plus récent.
 */
export function fileRemiseAPlat(prospects, jour) {
  const file = [];
  let crmEnRetard = 0;
  for (const p of prospects || []) {
    if (!p || !estActif(p.statut) || suiteAJour(p, jour)) continue;
    if (p._depuisCrm) { crmEnRetard += 1; continue; }
    file.push(p);
  }
  const cle = (p) => (p.date_prochaine_action && dateValide(p.date_prochaine_action) ? String(p.date_prochaine_action).slice(0, 10) : "");
  file.sort((a, b) => cle(a).localeCompare(cle(b)) || String(a.id).localeCompare(String(b.id)));
  return { file, crmEnRetard };
}

/**
 * Répartition des prospects perdus par motif, pour l'onglet Analyse. Les
 * perdus sans motif (classés avant la règle) ont leur propre ligne : on ne
 * les range jamais dans « Autre ».
 */
export function repartitionMotifsPerte(prospects) {
  const perdus = (prospects || []).filter((p) => p?.statut === "perdu");
  const lignes = MOTIFS_PERTE.map((m) => ({ id: m.id, label: m.label, value: 0 }));
  let sansMotif = 0;
  let anciens = 0;
  for (const p of perdus) {
    const r = String(p.raison_perte || "").trim();
    if (!r) { sansMotif += 1; continue; }
    const ligne = lignes.find((l) => l.id === r.split(" — ")[0]);
    if (ligne) ligne.value += 1; else anciens += 1;
  }
  const res = lignes.filter((l) => l.value > 0);
  if (anciens) res.push({ id: "texte_libre", label: "Motif saisi en texte libre", value: anciens });
  if (sansMotif) res.push({ id: "sans_motif", label: "Sans motif (classés avant la règle)", value: sansMotif });
  return res.sort((a, b) => b.value - a.value);
}
