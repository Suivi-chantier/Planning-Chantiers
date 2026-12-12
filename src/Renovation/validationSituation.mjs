// ─────────────────────────────────────────────────────────────────────────────
// validationSituation — valider une situation d'avancement, la figer, la
// relire telle quelle, en créer une version corrigée (projet « Tableau
// d'avancement des situations », tâche 3b ;
// docs/projets/tableau-avancement-situations.md, étape 3).
//
// Module PUR : aucun accès Supabase, aucune horloge (l'instant de validation
// arrive en paramètre), aucun effet de bord. Façade front :
// validationSituation.js. Les écritures sont dans
// situationAvancementEcriture.js, qui suit le plan préparé ici.
//
// Tables (tâche 3a) : situations_avancement (versions),
// situations_avancement_lignes (lignes figées), situations_avancement_valeurs
// (une case figée = ligne × colonne A..R).
//
// FIGER (figerSituation) : la sortie de calculerSituationAvancement
// (situationAvancement.mjs) devient des lignes et des cases à enregistrer :
// lignes de devis / de chantier sans devis, sous-total de chaque opération,
// TOTAL, et le bloc litiges (ses lignes, ses sous-totaux, son total). Chaque
// case garde { valeur, etat, code, motif, source } : une case inconnue est
// enregistrée inconnue, avec son motif, sans chiffre.
//
// RELIRE (reconstruireSituation) : une situation validée s'affiche depuis ses
// cases figées, dans la même forme que la sortie du calcul (le tableau et
// l'export Excel ne font pas la différence). Rien n'est recalculé.
// figerSituation(reconstruireSituation(figé)) redonne exactement le figé :
// c'est ce que vérifie l'écriture avant de passer la situation à « validée ».
//
// QUELLE VERSION COMPTE (versionCourante) : la version validée et non
// remplacée de la date. Une version dont remplacee_par_id désigne une version
// qui n'est PAS encore validée (validation de la correction interrompue entre
// ses deux dernières étapes) reste la version courante : elle n'est
// réellement remplacée qu'une fois la correction validée.
//
// COLONNE D (choisirSituationPrecedente) — règle « C'est la dernière version
// validée qui sert de colonne D à la situation suivante » : la version
// courante de la date de situation la plus récente AVANT la date choisie.
// C'est normalement la date calendaire précédente (le 15 → dernier jour du
// mois d'avant ; fin de mois → le 15 du même mois, dateDebutPeriode). Si
// cette date-là n'a pas de situation validée (le 15 n'était pas fait avant
// décembre 2026), on prend la plus récente validée avant elle, et l'écran le
// dit (« situation du 15/11 non validée : colonne D reprise du 31/10 ») :
// la colonne D reste la dernière situation validée, et H = E − D la
// production depuis celle-ci. Aucune situation validée avant : D inconnue.
//
// VERSION CORRIGÉE : nouvelle ligne version + 1, corrige_situation_id =
// version validée courante, statut brouillon (recalculé à l'ouverture). À sa
// validation : ses lignes et cases sont enregistrées sur le brouillon, puis
// l'ancienne reçoit remplacee_par_id, puis la nouvelle passe « validée »
// (ordre imposé par l'index « une seule version courante par date »).
//
// REPRISE APRÈS UNE VALIDATION INTERROMPUE (planLignes, planValeurs) : les
// lignes et cases figées ne peuvent être ni modifiées ni supprimées par
// l'application. Si une validation s'est arrêtée au milieu, le brouillon
// garde des lignes ou des cases déjà écrites, invisibles (un brouillon
// s'affiche recalculé). La validation suivante complète ce qui manque ; si
// une ligne ou une case déjà écrite ne correspond plus aux chiffres affichés,
// elle s'arrête et le dit (jamais de mélange de deux calculs).
// ─────────────────────────────────────────────────────────────────────────────

import { CLES_COLONNES, ETAT_VALEUR, colonnesSituation } from "./situationAvancement.mjs";
import { dateDebutPeriode } from "./controlesSituation.mjs";
import { MOTIF_FINIS_AUCUN_ENREGISTRE } from "./situationAvancementSaisies.mjs";

