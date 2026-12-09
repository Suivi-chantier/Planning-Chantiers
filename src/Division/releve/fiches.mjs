// Fiches A–F du relevé technique : validation des saisies, versions, annuler / rétablir — réécriture de
// app/survey/service.py de Profero Plan (view, _check_value, save, undo_redo).
//
// Une fiche par bâtiment (BUILDING) et une par niveau (LEVEL), versionnée en ajout seul : enregistrer,
// annuler ou rétablir AJOUTE la version suivante. Version 0 = fiche vide (« non renseignée »).
// Ce module ne fait que le calcul : il reçoit l'historique de la fiche (lignes de division_fiches_releve)
// et renvoie la ligne à ajouter, que l'écran enregistre avec enregistrerFicheReleve
// (src/Division/donnees/reglagesDonnees.js : même numéro de version = verrou optimiste).
// Module pur : aucune base, aucune horloge.

import { FIELDS, STATUSES, estChamp } from "./catalogue.mjs";
import { appliquerRattachement, pyVrai, rattachementParDefaut } from "./rattachement.mjs";

const erreur = (code, message, statut_http = 422) => ({ erreur: { code, message, statut_http } });
const nul = (v) => (v === undefined ? null : v);

/** Ligne en vigueur d'un historique (version la plus haute), ou null. */
export function ficheCourante(historique) {
  let cur = null;
  for (const l of historique || []) if (!cur || l.version > cur.version) cur = l;
  return cur;
}
const versionNo = (historique, v) => (historique || []).find((l) => l.version === v) || null;

function controlerCible(portee, cibleId, { niveauxEtude = null, batimentsEtude = null } = {}) {
  if (portee === "BUILDING") {
    if (batimentsEtude && !batimentsEtude.includes(cibleId)) return erreur("NOT_FOUND", "Bâtiment introuvable.", 404);
    return null;
  }
  if (portee === "LEVEL") {
    if (niveauxEtude && !niveauxEtude.includes(cibleId)) return erreur("NOT_FOUND", "Niveau introuvable.", 404);
    return null;
  }
  return erreur("BAD_SCOPE", "Portée inconnue (BUILDING ou LEVEL).");
}

/** Fiche telle que l'écran l'affiche (view de Profero Plan). `ligne` : ligne en vigueur ou null. */
export function vueFiche(portee, cibleId, ligne) {
  const al = ligne && pyVrai(ligne.rattachement) ? ligne.rattachement : (portee === "LEVEL" ? rattachementParDefaut() : null);
  return {
    scope: portee, target_id: cibleId, version: ligne ? ligne.version : 0, data: ligne ? ligne.donnees : {}, alignment: al,
    can_undo: Boolean(ligne && ligne.version_parent !== null && ligne.version_parent !== undefined),
    can_redo: Boolean(ligne && (ligne.pile_retablir || []).length),
  };
}

/** Lecture d'une fiche → { fiche } ou { erreur } (cible hors de l'étude). */
export function lireFiche({ historique, portee, cibleId, niveauxEtude = null, batimentsEtude = null }) {
  const e = controlerCible(portee, cibleId, { niveauxEtude, batimentsEtude });
  return e || { fiche: vueFiche(portee, cibleId, ficheCourante(historique)) };
}

/**
 * Contrôle d'une saisie { value, status } (_check_value de Profero Plan) → { valeur } ou { erreur }.
 * Valeur absente = inconnue ; statut par défaut : KNOWN si une valeur est donnée, sinon UNKNOWN.
 */
export function verifierValeur(cle, entree) {
  if (!estChamp(cle)) return erreur("UNKNOWN_FIELD", `Champ inconnu : ${cle}.`);
  const f = FIELDS[cle];
  const e = entree || {};
  const v = nul(e.value);
  const st = nul(e.status);
  if (st !== null && !STATUSES.includes(st)) return erreur("BAD_STATUS", `${f.label} : statut inconnu.`);
  if (v !== null) {
    const ok = (f.kind === "number" && typeof v === "number" && Number.isFinite(v))
      || (f.kind === "bool" && typeof v === "boolean")
      || (f.kind === "text" && typeof v === "string" && [...v].length <= 2000)
      || (f.kind === "enum" && f.options.includes(v))
      || (f.kind === "multi" && Array.isArray(v) && v.every((x) => f.options.includes(x)));
    if (!ok) return erreur("BAD_VALUE", `${f.label} : valeur invalide.`);
  }
  return { valeur: { value: v, status: st || (v !== null ? "KNOWN" : "UNKNOWN") } };
}

