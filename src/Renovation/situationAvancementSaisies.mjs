// ─────────────────────────────────────────────────────────────────────────────
// situationAvancementSaisies — ce que l'on saisit à la main sur une situation
// d'avancement : valeurs forcées (avec motif), lignes saisies à la main
// (chantiers hors application), chantiers en litige, et la liste des
// chantiers finis (projet « Tableau d'avancement des situations », tâche 3c ;
// docs/projets/tableau-avancement-situations.md, étape 3).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : situationAvancementSaisies.js. Écritures :
// situationAvancementSaisiesEcriture.js.
//
// ENCHAÎNEMENT : calculerSituationAvancement (situationAvancement.mjs) donne
// le tableau calculé ; completerSituation (ici) y ajoute les lignes saisies à
// la main, applique les valeurs forcées, recalcule les sous-totaux et le
// TOTAL, et joint la liste des chantiers finis. C'est CE tableau complété qui
// est affiché, contrôlé, exporté et figé à la validation.
//
// AUCUNE FORMULE NOUVELLE. Une case forcée garde la valeur saisie ; les
// colonnes calculées qui en dépendent (F, H, I, N, P, Q) sont recalculées par
// recalculerColonnesLigne (situationAvancement.mjs), avec les formules du
// module ; les sous-totaux par sousTotal. Le % facturé (O) et le % acompte (R)
// ne sont pas recalculés quand C est forcé : ils viennent des factures
// ProGBat et restent rapportés au montant du devis (la source le dit).
//
// UNE IMPOSSIBILITÉ RESTE VISIBLE. Une case non saisie d'une ligne manuelle
// est « non saisi » (inconnue), jamais 0. Une valeur forcée sur une ligne qui
// n'est plus dans le tableau est signalée (alerte), jamais appliquée ailleurs.
// Une date de fin de chantier introuvable est dite « date de fin inconnue »,
// avec la raison, jamais inventée.
// ─────────────────────────────────────────────────────────────────────────────

import { CLES_COLONNES, ETAT_VALEUR, CODE_MOTIF, sousTotal, recalculerColonnesLigne } from "./situationAvancement.mjs";

export const COLONNES_TEXTE = Object.freeze(["A", "B"]);
/** Colonnes que l'on peut forcer : A à R, sauf G et J (sous-totaux seulement). */
export const COLONNES_FORCABLES = Object.freeze(CLES_COLONNES.filter((c) => c !== "G" && c !== "J"));
export const CODE_SAISIE_MANUELLE = "saisie_manuelle";
export const CODE_NON_SAISI = "non_saisi";
export const CODE_CHANTIER_FINI = "chantier_fini";
export const GROUPE_MANUEL_PAR_DEFAUT = "Lignes saisies à la main";
export const MOTIF_FINIS_AUCUN_ENREGISTRE = "Aucune liste de chantiers finis enregistrée avec cette situation validée.";
export const MOTIF_FINIS_NON_CONSTRUITE = "Liste des chantiers finis non construite pour ce tableau : cette feuille vide ne veut PAS dire qu'aucun chantier n'est fini.";

/** Clé de ligne d'une ligne saisie à la main. */
export const cleLigneManuelle = (id) => `manuelle:${id}`;
export const estCleManuelle = (cle) => String(cle || "").startsWith("manuelle:");

// Colonne de la table situations_avancement_lignes_manuelles pour chaque colonne A..R.
export const CHAMPS_LIGNE_MANUELLE = Object.freeze({
  A: "col_a_devis", B: "col_b_nom_chantier", C: "col_c_montant_ht", D: "col_d_avancement_precedent",
  E: "col_e_avancement", F: "col_f_total_ht_avancement", G: "col_g_pct_avancement_reel", H: "col_h_pct_avancement_mensuel",
  I: "col_i_total_ht_avancement_mensuel", J: "col_j_pct_avancement_reel_mensuel", K: "col_k_heures_reelles",
  L: "col_l_heures_prevues", M: "col_m_heures_prevues_avant_modif", N: "col_n_ratio_heures", O: "col_o_pct_facture",
  P: "col_p_pct_a_provisionner", Q: "col_q_ca_ht_a_provisionner", R: "col_r_pct_acompte",
});
/** Colonnes saisissables d'une ligne manuelle (G et J : sous-totaux seulement). */
export const COLONNES_LIGNE_MANUELLE = COLONNES_FORCABLES;
const CALCULEES = ["F", "H", "I", "N", "P", "Q"];