export const STATUT_SITUATION = Object.freeze({ BROUILLON: "brouillon", VALIDEE: "validee" });
export const BLOC = Object.freeze({ EN_COURS: "en_cours", LITIGES: "litiges", FINIS: "finis" });
export const NATURE_LIGNE = Object.freeze({ DEVIS: "devis", CHANTIER: "chantier", MANUELLE: "manuelle", SOUS_TOTAL: "sous_total", TOTAL: "total" });
export const CLE_TOTAL = "total";
export const cleSousTotal = (groupeId) => `sous_total:${groupeId}`;
/** Clé d'une ligne figée, unique dans une situation : bloc + clé de ligne. */
export const cleFigee = (bloc, cleLigne) => `${bloc}|${cleLigne}`;

const COLONNES_TEXTE = new Set(["A", "B"]);
const ETATS = new Set(Object.values(ETAT_VALEUR));
const AVEC_CHIFFRE = new Set([ETAT_VALEUR.CONNUE, ETAT_VALEUR.PARTIELLE]);

const jour = (d) => (d ? String(d).slice(0, 10) : null);
const dateFr = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}/${y}`; };
const str = (v) => (v == null ? "" : String(v).trim());
const ouNull = (v) => (v == null || v === "" ? null : v);
const memeId = (a, b) => a != null && b != null && String(a) === String(b);

// ── Versions ────────────────────────────────────────────────────────────────
/** Versions d'une date, de la plus ancienne à la plus récente. */
export function versionsDeLaDate(versions = [], date) {
  const d = jour(date);
  return (versions || []).filter((v) => jour(v?.date_situation) === d).sort((a, b) => Number(a.version) - Number(b.version));
}

/** Version qui remplace `v` (si elle existe dans la liste), sinon null. */
export function versionRemplacante(v, versions = []) {
  if (!v?.remplacee_par_id) return null;
  return (versions || []).find((x) => memeId(x.id, v.remplacee_par_id)) || null;
}

/** `v` est-elle réellement remplacée (par une version VALIDÉE) ? */
export function estRemplacee(v, versions = []) {
  return versionRemplacante(v, versions)?.statut === STATUT_SITUATION.VALIDEE;
}

/** La version validée et non remplacée d'une date (celle qui compte), sinon null. */
export function versionCourante(versions = [], date) {
  const ok = versionsDeLaDate(versions, date).filter((v) => v.statut === STATUT_SITUATION.VALIDEE && !estRemplacee(v, versions));
  return ok.length ? ok[ok.length - 1] : null;
}

/** Le brouillon d'une date (au plus un, contrainte de la base), sinon null. */
export function brouillonDeLaDate(versions = [], date) {
  return versionsDeLaDate(versions, date).find((v) => v.statut === STATUT_SITUATION.BROUILLON) || null;
}

/** Version affichée par défaut : la plus récente de la date (une correction en préparation passe devant). */
export function versionParDefaut(versions = [], date) {
  const vs = versionsDeLaDate(versions, date);
  return vs.length ? vs[vs.length - 1] : null;
}

/**
 * État d'une version en clair, pour le sélecteur et le bandeau.
 * → { validee, courante, remplaceePar (n° de version) | null,
 *     correctionEnPreparation (n°) | null, corrige (n°) | null, libelle }
 */
export function etatVersion(v, versions = []) {
  if (!v) return null;
  const validee = v.statut === STATUT_SITUATION.VALIDEE;
  const remp = versionRemplacante(v, versions);
  const remplacee = validee && remp?.statut === STATUT_SITUATION.VALIDEE;
  const corrigee = (versions || []).find((x) => memeId(x.id, v.corrige_situation_id)) || null;
  const enPrep = validee && !remplacee
    ? versionsDeLaDate(versions, v.date_situation).find((x) => x.statut === STATUT_SITUATION.BROUILLON && memeId(x.corrige_situation_id, v.id)) || null
    : null;
  let libelle = `Version ${v.version}`;
  if (!validee) libelle += Number(v.version) > 1 ? " — version corrigée en préparation (brouillon)" : " — brouillon";
  else if (remplacee) libelle += ` — validée, remplacée par la version ${remp.version}`;
  else libelle += " — validée";
  return {
    validee, courante: validee && !remplacee,
    remplaceePar: remplacee ? Number(remp.version) : null,
    correctionEnPreparation: enPrep ? Number(enPrep.version) : null,
    corrige: corrigee ? Number(corrigee.version) : null,
    libelle,
  };
}

/** Peut-on créer une version corrigée de `v` ? → { possible, raison } */
export function peutCorriger(v, versions = []) {
  if (!v) return { possible: false, raison: "aucune version choisie" };
  if (v.statut !== STATUT_SITUATION.VALIDEE) return { possible: false, raison: "seule une situation validée se corrige" };
  if (estRemplacee(v, versions)) return { possible: false, raison: "cette version est déjà remplacée : corrigez la version courante" };
  const brouillon = brouillonDeLaDate(versions, v.date_situation);
  if (brouillon) return { possible: false, raison: `une version corrigée est déjà en préparation (version ${brouillon.version})` };
  return { possible: true, raison: null };
}

/** Ligne à insérer pour une version corrigée de `v` (brouillon, version + 1). */
export function nouvelleVersionCorrigee(v, versions = [], auteur) {
  const { possible, raison } = peutCorriger(v, versions);
  if (!possible) throw new Error(`Version corrigée impossible : ${raison}.`);
  if (!str(auteur)) throw new Error("Version corrigée impossible : utilisateur connecté inconnu.");
  const max = Math.max(...versionsDeLaDate(versions, v.date_situation).map((x) => Number(x.version)));
  return { date_situation: jour(v.date_situation), version: max + 1, statut: STATUT_SITUATION.BROUILLON, corrige_situation_id: v.id, cree_par: str(auteur) };
}

/** Ligne à insérer pour le premier brouillon d'une date (version 1). */
export function nouveauBrouillon(date, versions = [], auteur) {
  if (versionsDeLaDate(versions, date).length) throw new Error(`La situation du ${dateFr(date)} existe déjà : pas de nouvelle version 1.`);
  if (!str(auteur)) throw new Error("Validation impossible : utilisateur connecté inconnu.");
  return { date_situation: jour(date), version: 1, statut: STATUT_SITUATION.BROUILLON, cree_par: str(auteur) };
}

// ── Colonne D ───────────────────────────────────────────────────────────────
/**
 * La situation qui sert de colonne D à la situation du `date`.
 * → { version | null, dateCalendaire, immediate, mention }
 */
export function choisirSituationPrecedente(versions = [], date) {
  const d = jour(date);
  const dateCalendaire = dateDebutPeriode(d, null);
  const dates = [...new Set((versions || []).map((v) => jour(v?.date_situation)).filter((x) => x && x < d))].sort().reverse();
  for (const x of dates) {
    const v = versionCourante(versions, x);
    if (v) {
      const immediate = x === dateCalendaire;
      return {
        version: v, dateCalendaire, immediate,
        mention: immediate
          ? `Colonne D : situation validée du ${dateFr(x)}${Number(v.version) > 1 ? ` (version corrigée ${v.version})` : ""}.`
          : `Colonne D : la situation du ${dateFr(dateCalendaire)} n'est pas validée ; D est reprise de la dernière situation validée, celle du ${dateFr(x)}${Number(v.version) > 1 ? ` (version ${v.version})` : ""}.`,
      };
    }
  }
  return { version: null, dateCalendaire, immediate: false, mention: `Colonne D inconnue : aucune situation validée avant le ${dateFr(d)}.` };
}