/**
 * Enregistrement progressif (champs fournis seulement) → { ligne } (version suivante à ajouter) ou { erreur }.
 * Tout ou rien : une seule saisie refusée et rien n'est enregistré.
 * `data` : { cle: { value, status } } ; `alignment` : demande de rattachement (niveau seulement), ou null.
 */
export function preparerEnregistrement({ historique, portee, cibleId, versionBase, data = null, alignment = null,
  niveauxEtude = null, batimentsEtude = null }) {
  const e = controlerCible(portee, cibleId, { niveauxEtude, batimentsEtude });
  if (e) return e;
  const cur = ficheCourante(historique);
  if ((cur ? cur.version : 0) !== versionBase) {
    return erreur("VERSION_CONFLICT", "La fiche a été modifiée entre-temps : rechargez (rien n'a été écrasé).", 409);
  }
  const donnees = { ...(cur ? cur.donnees : {}) };
  for (const [k, entree] of Object.entries(data || {})) {
    const f = estChamp(k) ? FIELDS[k] : null;
    if (f && f.scope !== portee) {
      return erreur("BAD_SCOPE", `${f.label} se renseigne au niveau ${f.scope === "BUILDING" ? "du bâtiment" : "du niveau"}.`);
    }
    const r = verifierValeur(k, entree || {});
    if (r.erreur) return r;
    donnees[k] = r.valeur;
  }
  let al = cur && pyVrai(cur.rattachement) ? cur.rattachement : (portee === "LEVEL" ? rattachementParDefaut() : null);
  if (alignment !== null && alignment !== undefined) {
    if (portee !== "LEVEL") return erreur("BAD_SCOPE", "Le rattachement spatial concerne un niveau.");
    const r = appliquerRattachement(al, alignment, { cibleId, niveauxEtude });
    if (r.erreur) return r;
    al = r.rattachement;
  }
  return { ligne: { version: (cur ? cur.version : 0) + 1, version_parent: cur ? cur.version : 0, // 0 = fiche vide
    pile_retablir: [], origine: "SAVE", donnees, rattachement: al } };
}

/** Annuler (redo = false) ou rétablir (redo = true) → { ligne } ou { erreur }. */
export function preparerAnnulerRetablir({ historique, portee, cibleId, versionBase, redo, niveauxEtude = null, batimentsEtude = null }) {
  const e = controlerCible(portee, cibleId, { niveauxEtude, batimentsEtude });
  if (e) return e;
  const cur = ficheCourante(historique);
  if (!cur || cur.version !== versionBase) return erreur("VERSION_CONFLICT", "La fiche a été modifiée entre-temps : rechargez.", 409);
  const pile = cur.pile_retablir || [];
  if (redo) {
    if (!pile.length) return erreur("NOTHING_TO_REDO", "Rien à rétablir.");
    const src = versionNo(historique, pile[pile.length - 1]);
    if (!src) return erreur("NOT_FOUND", "Version de fiche introuvable.", 404);
    return { ligne: { version: cur.version + 1, version_parent: cur.version, pile_retablir: pile.slice(0, -1), origine: "REDO",
      donnees: src.donnees, rattachement: src.rattachement } };
  }
  if (cur.version_parent === null || cur.version_parent === undefined) return erreur("NOTHING_TO_UNDO", "Rien à annuler.");
  let donnees;
  let al;
  let grand;
  if (cur.version_parent === 0) { // retour à la fiche vide (état initial « non renseigné »)
    donnees = {};
    al = portee === "LEVEL" ? rattachementParDefaut() : null;
    grand = null;
  } else {
    const par = versionNo(historique, cur.version_parent);
    if (!par) return erreur("NOT_FOUND", "Version de fiche introuvable.", 404);
    donnees = par.donnees;
    al = par.rattachement;
    grand = par.version_parent;
  }
  return { ligne: { version: cur.version + 1, version_parent: nul(grand), pile_retablir: [...pile, cur.version], origine: "UNDO",
    donnees, rattachement: al } };
}

export const preparerAnnulation = (p) => preparerAnnulerRetablir({ ...p, redo: false });
export const preparerRetablissement = (p) => preparerAnnulerRetablir({ ...p, redo: true });

/**
 * Arguments de enregistrerFicheReleve (reglagesDonnees.js) pour une ligne préparée.
 * `etudeId` : étude ; la version écrite est versionBase + 1 (verrou optimiste en base).
 */
export const argumentsEnregistrement = ({ etudeId, portee, cibleId, ligne }) => ({
  etudeId, portee, cibleId, versionBase: ligne.version - 1, origine: ligne.origine, donnees: ligne.donnees,
  rattachement: ligne.rattachement, pileRetablir: ligne.pile_retablir, versionParent: ligne.version_parent,
});