// ── Formats ─────────────────────────────────────────────────────────────────
export const NATURE_COLONNE = Object.freeze({
  A: "texte", B: "texte", C: "eur", D: "pct", E: "pct", F: "eur", G: "pct", H: "pct", I: "eur", J: "pct",
  K: "h", L: "h", M: "h", N: "ratio", O: "pct", P: "pct", Q: "eur", R: "pct",
});
const str = (v) => (v == null ? "" : String(v).trim());
const jour = (d) => (d ? String(d).slice(0, 10) : null);
const dateFr = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}/${y}`; };
const nombre = (v) => { if (v == null || v === "") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };

/** Valeur d'une case en clair (« 74 % », « 1 234,50 € », « 12,5 h »). */
export function valeurEnTexte(col, v) {
  if (v == null || v === "") return "vide";
  if (NATURE_COLONNE[col] === "texte") return String(v);
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  switch (NATURE_COLONNE[col]) {
    case "eur": return `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
    case "pct": return `${(n * 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %`;
    case "h": return `${n.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} h`;
    default: return n.toLocaleString("fr-FR", { maximumFractionDigits: 4 });
  }
}

/** Texte d'une case calculée (valeur, ou son motif si elle est inconnue). */
export function caseEnTexte(col, c) {
  if (!c) return "case absente";
  if (c.etat === ETAT_VALEUR.CONNUE || c.etat === ETAT_VALEUR.PARTIELLE) return valeurEnTexte(col, c.valeur);
  return c.motif || "inconnu";
}

/**
 * Saisie de l'écran → valeur enregistrée. Pourcentages saisis en % (« 74 »,
 * « 74,5 % ») et enregistrés en fraction (0,74) ; montants en euros ; heures.
 * → { ok, vide, valeur, valeur_texte, erreur }
 */
export function lireSaisie(col, texte) {
  const t = str(texte);
  if (!CLES_COLONNES.includes(col)) return { ok: false, erreur: `colonne ${col} inconnue` };
  if (t === "") return { ok: true, vide: true, valeur: null, valeur_texte: null };
  if (NATURE_COLONNE[col] === "texte") return { ok: true, vide: false, valeur: null, valeur_texte: t };
  const brut = t.replace(/[\s  ]/g, "").replace(/[€%h]$/i, "").replace(/[€%]/g, "").replace(",", ".");
  if (!/^[-+−]?\d+(\.\d+)?$/.test(brut)) return { ok: false, erreur: `« ${t} » n'est pas un nombre` };
  const n = Number(brut.replace("−", "-"));
  return { ok: true, vide: false, valeur: NATURE_COLONNE[col] === "pct" ? Math.round(n * 1e8) / 1e10 : n, valeur_texte: null };
}

/** Valeur enregistrée → texte du champ de saisie (inverse de lireSaisie). */
export function valeurPourSaisie(col, valeur) {
  if (valeur == null || valeur === "") return "";
  if (NATURE_COLONNE[col] === "texte") return String(valeur);
  const n = Number(valeur);
  if (!Number.isFinite(n)) return "";
  const v = NATURE_COLONNE[col] === "pct" ? Math.round(n * 1e10) / 1e8 : n;
  return String(v).replace(".", ",");
}

// ── Valeurs forcées ─────────────────────────────────────────────────────────
/**
 * Ligne de situations_avancement_forcages pour forcer une case, ou l'erreur.
 * → { ok, ligne, erreur }
 */