/**
 * Entrée `situationPrecedente` de calculerSituationAvancement, lue dans les
 * cases figées de la version précédente : D = son avancement E, tel quel.
 * @param {Object} version  ligne situations_avancement (validée)
 * @param {Array}  lignes   ses lignes figées
 * @param {Array}  valeurs  ses cases figées
 */
export function situationPrecedentePourCalcul(version, lignes = [], valeurs = []) {
  if (!version) return null;
  const E = new Map((valeurs || []).filter((v) => v.colonne === "E").map((v) => [String(v.ligne_id), v]));
  const out = [];
  (lignes || []).forEach((l) => {
    if (![NATURE_LIGNE.DEVIS, NATURE_LIGNE.CHANTIER, NATURE_LIGNE.MANUELLE].includes(l.nature)) return;
    if (l.bloc === BLOC.FINIS) return;
    const e = E.get(String(l.id));
    const connue = e && e.etat === ETAT_VALEUR.CONNUE && e.valeur != null && Number.isFinite(Number(e.valeur));
    out.push({ cle: l.cle_ligne, avancement: connue ? Number(e.valeur) : null });
  });
  return { id: version.id, version: Number(version.version), date: jour(version.date_situation), lignes: out };
}

// ── Figer ───────────────────────────────────────────────────────────────────
function caseFigee(ligneCle, col, v, forcage) {
  if (!v) throw new Error(`Case ${col} absente sur la ligne ${ligneCle} : rien à figer.`);
  if (!ETATS.has(v.etat)) throw new Error(`Case ${col} de la ligne ${ligneCle} : état « ${v.etat} » inconnu.`);
  const texte = COLONNES_TEXTE.has(col);
  const avecChiffre = AVEC_CHIFFRE.has(v.etat);
  let valeur = null; let valeurTexte = null;
  if (avecChiffre) {
    if (texte) {
      if (v.valeur == null || str(v.valeur) === "") throw new Error(`Case ${col} de la ligne ${ligneCle} : connue mais vide.`);
      valeurTexte = String(v.valeur);
    } else {
      if (typeof v.valeur !== "number" || !Number.isFinite(v.valeur)) throw new Error(`Case ${col} de la ligne ${ligneCle} : connue mais sans chiffre valable (${v.valeur}).`);
      valeur = v.valeur;
    }
  }
  return {
    ligne: ligneCle, colonne: col, valeur, valeur_texte: valeurTexte, etat: v.etat,
    code: ouNull(v.code), motif: ouNull(v.motif), source: ouNull(v.source),
    forcee: !!forcage, forcage_motif: forcage ? str(forcage.motif) || null : null,
  };
}

