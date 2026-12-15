// src/Invest/crm/preparationLancement.mjs — tableau « Préparation du lancement » du portail client
// (projet lancement-portail-client, tâche 2). Vue BUREAU seulement : jamais affichée au client.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Façade front : ./preparationLancement.js.
//
// Aucun recalcul : le tableau met en forme les résultats de pretPortailListe() (pretPortail.mjs), c'est-à-dire
// EXACTEMENT ce que la pastille de la fiche client affiche (même module, même chargement :
// pretPortailChargement.js). La synthèse est celle de synthesePretPortail().
//
//   - une ligne par client concerné (dossier ouvert, actif ou en pause) ; les clients « hors lancement » à part ;
//   - une case par point de contrôle (Fait / Manque / À confirmer / Pas encore attendu / Non vérifiable) ;
//   - qui doit agir : la personne nommée par chaque point (le conseiller du dossier ; un administrateur pour
//     la carte du conseiller) ;
//   - tri : les clients les plus proches d'être prêts d'abord (moins de manques, puis moins de points à
//     confirmer, puis nom) ; regroupement possible par conseiller.
import { POINTS_PRET, synthesePretPortail, LIBELLES_ETAT_POINT } from "./pretPortail.mjs";

export { LIBELLES_ETAT_POINT };

export const REGROUPEMENTS = Object.freeze(["aucun", "conseiller"]);
export const SANS_CONSEILLER = "Sans conseiller";

const texte = (v) => (typeof v === "string" ? v.trim() : "");
const comparerNoms = (a, b) => String(a || "").localeCompare(String(b || ""), "fr", { sensitivity: "base" });

/** Personne qui agit, lue dans le « qui » d'un point (« Camille — fiche client… » → « Camille »). */
export function acteurPoint(p) {
  const q = texte(p?.qui);
  if (!q) return null;
  return texte(q.split(" — ")[0]) || null;
}

/** Nom du conseiller de la ligne (regroupement) : le responsable du module, sans libellé générique. */
export function conseillerLigne(r) {
  const nom = texte(r?.responsable);
  return !nom || nom === "le conseiller du dossier" ? SANS_CONSEILLER : nom;
}

/**
 * Une ligne du tableau à partir du résultat de pretPourPortail (jamais recalculé).
 * @returns { clientId, nom, conseiller, etat, titre, manquants, aConfirmer, acteurs, cases: [{ cle, libelle, etat, texte, detail, qui }] }
 */
export function lignePreparation(r) {
  const cases = POINTS_PRET.map(({ cle, libelle }) => {
    const p = (r?.points || []).find((x) => x && x.cle === cle);
    // Point absent du résultat : « Non vérifiable », jamais « Fait ».
    const etat = p && Object.prototype.hasOwnProperty.call(LIBELLES_ETAT_POINT, p.etat) ? p.etat : "illisible";
    return { cle, libelle, etat, texte: LIBELLES_ETAT_POINT[etat], detail: p?.detail || "Point non vérifié.", qui: etat === "ok" || etat === "sans_objet" ? null : (p?.qui || null) };
  });
  const acteurs = [...new Set(cases.filter((c) => c.etat === "manque" || c.etat === "a_confirmer").map(acteurPoint).filter(Boolean))];
  return {
    clientId: r?.clientId ?? null, nom: r?.nom || "Client sans nom", conseiller: conseillerLigne(r), etat: r?.etat, titre: r?.titre,
    manquants: Number(r?.manquants) || 0, aConfirmer: Number(r?.aConfirmer) || 0, acteurs, cases,
  };
}

/** Les plus proches d'être prêts d'abord : moins de manques, puis moins de points à confirmer, puis nom. */
export function trierPreparation(lignes = []) {
  return [...(Array.isArray(lignes) ? lignes : [])].filter(Boolean)
    .sort((a, b) => a.manquants - b.manquants || a.aConfirmer - b.aConfirmer || comparerNoms(a.nom, b.nom));
}

/** Regroupement par conseiller (ordre alphabétique, « Sans conseiller » en dernier), lignes triées dans chaque groupe. */
export function regrouperParConseiller(lignes = []) {
  const m = new Map();
  for (const l of trierPreparation(lignes)) { if (!m.has(l.conseiller)) m.set(l.conseiller, []); m.get(l.conseiller).push(l); }
  return [...m.entries()]
    .sort(([a], [b]) => (a === SANS_CONSEILLER) - (b === SANS_CONSEILLER) || comparerNoms(a, b))
    .map(([conseiller, ls]) => ({ conseiller, lignes: ls, total: ls.length, prets: ls.filter((l) => l.etat === "pret").length, manquants: ls.reduce((s, l) => s + l.manquants, 0) }));
}

/**
 * Le tableau complet.
 * @param resultats  sortie de pretPortailListe()
 * @param options.regroupement  « aucun » | « conseiller »
 * @param options.filtreConseiller  fonction (nomConseiller) => booléen, pour « Mes clients » ; la synthèse reste celle de tous
 * @returns { synthese, lignes, groupes, horsLancement: [{ clientId, nom }], affiches }
 */
export function preparationLancement(resultats = [], { regroupement = "aucun", filtreConseiller = null } = {}) {
  const liste = (Array.isArray(resultats) ? resultats : []).filter(Boolean);
  const synthese = synthesePretPortail(liste);
  const toutes = liste.filter((r) => r.etat !== "hors_lancement").map(lignePreparation);
  const lignes = trierPreparation(typeof filtreConseiller === "function" ? toutes.filter((l) => filtreConseiller(l.conseiller)) : toutes);
  const horsLancement = liste.filter((r) => r.etat === "hors_lancement").map((r) => ({ clientId: r.clientId ?? null, nom: r.nom || "Client sans nom" }))
    .sort((a, b) => comparerNoms(a.nom, b.nom));
  return { synthese, lignes, groupes: regroupement === "conseiller" ? regrouperParConseiller(lignes) : null, horsLancement, affiches: lignes.length };
}

/**
 * État de l'écran : chargement, erreur, vide, pret. Une erreur n'est jamais « aucun client » ;
 * « vide » = lecture réussie, mais aucun client avec un dossier en cours.
 */
export function etatTableau({ chargement = false, erreur = null, resultats = null } = {}) {
  if (erreur) return "erreur";
  if (chargement || !Array.isArray(resultats)) return "chargement";
  return resultats.some((r) => r && r.etat !== "hors_lancement") ? "pret" : "vide";
}