export function preparerForcage({ situationId, cleLigne, colonne, saisie, motif, auteur } = {}) {
  if (!situationId) return { ok: false, erreur: "aucune situation en préparation" };
  if (!str(cleLigne)) return { ok: false, erreur: "ligne inconnue" };
  if (!COLONNES_FORCABLES.includes(colonne)) return { ok: false, erreur: `la colonne ${colonne} ne se force pas (${colonne === "G" || colonne === "J" ? "sous-totaux seulement" : "colonne inconnue"})` };
  if (!str(motif)) return { ok: false, erreur: "le motif est obligatoire" };
  if (!str(auteur)) return { ok: false, erreur: "utilisateur connecté inconnu" };
  const s = lireSaisie(colonne, saisie);
  if (!s.ok) return { ok: false, erreur: s.erreur };
  if (s.vide) return { ok: false, erreur: "saisissez une valeur (pour revenir au calcul, retirez le forçage)" };
  return { ok: true, ligne: { situation_id: situationId, cle_ligne: str(cleLigne), colonne, valeur: s.valeur, valeur_texte: s.valeur_texte, motif: str(motif), auteur: str(auteur) } };
}

const valeurForcee = (f) => (COLONNES_TEXTE.includes(f.colonne) ? (str(f.valeur_texte) || null) : nombre(f.valeur));

/** Applique à une ligne ses valeurs forcées ; recalcule ce qui en dépend. */
export function appliquerForcagesLigne(ligne, forcages = []) {
  const valides = (forcages || []).filter((f) => COLONNES_FORCABLES.includes(f.colonne) && valeurForcee(f) != null && str(f.motif));
  if (!valides.length) return ligne;
  const cellules = { ...ligne.cellules };
  const forcees = [];
  valides.forEach((f) => {
    const col = f.colonne;
    const calculee = ligne.cellules[col];
    const v = valeurForcee(f);
    const par = [str(f.auteur) ? `par ${str(f.auteur)}` : "", jour(f.cree_le) ? `le ${dateFr(f.cree_le)}` : ""].filter(Boolean).join(" ");
    cellules[col] = {
      valeur: v, etat: ETAT_VALEUR.CONNUE, code: null, motif: null,
      source: `Valeur forcée à la main${par ? ` (${par})` : ""} : « ${str(f.motif)} ». Valeur calculée par l'application : ${caseEnTexte(col, calculee)}.`
        + (col === "C" ? " Le % facturé (O) et le % acompte (R) restent rapportés au montant du devis ProGBat." : ""),
    };
    forcees.push({ colonne: col, motif: str(f.motif), valeurCalculee: calculee ? { ...calculee } : null });
  });
  const cols = forcees.map((f) => f.colonne);
  return { ...ligne, cellules: recalculerColonnesLigne(cellules, cols, cols), forcees: [...(ligne.forcees || []), ...forcees] };
}

// ── Lignes saisies à la main ────────────────────────────────────────────────
/** Contrôle d'une ligne manuelle avant enregistrement. → { ok, erreurs: [texte] } */
export function verifierLigneManuelle(l = {}) {
  const erreurs = [];
  if (!str(l.col_b_nom_chantier)) erreurs.push("le nom du chantier (colonne B) est obligatoire");
  COLONNES_LIGNE_MANUELLE.filter((c) => !COLONNES_TEXTE.includes(c)).forEach((c) => {
    const v = l[CHAMPS_LIGNE_MANUELLE[c]];
    if (v != null && v !== "" && nombre(v) == null) erreurs.push(`colonne ${c} : « ${v} » n'est pas un nombre`);
  });
  if (l.col_g_pct_avancement_reel != null || l.col_j_pct_avancement_reel_mensuel != null) erreurs.push("G et J sont des colonnes de sous-totaux : rien à saisir");
  return { ok: erreurs.length === 0, erreurs };
}

/**
 * Formulaire de l'écran (textes) → champs de la table (nombres, fractions).
 * → { ok, champs, erreurs }
 */
export function champsLigneManuelle(form = {}) {
  const erreurs = []; const champs = {};
  COLONNES_LIGNE_MANUELLE.forEach((c) => {
    const s = lireSaisie(c, form[c]);
    if (!s.ok) { erreurs.push(`colonne ${c} : ${s.erreur}`); return; }
    champs[CHAMPS_LIGNE_MANUELLE[c]] = COLONNES_TEXTE.includes(c) ? s.valeur_texte : s.valeur;
  });
  champs.litige = form.litige === true;
  champs.operation_id = str(form.operation_id) || null;
  champs.groupe_libelle = champs.operation_id ? null : (str(form.groupe_libelle) || null);
  champs.commentaire = str(form.commentaire) || null;
  const v = verifierLigneManuelle(champs);
  return { ok: erreurs.length === 0 && v.ok, champs, erreurs: [...erreurs, ...v.erreurs] };
}