const operationDuGroupe = (groupeId) => (String(groupeId || "").startsWith("operation:") ? String(groupeId).slice("operation:".length) : null);
const entierOuNull = (v) => { const n = Number(v); return v != null && v !== "" && Number.isSafeInteger(n) ? n : null; };

/**
 * Lignes et cases à enregistrer pour figer une situation (sortie de
 * calculerSituationAvancement).
 * → { date, lignes: [{ cle, bloc, nature, cle_ligne, ordre, … }],
 *     valeurs: [{ ligne (clé figée), colonne, valeur, valeur_texte, etat, code, motif, source, forcee, forcage_motif }],
 *     total: { total_a_provisionner, total_a_provisionner_etat } }
 */
export function figerSituation(situation) {
  if (!situation?.date) throw new Error("figerSituation : situation calculée obligatoire");
  const lignes = []; const valeurs = [];
  let ordre = 0;
  const ajouter = (bloc, nature, cleLigne, meta, cellules, forcees = []) => {
    const cle = cleFigee(bloc, cleLigne);
    if (lignes.some((l) => l.cle === cle)) throw new Error(`Ligne ${cle} en double : la situation ne peut pas être figée.`);
    lignes.push({
      cle, bloc, nature, cle_ligne: cleLigne, ordre: ordre++,
      groupe_cle: meta.groupe_cle ?? null, groupe_nom: meta.groupe_nom ?? null,
      chantier_id: meta.chantier_id ?? null, chantier_nom: meta.chantier_nom ?? null,
      progbat_quote_id: meta.progbat_quote_id ?? null, avenant: meta.avenant === true,
      devis_libelle: meta.devis_libelle ?? null, libelle: meta.libelle ?? null,
      base_libelle: meta.base_libelle ?? null, date_fin: meta.date_fin ?? null,
    });
    const parCol = new Map((forcees || []).map((f) => [f.colonne, f]));
    CLES_COLONNES.forEach((col) => valeurs.push(caseFigee(cle, col, cellules?.[col], parCol.get(col))));
  };
  const blocs = [[BLOC.EN_COURS, situation.groupes || [], situation.total], [BLOC.LITIGES, situation.litiges?.groupes || [], situation.litiges?.total]];
  blocs.forEach(([bloc, groupes, total]) => {
    groupes.forEach((g) => {
      (g.lignes || []).forEach((l) => {
        const A = l.cellules?.A;
        ajouter(bloc, l.saisieManuelle ? NATURE_LIGNE.MANUELLE : l.devisId != null ? NATURE_LIGNE.DEVIS : NATURE_LIGNE.CHANTIER, String(l.cle), {
          groupe_cle: g.id, groupe_nom: g.nom, chantier_id: l.chantierId != null ? String(l.chantierId) : null, chantier_nom: l.chantierNom ?? null,
          progbat_quote_id: entierOuNull(l.devisId), avenant: l.avenant === true,
          devis_libelle: A && AVEC_CHIFFRE.has(A.etat) ? String(A.valeur) : null, libelle: l.libelle ?? null,
          base_libelle: l.base?.libelle ?? null, date_fin: l.dateFin ?? null,
        }, l.cellules, l.forcees);
      });
      ajouter(bloc, NATURE_LIGNE.SOUS_TOTAL, cleSousTotal(g.id), { groupe_cle: g.id, groupe_nom: g.nom, libelle: `Sous-total ${g.nom}` }, g.sousTotal?.cellules);
    });
    if (total) ajouter(bloc, NATURE_LIGNE.TOTAL, CLE_TOTAL, { libelle: bloc === BLOC.LITIGES ? "TOTAL LITIGES" : "TOTAL" }, total.cellules);
  });
  // Tâche 3c : liste des chantiers finis (bloc « finis »), avec la date de fin.
  (situation.chantiersFinis?.lignes || []).forEach((l) => {
    const A = l.cellules?.A;
    ajouter(BLOC.FINIS, l.devisId != null ? NATURE_LIGNE.DEVIS : NATURE_LIGNE.CHANTIER, String(l.cle), {
      groupe_cle: `chantier:${l.chantierId}`, groupe_nom: l.chantierNom ?? null,
      chantier_id: l.chantierId != null ? String(l.chantierId) : null, chantier_nom: l.chantierNom ?? null,
      progbat_quote_id: entierOuNull(l.devisId), avenant: l.avenant === true,
      devis_libelle: A && AVEC_CHIFFRE.has(A.etat) ? String(A.valeur) : null, libelle: l.libelle ?? null, date_fin: l.dateFin ?? null,
    }, l.cellules);
  });
  const q = situation.totalAProvisionner || situation.total?.cellules?.Q;
  if (!q || !ETATS.has(q.etat)) throw new Error("figerSituation : total à provisionner absent");
  return {
    date: jour(situation.date), lignes, valeurs,
    total: { total_a_provisionner: AVEC_CHIFFRE.has(q.etat) ? q.valeur : null, total_a_provisionner_etat: q.etat },
  };
}

// ── Relire ──────────────────────────────────────────────────────────────────
const dateDansLibelle = (libelle) => {
  const m = /(\d{2})\/(\d{2})\/(\d{4})\s*$/.exec(str(libelle));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};
const nombreOuNull = (v) => (v == null || v === "" ? null : Number(v));

/** Une case figée (ligne de situations_avancement_valeurs) → valeur du tableau. */
export function valeurDepuisFigee(v, col) {
  if (!v) return { valeur: null, etat: ETAT_VALEUR.INCONNUE, code: "case_figee_absente", motif: "case figée absente", source: `Case ${col} absente des valeurs enregistrées de cette situation validée.` };
  const valeur = AVEC_CHIFFRE.has(v.etat) ? (COLONNES_TEXTE.has(col) ? v.valeur_texte : nombreOuNull(v.valeur)) : null;
  return { valeur, etat: v.etat, code: v.code ?? null, motif: v.motif ?? null, source: v.source ?? null };
}

/**
 * Situation validée relue depuis ses lignes et cases figées, dans la forme de
 * calculerSituationAvancement (pour le tableau et l'export). Rien n'est recalculé.
 * @param {Object} version        ligne situations_avancement
 * @param {Array}  lignes         ses lignes figées (avec id)
 * @param {Array}  valeurs        ses cases figées (ligne_id, colonne, …)
 * @param {string} datePrecedente date de la situation qui a servi de colonne D (ou null)
 */