/** Champs de la table → formulaire de l'écran. */
export function formulaireLigneManuelle(l = {}) {
  const f = {};
  COLONNES_LIGNE_MANUELLE.forEach((c) => { f[c] = valeurPourSaisie(c, l[CHAMPS_LIGNE_MANUELLE[c]]); });
  f.litige = l.litige === true;
  f.operation_id = str(l.operation_id);
  f.groupe_libelle = str(l.groupe_libelle);
  f.commentaire = str(l.commentaire);
  return f;
}

/** Une ligne de situations_avancement_lignes_manuelles → ligne du tableau. */
export function ligneDepuisSaisieManuelle(l) {
  const nom = str(l.col_b_nom_chantier) || "(sans nom)";
  const auteur = str(l.auteur);
  const c = {};
  CLES_COLONNES.forEach((col) => {
    if (col === "G" || col === "J") {
      c[col] = { valeur: null, etat: ETAT_VALEUR.NON_APPLICABLE, code: CODE_MOTIF.SOUS_TOTAUX_SEULEMENT, motif: "sous-totaux seulement", source: "sous-totaux seulement" };
      return;
    }
    const brut = l[CHAMPS_LIGNE_MANUELLE[col]];
    const v = COLONNES_TEXTE.includes(col) ? (str(brut) || null) : nombre(brut);
    if (v != null) {
      c[col] = { valeur: v, etat: ETAT_VALEUR.CONNUE, code: CODE_SAISIE_MANUELLE, motif: null,
        source: col === "B" ? `Saisie manuelle${auteur ? ` (${auteur})` : ""} : chantier hors application.${str(l.commentaire) ? ` ${str(l.commentaire)}` : ""}`
          : `Saisie manuelle${auteur ? ` (${auteur})` : ""} : ${valeurEnTexte(col, v)}.` };
    } else {
      c[col] = { valeur: null, etat: ETAT_VALEUR.INCONNUE, code: CODE_NON_SAISI, motif: col === "A" ? "devis non saisi" : "non saisi",
        source: "Valeur non saisie sur cette ligne manuelle : inconnue, jamais 0." };
    }
  });
  // Colonnes calculées non saisies : mêmes formules que les lignes calculées.
  const saisies = CALCULEES.filter((col) => c[col].etat === ETAT_VALEUR.CONNUE);
  const cellules = recalculerColonnesLigne(c, CLES_COLONNES, saisies);
  return {
    cle: cleLigneManuelle(l.id), chantierId: null, chantierNom: nom, operationId: str(l.operation_id) || null,
    devisId: null, avenant: false, litige: l.litige === true, libelle: nom, base: null, baseRequise: false,
    saisieManuelle: true, cellules,
  };
}

/**
 * Lignes manuelles à reprendre de la situation précédente validée : mêmes
 * chantiers, D = avancement E figé de la précédente, E à saisir (non saisi,
 * jamais recopié en silence). Montant, devis, heures, facturé repris.
 * @param {Array} lignesFigees  lignes figées de la précédente
 * @param {Array} valeursFigees ses cases figées
 * → [champs de lignes manuelles] (sans situation_id ni auteur)
 */
export function lignesManuellesAReprendre(lignesFigees = [], valeursFigees = []) {
  const parLigne = new Map();
  (valeursFigees || []).forEach((v) => {
    if (!parLigne.has(String(v.ligne_id))) parLigne.set(String(v.ligne_id), new Map());
    parLigne.get(String(v.ligne_id)).set(v.colonne, v);
  });
  const val = (m, col) => {
    const v = m.get(col);
    if (!v || v.etat !== ETAT_VALEUR.CONNUE) return null;
    return COLONNES_TEXTE.includes(col) ? (str(v.valeur_texte) || null) : nombre(v.valeur);
  };
  return (lignesFigees || []).filter((l) => l.nature === "manuelle" && l.bloc !== "finis")
    .sort((a, b) => Number(a.ordre) - Number(b.ordre))
    .map((l, i) => {
      const m = parLigne.get(String(l.id)) || new Map();
      const g = str(l.groupe_cle);
      return {
        operation_id: g.startsWith("operation:") ? g.slice("operation:".length) : null,
        groupe_libelle: g.startsWith("operation:") ? null : (str(l.groupe_nom) || null),
        litige: l.bloc === "litiges", ordre: i,
        col_a_devis: val(m, "A"), col_b_nom_chantier: val(m, "B") || str(l.libelle) || "(sans nom)",
        col_c_montant_ht: val(m, "C"), col_d_avancement_precedent: val(m, "E"),
        col_k_heures_reelles: val(m, "K"), col_l_heures_prevues: val(m, "L"), col_m_heures_prevues_avant_modif: val(m, "M"),
        col_o_pct_facture: val(m, "O"), col_r_pct_acompte: val(m, "R"),
        commentaire: `Reprise de la situation précédente : avancement à saisir.`,
      };
    });
}