export function reconstruireSituation({ version, lignes = [], valeurs = [], datePrecedente = null } = {}) {
  if (!version?.date_situation) throw new Error("reconstruireSituation : version obligatoire");
  const date = jour(version.date_situation);
  const parLigne = new Map();
  (valeurs || []).forEach((v) => {
    const k = String(v.ligne_id);
    if (!parLigne.has(k)) parLigne.set(k, new Map());
    parLigne.get(k).set(v.colonne, v);
  });
  const cellulesDe = (l) => {
    const m = parLigne.get(String(l.id)) || new Map();
    const c = {};
    CLES_COLONNES.forEach((col) => { c[col] = valeurDepuisFigee(m.get(col), col); });
    return c;
  };
  const forceesDe = (l) => [...(parLigne.get(String(l.id)) || new Map()).values()]
    .filter((v) => v.forcee).map((v) => ({ colonne: v.colonne, motif: v.forcage_motif }));
  const triees = [...(lignes || [])].sort((a, b) => Number(a.ordre) - Number(b.ordre));
  const bloc = (nom) => {
    const groupes = []; const parId = new Map(); let total = null; let nbLignes = 0;
    triees.filter((l) => l.bloc === nom).forEach((l) => {
      if (l.nature === NATURE_LIGNE.TOTAL) { total = { nbLignes: 0, cellules: cellulesDe(l) }; return; }
      const gid = l.groupe_cle || `ligne:${l.cle_ligne}`;
      if (!parId.has(gid)) {
        const g = { id: gid, operationId: operationDuGroupe(gid), nom: l.groupe_nom || gid, lignes: [], sousTotal: null };
        parId.set(gid, g); groupes.push(g);
      }
      const g = parId.get(gid);
      if (l.nature === NATURE_LIGNE.SOUS_TOTAL) { g.sousTotal = { nbLignes: g.lignes.length, cellules: cellulesDe(l) }; return; }
      nbLignes += 1;
      const forcees = forceesDe(l);
      g.lignes.push({
        cle: l.cle_ligne, chantierId: l.chantier_id, chantierNom: l.chantier_nom, operationId: operationDuGroupe(gid),
        devisId: l.progbat_quote_id != null ? Number(l.progbat_quote_id) : null, avenant: l.avenant === true,
        litige: nom === BLOC.LITIGES, libelle: l.libelle,
        base: l.base_libelle ? { date: dateDansLibelle(l.base_libelle), libelle: l.base_libelle } : null,
        baseRequise: false, saisieManuelle: l.nature === NATURE_LIGNE.MANUELLE,
        ...(l.date_fin ? { dateFin: jour(l.date_fin) } : {}),
        ...(forcees.length ? { forcees } : {}),
        cellules: cellulesDe(l),
      });
      // Tâche 3c : la note du litige est gardée dans le motif de B.
      const derniere = g.lignes[g.lignes.length - 1];
      if (nom === BLOC.LITIGES && derniere.cellules.B?.motif && AVEC_CHIFFRE.has(derniere.cellules.B.etat)) derniere.noteLitige = derniere.cellules.B.motif;
    });
    groupes.forEach((g) => { if (!g.sousTotal) g.sousTotal = { nbLignes: g.lignes.length, cellules: Object.fromEntries(CLES_COLONNES.map((c) => [c, valeurDepuisFigee(null, c)])) }; });
    if (total) total.nbLignes = nbLignes;
    return { groupes, total };
  };
  const enCours = bloc(BLOC.EN_COURS);
  const litiges = bloc(BLOC.LITIGES);
  // Tâche 3c : chantiers finis figés (aucune ligne : la liste n'a pas été enregistrée).
  const finis = triees.filter((l) => l.bloc === BLOC.FINIS && l.nature !== NATURE_LIGNE.SOUS_TOTAL && l.nature !== NATURE_LIGNE.TOTAL).map((l) => ({
    cle: l.cle_ligne, chantierId: l.chantier_id, chantierNom: l.chantier_nom, operationId: null,
    devisId: l.progbat_quote_id != null ? Number(l.progbat_quote_id) : null, avenant: l.avenant === true, libelle: l.libelle,
    dateFin: l.date_fin ? jour(l.date_fin) : null, cellules: cellulesDe(l),
  }));
  const total = enCours.total || { nbLignes: 0, cellules: Object.fromEntries(CLES_COLONNES.map((c) => [c, valeurDepuisFigee(null, c)])) };
  return {
    date, datePrecedente: jour(datePrecedente), colonnes: colonnesSituation(date, jour(datePrecedente)),
    groupes: enCours.groupes, total, totalAProvisionner: total.cellules.Q,
    litiges: { groupes: litiges.groupes, total: litiges.total || { nbLignes: 0, cellules: Object.fromEntries(CLES_COLONNES.map((c) => [c, valeurDepuisFigee(null, c)])) } },
    alertes: [],
    chantiersFinis: { lignes: finis, motif: finis.length ? null : MOTIF_FINIS_AUCUN_ENREGISTRE },
    figee: true,
  };
}

// ── Comparer (relue à l'identique) ──────────────────────────────────────────
const CHAMPS_LIGNE = ["bloc", "nature", "cle_ligne", "ordre", "groupe_cle", "groupe_nom", "chantier_id", "chantier_nom", "progbat_quote_id", "avenant", "devis_libelle", "libelle", "base_libelle", "date_fin"];
const CHAMPS_CASE = ["valeur_texte", "etat", "code", "motif", "source", "forcee", "forcage_motif"];
const normal = (champ, v) => {
  if (champ === "avenant" || champ === "forcee") return v === true;
  if (champ === "ordre" || champ === "progbat_quote_id") return v == null ? null : Number(v);
  if (champ === "date_fin") return jour(v);
  return v == null || v === "" ? null : String(v);
};
const memeNombre = (a, b) => (a == null && b == null) || (a != null && b != null && Number(a) === Number(b));

/** Différences entre deux lignes figées (champ par champ). */
export function differencesLigne(a, b) {
  return CHAMPS_LIGNE.filter((c) => normal(c, a?.[c]) !== normal(c, b?.[c]));
}
/** Différences entre deux cases figées (champ par champ, chiffre exact). */
export function differencesCase(a, b) {
  const d = CHAMPS_CASE.filter((c) => normal(c, a?.[c]) !== normal(c, b?.[c]));
  if (!memeNombre(a?.valeur, b?.valeur)) d.unshift("valeur");
  return d;
}

/**
 * Compare deux situations figées (sorties de figerSituation), case par case.
 * → { identiques, nbLignes, nbCases, differences: [texte] }
 */
export function comparerFigees(a, b) {
  const differences = [];
  const la = new Map((a?.lignes || []).map((l) => [l.cle, l]));
  const lb = new Map((b?.lignes || []).map((l) => [l.cle, l]));
  la.forEach((l, k) => {
    if (!lb.has(k)) { differences.push(`ligne ${k} absente de la seconde`); return; }
    const d = differencesLigne(l, lb.get(k));
    if (d.length) differences.push(`ligne ${k} : ${d.join(", ")}`);
  });
  lb.forEach((_, k) => { if (!la.has(k)) differences.push(`ligne ${k} absente de la première`); });
  const ca = new Map((a?.valeurs || []).map((v) => [`${v.ligne}#${v.colonne}`, v]));
  const cb = new Map((b?.valeurs || []).map((v) => [`${v.ligne}#${v.colonne}`, v]));
  ca.forEach((v, k) => {
    if (!cb.has(k)) { differences.push(`case ${k} absente de la seconde`); return; }
    const d = differencesCase(v, cb.get(k));
    if (d.length) differences.push(`case ${k} : ${d.join(", ")}`);
  });
  cb.forEach((_, k) => { if (!ca.has(k)) differences.push(`case ${k} absente de la première`); });
  const ta = a?.total || {}; const tb = b?.total || {};
  if (!memeNombre(ta.total_a_provisionner, tb.total_a_provisionner) || ta.total_a_provisionner_etat !== tb.total_a_provisionner_etat) differences.push("total à provisionner");
  return { identiques: differences.length === 0, nbLignes: la.size, nbCases: ca.size, differences };
}

/** Lignes et cases lues en base → forme de figerSituation (pour comparer). */
export function figeeDepuisBase({ version, lignes = [], valeurs = [] } = {}) {
  const cleDe = new Map((lignes || []).map((l) => [String(l.id), cleFigee(l.bloc, l.cle_ligne)]));
  return {
    date: jour(version?.date_situation),
    lignes: (lignes || []).map((l) => ({ ...Object.fromEntries(CHAMPS_LIGNE.map((c) => [c, l[c] ?? null])), cle: cleFigee(l.bloc, l.cle_ligne) })),
    valeurs: (valeurs || []).map((v) => ({ ligne: cleDe.get(String(v.ligne_id)) || `?${v.ligne_id}`, colonne: v.colonne, valeur: nombreOuNull(v.valeur),
      ...Object.fromEntries(CHAMPS_CASE.map((c) => [c, v[c] ?? null])) })),
    total: { total_a_provisionner: nombreOuNull(version?.total_a_provisionner), total_a_provisionner_etat: version?.total_a_provisionner_etat ?? null },
  };
}