// ── Version corrigée : recopie des saisies ──────────────────────────────────
/**
 * Forçages et lignes manuelles d'une version, à recopier sur sa version
 * corrigée. Les lignes manuelles reçoivent de nouveaux identifiants (donnés
 * par `nouvelId`, appelé une fois par ligne) ; les forçages posés sur une
 * ligne manuelle suivent sa nouvelle clé.
 * → { lignesManuelles: [lignes à insérer, avec id], forcages: [lignes à insérer] }
 */
export function saisiesPourVersionCorrigee({ forcages = [], lignesManuelles = [], nouvelleSituationId, auteur, nouvelId } = {}) {
  if (!nouvelleSituationId) throw new Error("saisiesPourVersionCorrigee : version corrigée obligatoire");
  if (typeof nouvelId !== "function") throw new Error("saisiesPourVersionCorrigee : générateur d'identifiants obligatoire");
  const cles = new Map();
  const lignes = (lignesManuelles || []).map((l) => {
    const id = nouvelId();
    cles.set(cleLigneManuelle(l.id), cleLigneManuelle(id));
    const { id: _ancien, situation_id: _s, cree_le: _c, modifie_le: _m, ...reste } = l;
    return { ...reste, id, situation_id: nouvelleSituationId, auteur: str(l.auteur) || str(auteur) };
  });
  const fs = (forcages || []).map((f) => ({
    situation_id: nouvelleSituationId, cle_ligne: cles.get(f.cle_ligne) || f.cle_ligne, colonne: f.colonne,
    valeur: f.valeur ?? null, valeur_texte: f.valeur_texte ?? null, motif: f.motif, auteur: str(f.auteur) || str(auteur),
  }));
  return { lignesManuelles: lignes, forcages: fs };
}

// ── Litiges ─────────────────────────────────────────────────────────────────
/** Un litige couvre-t-il la date ? (du ≤ date, et pas encore levé : au vide ou après la date). */
export const litigeCouvre = (l, date) => !!l && jour(l.du) <= jour(date) && (l.au == null || jour(l.au) > jour(date));

/** Le litige d'un chantier à une date (le plus récent), sinon null. */
export function litigeALaDate(litiges = [], chantierId, date) {
  const ok = (litiges || []).filter((l) => String(l.chantier_id) === String(chantierId) && litigeCouvre(l, date))
    .sort((a, b) => String(b.du).localeCompare(String(a.du)));
  return ok[0] || null;
}

/** Note affichée sous la ligne d'un chantier en litige. */
export const noteLitige = (l) => `En litige depuis le ${dateFr(l.du)} : ${str(l.motif)}`;

/** Marquer un chantier en litige. → { ok, ligne, erreur } */
export function preparerLitige({ chantierId, du, motif, auteur, litiges = [] } = {}) {
  if (!str(chantierId)) return { ok: false, erreur: "choisissez un chantier" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str(du))) return { ok: false, erreur: "date de début du litige obligatoire" };
  if (!str(motif)) return { ok: false, erreur: "le motif est obligatoire" };
  if (!str(auteur)) return { ok: false, erreur: "utilisateur connecté inconnu" };
  const ouvert = (litiges || []).find((l) => String(l.chantier_id) === String(chantierId) && l.au == null);
  if (ouvert) return { ok: false, erreur: `ce chantier est déjà en litige depuis le ${dateFr(ouvert.du)} (levez d'abord ce litige)` };
  const chevauche = (litiges || []).find((l) => String(l.chantier_id) === String(chantierId) && l.au != null && jour(l.au) > str(du));
  if (chevauche) return { ok: false, erreur: `un litige précédent de ce chantier court jusqu'au ${dateFr(chevauche.au)} : choisissez une date ultérieure` };
  return { ok: true, ligne: { chantier_id: str(chantierId), du: str(du), motif: str(motif), auteur: str(auteur) } };
}