// ── Plan d'écriture (reprise d'une validation interrompue) ──────────────────
/**
 * Lignes figées à insérer sur le brouillon `situationId`.
 * @param {Object} figee      sortie de figerSituation
 * @param {Array}  existantes lignes déjà présentes sur ce brouillon (validation interrompue)
 * → { aInserer: [lignes situations_avancement_lignes], conflits: [texte] }
 */
export function planLignes(figee, existantes = [], situationId) {
  const deja = new Map((existantes || []).map((l) => [cleFigee(l.bloc, l.cle_ligne), l]));
  const attendues = new Set(figee.lignes.map((l) => l.cle));
  const conflits = [];
  const aInserer = [];
  figee.lignes.forEach((l) => {
    const e = deja.get(l.cle);
    if (!e) { const { cle, ...ligne } = l; aInserer.push({ ...ligne, situation_id: situationId }); return; }
    const d = differencesLigne(l, e);
    if (d.length) conflits.push(`ligne « ${l.libelle || l.cle_ligne} » déjà enregistrée différemment (${d.join(", ")})`);
  });
  deja.forEach((e, k) => { if (!attendues.has(k)) conflits.push(`ligne « ${e.libelle || e.cle_ligne} » déjà enregistrée mais absente du tableau affiché`); });
  return { aInserer, conflits };
}

/**
 * Cases figées à insérer, une fois toutes les lignes enregistrées.
 * @param {Object} figee      sortie de figerSituation
 * @param {Array}  lignes     TOUTES les lignes du brouillon (avec id)
 * @param {Array}  existantes cases déjà présentes (validation interrompue)
 * → { aInserer, conflits }
 */
export function planValeurs(figee, lignes = [], existantes = []) {
  const idDe = new Map((lignes || []).map((l) => [cleFigee(l.bloc, l.cle_ligne), String(l.id)]));
  const deja = new Map((existantes || []).map((v) => [`${v.ligne_id}#${v.colonne}`, v]));
  const conflits = []; const aInserer = [];
  figee.valeurs.forEach((v) => {
    const ligneId = idDe.get(v.ligne);
    if (!ligneId) { conflits.push(`ligne ${v.ligne} non enregistrée : case ${v.colonne} impossible à écrire`); return; }
    const e = deja.get(`${ligneId}#${v.colonne}`);
    if (!e) { const { ligne, ...val } = v; aInserer.push({ ...val, ligne_id: ligneId }); return; }
    const d = differencesCase(v, e);
    if (d.length) conflits.push(`case ${v.colonne} de « ${v.ligne} » déjà enregistrée différemment (${d.join(", ")})`);
  });
  return { aInserer, conflits };
}

/** Message d'arrêt quand une validation interrompue ne correspond plus au tableau. */
export function messageConflits(conflits = []) {
  const n = conflits.length;
  return `Validation arrêtée : une validation précédente de cette situation a été interrompue, et ${n} élément${n > 1 ? "s" : ""} déjà enregistré${n > 1 ? "s" : ""} ne correspond${n > 1 ? "ent" : ""} plus aux chiffres affichés (les données ont changé depuis). Rien n'a été validé. À faire corriger en base avant de valider : ${conflits.slice(0, 5).join(" ; ")}${n > 5 ? " ; …" : ""}.`;
}

/** Champs posés sur le brouillon pour le passer « validée » (dernière étape). */
export function champsValidation({ figee, auteur, maintenant, precedenteId = null } = {}) {
  if (!str(auteur)) throw new Error("Validation impossible : utilisateur connecté inconnu (reconnectez-vous).");
  if (!str(maintenant)) throw new Error("champsValidation : instant de validation obligatoire");
  return {
    statut: STATUT_SITUATION.VALIDEE, valide_le: maintenant, valide_par: str(auteur),
    total_a_provisionner: figee.total.total_a_provisionner, total_a_provisionner_etat: figee.total.total_a_provisionner_etat,
    situation_precedente_id: precedenteId || null, modifie_le: maintenant,
  };
}

/** Texte « validée le JJ/MM/AAAA à HH:MM par … » (fuseau Europe/Paris). */
export function mentionValidation(v) {
  if (!v || v.statut !== STATUT_SITUATION.VALIDEE) return null;
  const t = new Date(v.valide_le);
  const quand = Number.isNaN(t.getTime()) ? str(v.valide_le)
    : new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(t).replace(" ", " à ");
  return `validée le ${quand} par ${str(v.valide_par) || "auteur inconnu"}`;
}