/** Lever un litige à une date. → { ok, champs, erreur } */
export function preparerLevee(litige, au) {
  if (!litige?.id) return { ok: false, erreur: "litige inconnu" };
  if (litige.au != null) return { ok: false, erreur: `litige déjà levé le ${dateFr(litige.au)}` };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str(au))) return { ok: false, erreur: "date de levée obligatoire" };
  if (str(au) < jour(litige.du)) return { ok: false, erreur: `la levée ne peut pas précéder le début du litige (${dateFr(litige.du)})` };
  return { ok: true, champs: { au: str(au) } };
}

// ── Date de fin d'un chantier (passage en « terminé ») ──────────────────────
/** Date (AAAA-MM-JJ) à Paris d'un horodatage. */
export function dateParis(horodatage) {
  if (!horodatage) return null;
  const t = new Date(horodatage);
  if (Number.isNaN(t.getTime())) return null;
  return new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
}

// Valeur du statut « terminé » telle qu'écrite dans le journal des statuts
// (lecture d'événements du journal, pas un filtre de chantiers actifs).
const STATUT_TERMINE = "termine";

/**
 * Date de fin d'un chantier = date du DERNIER passage au statut « terminé »
 * inscrit au journal des statuts (chantiers_statut_journal : ancien statut
 * connu, autre que « terminé », nouveau statut « terminé »). Une entrée de
 * reprise (« statut complété », sans ancien statut) n'est PAS un passage :
 * elle dit le statut à la reprise, pas la date de fin.
 * → { date | null, source, motif (si inconnue) }
 */
export function dateFinChantier(journal = [], chantierId) {
  const es = (journal || []).filter((e) => String(e.chantier_id) === String(chantierId))
    .sort((a, b) => String(a.le).localeCompare(String(b.le)));
  const passages = es.filter((e) => e.nouveau_statut === STATUT_TERMINE && str(e.ancien_statut) && e.ancien_statut !== STATUT_TERMINE && e.evenement !== "statut_complete");
  const dernier = passages.at(-1);
  if (dernier) {
    const d = dateParis(dernier.le);
    if (d) return { date: d, source: `Passé de « ${str(dernier.ancien_statut)} » à « terminé » le ${dateFr(d)}${str(dernier.auteur) ? ` (${str(dernier.auteur)})` : ""} — journal des statuts du chantier.`, motif: null };
  }
  const reprise = es.find((e) => e.nouveau_statut === STATUT_TERMINE && e.evenement === "statut_complete");
  return {
    date: null, source: null,
    motif: reprise ? `date de fin inconnue : statut « terminé » relevé lors de la reprise du ${dateFr(dateParis(reprise.le))}, sans date réelle de passage`
      : "date de fin inconnue : aucun passage en « terminé » inscrit au journal des statuts",
  };
}

// ── Chantiers finis ─────────────────────────────────────────────────────────
const nonApplicableFini = () => ({ valeur: null, etat: ETAT_VALEUR.NON_APPLICABLE, code: CODE_CHANTIER_FINI, motif: "chantier fini", source: "Chantier fini : seuls le devis, le montant et la date de fin sont repris." });

/**
 * Lignes de la liste « Chantiers finis » (une par devis signé du chantier,
 * sinon une ligne « devis inconnu »).
 * @param {Array} finis [{ chantierId, nom, operationId?, dateFin | null, motifDateFin?, sourceDateFin?,
 *                        dansPeriode?, devis: [{ id, code, affaire, libelle, montant_ht, avenant }] }]
 */
export function lignesChantiersFinis(finis = []) {
  const out = [];
  (finis || []).forEach((f) => {
    const remarque = f.dateFin
      ? (f.dansPeriode ? "terminé dans la période : encore dans le tableau de cette situation" : null)
      : (str(f.motifDateFin) || "date de fin inconnue");
    const devis = (f.devis || []).length ? [...f.devis].sort((a, b) => (a.avenant === true) - (b.avenant === true) || String(a.code).localeCompare(String(b.code))) : [null];
    devis.forEach((d, i) => {
      const c = {};
      CLES_COLONNES.forEach((col) => { c[col] = nonApplicableFini(); });
      c.A = !d ? { valeur: null, etat: ETAT_VALEUR.INCONNUE, code: CODE_MOTIF.DEVIS_INCONNU, motif: "devis inconnu", source: "Aucun devis ProGBat signé rattaché à ce chantier." }
        : str(d.affaire) ? { valeur: `#${str(d.affaire)}`, etat: ETAT_VALEUR.CONNUE, code: null, motif: null, source: `Affaire ProGBat #${str(d.affaire)} — devis ${str(d.code) || d.id}.` }
          : str(d.code) ? { valeur: str(d.code), etat: ETAT_VALEUR.CONNUE, code: null, motif: null, source: `Devis ProGBat ${str(d.code)}.` }
            : { valeur: null, etat: ETAT_VALEUR.INCONNUE, code: CODE_MOTIF.CODE_DEVIS_ABSENT, motif: "code du devis absent", source: `Devis ProGBat n°${d.id} : code absent.` };
      const libelle = d?.avenant === true ? `AVENANT – ${str(d.libelle) || str(d.code) || "(sans libellé)"}` : str(f.nom) || String(f.chantierId);
      const sourceFin = f.dateFin ? str(f.sourceDateFin) || `Terminé le ${dateFr(f.dateFin)}.` : `${str(f.motifDateFin) || "date de fin inconnue"}.`;
      c.B = { valeur: libelle, etat: ETAT_VALEUR.CONNUE, code: null, motif: i === 0 ? remarque : null, source: `Chantier terminé. ${sourceFin}` };
      const m = d ? nombre(d.montant_ht) : null;
      c.C = m != null && m !== 0 ? { valeur: m, etat: ETAT_VALEUR.CONNUE, code: null, motif: null, source: `Montant HT du devis ProGBat ${str(d.code) || d.id}.` }
        : { valeur: null, etat: ETAT_VALEUR.INCONNUE, code: d ? CODE_MOTIF.MONTANT_DEVIS_ABSENT : CODE_MOTIF.DEVIS_INCONNU, motif: d ? "montant du devis absent" : "pas de devis lié", source: d ? "Le devis ProGBat n'a pas de montant HT." : "Montant inconnu : pas de devis ProGBat lié." };
      out.push({
        cle: d ? `devis:${d.id}` : `chantier:${f.chantierId}`, chantierId: f.chantierId, chantierNom: str(f.nom) || String(f.chantierId),
        operationId: f.operationId ?? null, devisId: d ? d.id : null, avenant: d?.avenant === true, libelle,
        dateFin: f.dateFin || null, cellules: c,
      });
    });
  });
  return out;
}

/** Liste des chantiers finis d'une situation → entrée de l'export Excel. */
export function chantiersFinisPourExport(situation) {
  const cf = situation?.chantiersFinis;
  if (!cf || !Array.isArray(cf.lignes)) return { chantiersFinis: [], motifChantiersFinis: MOTIF_FINIS_NON_CONSTRUITE };
  const connue = (c) => c && c.etat === ETAT_VALEUR.CONNUE;
  return {
    chantiersFinis: cf.lignes.map((l) => ({
      groupe: String(l.chantierId), devis: connue(l.cellules.A) ? String(l.cellules.A.valeur) : null,
      nom: connue(l.cellules.B) ? String(l.cellules.B.valeur) : l.libelle, montant: connue(l.cellules.C) ? l.cellules.C.valeur : null,
      dateFin: l.dateFin || null, remarque: l.cellules.B?.motif || null,
    })),
    motifChantiersFinis: cf.lignes.length ? null : (cf.motif || null),
  };
}

// ── Le tableau complété ─────────────────────────────────────────────────────
/**
 * Ajoute au tableau calculé les lignes manuelles et les valeurs forcées,
 * recalcule sous-totaux et TOTAL, et joint la liste des chantiers finis.
 *
 * @param {Object} situation        sortie de calculerSituationAvancement
 * @param {Array}  forcages         lignes situations_avancement_forcages de la version en préparation
 * @param {Array}  lignesManuelles  lignes situations_avancement_lignes_manuelles de cette version
 * @param {Array}  operations       { id, nom } (nom du bloc d'une ligne manuelle rattachée à une opération)
 * @param {Array}  chantiersFinis   lignes de lignesChantiersFinis, ou null (liste non construite)
 * @param {string} motifChantiersFinis  texte quand la liste est vide
 */
export function completerSituation(situation, { forcages = [], lignesManuelles = [], operations = [], chantiersFinis = null, motifChantiersFinis = null } = {}) {
  if (!situation?.date) throw new Error("completerSituation : situation calculée obligatoire");
  const opsParId = new Map((operations || []).map((o) => [String(o.id), o]));
  const copie = (groupes) => (groupes || []).map((g) => ({ ...g, lignes: [...(g.lignes || [])] }));
  const enCours = copie(situation.groupes);
  const litiges = copie(situation.litiges?.groupes);

  // Lignes manuelles : dans le bloc de leur opération, sinon de leur libellé.
  [...(lignesManuelles || [])]
    .sort((a, b) => (Number(a.ordre) || 0) - (Number(b.ordre) || 0) || String(a.cree_le || "").localeCompare(String(b.cree_le || "")) || String(a.id).localeCompare(String(b.id)))
    .forEach((m) => {
      const ligne = ligneDepuisSaisieManuelle(m);
      const bloc = ligne.litige ? litiges : enCours;
      const op = str(m.operation_id);
      const id = op ? `operation:${op}` : `groupe:${str(m.groupe_libelle) || GROUPE_MANUEL_PAR_DEFAUT}`;
      let g = bloc.find((x) => x.id === id);
      if (!g) {
        g = { id, operationId: op || null, nom: op ? (str(opsParId.get(op)?.nom) || op) : (str(m.groupe_libelle) || GROUPE_MANUEL_PAR_DEFAUT), lignes: [] };
        bloc.push(g);
      }
      g.lignes.push(ligne);
    });

  // Valeurs forcées.
  const parCle = new Map();
  (forcages || []).forEach((f) => {
    if (!parCle.has(String(f.cle_ligne))) parCle.set(String(f.cle_ligne), []);
    parCle.get(String(f.cle_ligne)).push(f);
  });
  const appliquees = new Set();
  [enCours, litiges].forEach((bloc) => bloc.forEach((g) => {
    g.lignes = g.lignes.map((l) => {
      const fs = parCle.get(String(l.cle));
      if (!fs) return l;
      appliquees.add(String(l.cle));
      return appliquerForcagesLigne(l, fs);
    });
  }));
  const alertes = [...(situation.alertes || [])];
  parCle.forEach((fs, cle) => {
    if (appliquees.has(cle)) return;
    fs.forEach((f) => alertes.push({ code: "forcage_sans_ligne", cle, colonne: f.colonne,
      message: `Valeur forcée (${f.colonne}) « ${str(f.motif)} » sur une ligne absente du tableau (${cle}) : elle n'est appliquée nulle part. À retirer ou à reporter sur la bonne ligne.` }));
  });

  const avecSousTotaux = (groupes) => groupes.filter((g) => g.lignes.length).map((g) => ({ ...g, sousTotal: sousTotal(g.lignes) }));
  const groupes = avecSousTotaux(enCours);
  const groupesLitiges = avecSousTotaux(litiges);
  const total = sousTotal(groupes.flatMap((g) => g.lignes));
  const nbForcees = [...groupes, ...groupesLitiges].flatMap((g) => g.lignes).reduce((s, l) => s + (l.forcees?.length || 0), 0);
  return {
    ...situation,
    groupes, total, totalAProvisionner: total.cellules.Q,
    litiges: { groupes: groupesLitiges, total: sousTotal(groupesLitiges.flatMap((g) => g.lignes)) },
    alertes,
    chantiersFinis: Array.isArray(chantiersFinis) ? { lignes: chantiersFinis, motif: chantiersFinis.length ? null : (motifChantiersFinis || null) } : null,
    nbValeursForcees: nbForcees,
    nbLignesManuelles: (lignesManuelles || []).length,
  };
}
