// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — étude de découpe d'un bien (avant l'achat) et reprise de la
// visite terrain (projet docs/projets/visite-terrain-plan-decoupe.md, tâche 5).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade navigateur : repriseVisite.js. Couvert par
// scripts/verif-plan-reprise-visite.mjs.
//
// Ce que la visite terrain d'un bien apporte à une étude :
//   - la fiche de relevé du BÂTIMENT (rubriques A–F, portée BUILDING) et les
//     réponses « tous niveaux » (portée LEVEL), au format exact des fiches de
//     Profero Plan (fichesProferoPlan, tâche 1) ;
//   - les niveaux du relevé laser (libellé, ordre, hauteur sous plafond
//     SEULEMENT si elle a été mesurée — sinon vide = inconnue) ;
//   - le DXF iMapper de chaque niveau, proposé à l'import existant.
//
// RÈGLE : on ne remplace jamais une donnée déjà saisie dans l'étude. Un champ
// de fiche n'est repris que s'il est vide dans l'étude (absent, ou inconnu
// sans valeur) ; un niveau existant (même libellé) n'est pas recréé et seule
// sa hauteur VIDE peut être complétée par une hauteur MESURÉE ; un niveau qui
// a déjà un plan ne se voit pas proposer le DXF de la visite.
// ─────────────────────────────────────────────────────────────────────────────

import { normaliserReleveTechnique, fichesProferoPlan, NIVEAU_TOUS } from "../../Invest/releveTechniqueVisite.mjs";
import { normaliserReleveLaser, cheminReleveDuBien, HSP_MESUREE } from "../../Invest/releveLaserVisite.mjs";
import { validerNiveau, metresVersSaisie } from "../ecrans/saisieNiveau.mjs";
import { FIELDS, estChamp } from "../releve/catalogue.mjs";

/** Message affiché tant que la colonne division_etudes.invest_bien_id n'existe pas en base. */
export const MSG_BASE_A_METTRE_A_JOUR = "Étude avant achat : en attente de mise à jour de la base";

/** Libellé du bâtiment créé par la reprise quand l'étude n'en a aucun. */
export const LIBELLE_BATIMENT_REPRISE = "Bâtiment principal";

const estObjet = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const texte = (v) => (v === null || v === undefined ? "" : String(v).trim());
const sansAccents = (s) => texte(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * La requête a-t-elle échoué parce que la colonne invest_bien_id n'existe pas
 * encore (migration non appliquée) ? PostgreSQL : 42703 (colonne inconnue) ;
 * PostgREST : PGRST204 (colonne absente du cache du schéma).
 */
export function colonneBienAbsente({ code = null, erreur = null } = {}) {
  if (code === "42703" || code === "PGRST204") return true;
  const m = texte(erreur);
  return /invest_bien_id/.test(m) && /does not exist|could not find|n'existe pas|schema cache/i.test(m);
}

// ── Biens ────────────────────────────────────────────────────────────────────

/** Adresse d'un bien sur une ligne (« 12 rue X, 75011 Paris »), "" si inconnue. */
export function adresseBien(bien) {
  const ville = [texte(bien?.code_postal), texte(bien?.ville)].filter(Boolean).join(" ");
  return [texte(bien?.adresse), ville].filter(Boolean).join(", ");
}

/** Libellé court d'un bien : sa référence, sinon son adresse. */
export function libelleBien(bien) {
  return texte(bien?.reference_interne) || adresseBien(bien) || "Bien sans référence";
}

/** Nom proposé pour une nouvelle étude d'un bien : « Découpe — <référence> ». */
export function nomEtudeBien(bien) {
  return `Découpe — ${libelleBien(bien)}`;
}

/** Biens non archivés correspondant à la recherche (référence, adresse, ville), triés par libellé. */
export function filtrerBiens(biens, recherche = "", max = 50) {
  const mots = sansAccents(recherche).split(/\s+/).filter(Boolean);
  return (Array.isArray(biens) ? biens : [])
    .filter((b) => b && b.id && !b.archive_le)
    .filter((b) => {
      if (!mots.length) return true;
      const t = sansAccents([b.reference_interne, b.adresse, b.code_postal, b.ville].map(texte).join(" "));
      return mots.every((m) => t.includes(m));
    })
    .sort((a, b) => libelleBien(a).localeCompare(libelleBien(b), "fr"))
    .slice(0, max);
}

/** Études de deux listes (chantier + bien de son opération), sans doublon, les plus récentes d'abord. */
export function fusionnerEtudes(...listes) {
  const vus = new Map();
  for (const l of listes) for (const e of Array.isArray(l) ? l : []) if (e?.id && !vus.has(e.id)) vus.set(e.id, e);
  return [...vus.values()].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
}

// ── Visite du bien ───────────────────────────────────────────────────────────

/** Visite terrain lue dans invest_biens.visite_data → { releveTechnique, releveLaser } propres (absente = vide). */
export function visiteDuBien(bien) {
  const mv = estObjet(bien?.visite_data) && estObjet(bien.visite_data.mode_visite_terrain) ? bien.visite_data.mode_visite_terrain : {};
  return { releveTechnique: normaliserReleveTechnique(mv.releve_technique), releveLaser: normaliserReleveLaser(mv.releve_laser) };
}

/** Un champ de fiche est-il vide dans l'étude ? (absent, ou inconnu sans valeur) */
export function champVide(entree) {
  if (!estObjet(entree)) return true;
  const v = entree.value === undefined ? null : entree.value;
  return v === null && (entree.status === undefined || entree.status === null || entree.status === "UNKNOWN");
}

/**
 * Champs de la visite à reprendre dans une fiche de l'étude, sans rien écraser.
 * `donneesEtude` : `donnees` de la fiche en vigueur ({ code: { value, status } }) ;
 * `donneesVisite` : fiche de la visite (même forme) ; `portee` : BUILDING ou LEVEL.
 * → { data (à passer à enregistrerFiche ; vide = rien à écrire), repris: [code], conserves: [code] }.
 * `conserves` : champs renseignés des deux côtés — la saisie de l'étude est gardée.
 */
export function completerFiche(donneesEtude, donneesVisite, portee) {
  const etude = estObjet(donneesEtude) ? donneesEtude : {};
  const data = {};
  const repris = [];
  const conserves = [];
  for (const [code, entree] of Object.entries(estObjet(donneesVisite) ? donneesVisite : {})) {
    if (!estChamp(code) || FIELDS[code].scope !== portee || champVide(entree)) continue;
    if (champVide(etude[code])) {
      data[code] = { value: entree.value === undefined ? null : entree.value, status: entree.status || "KNOWN" };
      repris.push(code);
    } else conserves.push(code);
  }
  return { data, repris, conserves };
}

const cleLibelle = (l) => sansAccents(l).replace(/\s+/g, "");

/**
 * Niveaux de la visite rapprochés des niveaux de l'étude (même bâtiment), par libellé.
 * `niveauxEtude` : lignes division_niveaux du bâtiment ; `plansParNiveau` : { niveau_id: version courante }.
 * → [{ cle, libelle, ordre, hspM (mesurée ou null), dxf ({ chemin, nom } ou null), pdf (PDF iMapper, { chemin, nom } ou null),
 *      action: "creer" | "existant", niveauId (existant), completerHsp (bool),
 *      formulaire (pour validerNiveau, si créé), importPropose (bool) }]
 */
export function rapprocherNiveaux(releveLaser, niveauxEtude = [], plansParNiveau = {}, bienId = null) {
  const visite = normaliserReleveLaser(releveLaser).niveaux;
  const existants = (Array.isArray(niveauxEtude) ? niveauxEtude : []).filter((n) => n && n.id);
  const pris = new Set();
  return visite.map((n, i) => {
    const libelle = texte(n.libelle) || `Niveau ${i + 1}`;
    const hspM = n.hsp_statut === HSP_MESUREE && Number(n.hsp_m) > 0 ? n.hsp_m : null; // inconnu reste inconnu
    const dxf = n.fichiers?.dxf && (!bienId || cheminReleveDuBien(bienId, n.fichiers.dxf.chemin)) ? n.fichiers.dxf : null;
    const pdf = dxf && n.fichiers?.pdf && (!bienId || cheminReleveDuBien(bienId, n.fichiers.pdf.chemin)) ? n.fichiers.pdf : null;
    const ex = existants.find((e) => !pris.has(e.id) && cleLibelle(e.libelle) === cleLibelle(libelle));
    if (ex) {
      pris.add(ex.id);
      const sansHsp = ex.hsp_m === null || ex.hsp_m === undefined;
      return { cle: n.id, libelle, ordre: n.ordre, hspM, dxf, pdf, action: "existant", niveauId: ex.id,
        completerHsp: sansHsp && hspM !== null, formulaire: null, importPropose: !!dxf && !plansParNiveau?.[ex.id] };
    }
    return { cle: n.id, libelle, ordre: n.ordre, hspM, dxf, pdf, action: "creer", niveauId: null, completerHsp: false,
      formulaire: { libelle, altitude: "", epaisseur: "", hsp: hspM === null ? "" : metresVersSaisie(hspM) }, importPropose: !!dxf };
  });
}

/** Valeurs de création d'un niveau (validerNiveau de Profero Plan) → { ok, erreurs, valeurs }. */
export const valeursNiveau = (formulaire) => validerNiveau(formulaire);

/**
 * Aperçu de la reprise (rien n'est écrit) :
 * { batiment: { id, creer }, ficheBatiment: completerFiche…, niveaux: rapprocherNiveaux…,
 *   ficheNiveauTous (réponses « tous niveaux » de la visite), vide (rien à reprendre) }.
 * `batiments` : bâtiments de l'étude ; la reprise vise le premier (créé s'il n'y en a aucun).
 * `ficheBatimentEtude` : `donnees` de la fiche BUILDING en vigueur de ce bâtiment ({} si aucune).
 */
export function apercuReprise({ bien, batiments = [], niveaux = [], ficheBatimentEtude = {}, plansParNiveau = {} }) {
  const { releveTechnique, releveLaser } = visiteDuBien(bien);
  const fiches = fichesProferoPlan(releveTechnique, NIVEAU_TOUS);
  const bat = (Array.isArray(batiments) ? batiments : [])[0] || null;
  const niveauxBat = bat ? (niveaux || []).filter((n) => n.batiment_id === bat.id) : [];
  const ficheBatiment = completerFiche(ficheBatimentEtude, fiches.batiment, "BUILDING");
  const rapproches = rapprocherNiveaux(releveLaser, niveauxBat, plansParNiveau, bien?.id || null);
  const vide = !ficheBatiment.repris.length && !rapproches.length && !Object.keys(fiches.niveau).length;
  return {
    batiment: { id: bat?.id || null, creer: bat ? null : LIBELLE_BATIMENT_REPRISE },
    ficheBatiment, niveaux: rapproches, ficheNiveauTous: fiches.niveau, vide,
  };
}

const pl = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
const libellesChamps = (codes) => codes.map((c) => FIELDS[c]?.label || c).join(", ");

/**
 * Résumé lisible de ce qui a été repris (après la reprise) — lignes de texte.
 * `bilan` : { batimentCree, ficheBatiment: { repris, conserves }, niveauxCrees: [libelle],
 *   niveauxExistants: [libelle], hspCompletees: [libelle], fichesNiveaux: { repris: n, conserves: n },
 *   dxfProposes: n, erreurs: [texte] }
 */
export function resumeReprise(bilan) {
  const b = bilan || {};
  const l = [];
  if (b.batimentCree) l.push(`Bâtiment « ${b.batimentCree} » créé (l'étude n'en avait aucun).`);
  const fb = b.ficheBatiment || { repris: [], conserves: [] };
  l.push(fb.repris.length
    ? `Fiche du bâtiment : ${pl(fb.repris.length, "réponse")} reprise${fb.repris.length > 1 ? "s" : ""} (${libellesChamps(fb.repris)}).`
    : "Fiche du bâtiment : aucune réponse à reprendre.");
  if (fb.conserves.length) l.push(`Déjà saisi dans l'étude, conservé tel quel : ${libellesChamps(fb.conserves)}.`);
  if ((b.niveauxCrees || []).length) l.push(`Niveaux créés : ${b.niveauxCrees.join(", ")}.`);
  if ((b.niveauxExistants || []).length) l.push(`Niveaux déjà présents, non recréés : ${b.niveauxExistants.join(", ")}.`);
  if ((b.hspCompletees || []).length) l.push(`Hauteur sous plafond mesurée reprise pour : ${b.hspCompletees.join(", ")}.`);
  if ((b.niveauxSansHsp || []).length) l.push(`Hauteur sous plafond non mesurée (laissée inconnue) : ${b.niveauxSansHsp.join(", ")}.`);
  const fn = b.fichesNiveaux || { repris: 0, conserves: 0 };
  if (fn.repris || fn.conserves) l.push(`Fiches des niveaux : ${pl(fn.repris, "réponse")} « tous niveaux » reprise${fn.repris > 1 ? "s" : ""}${fn.conserves ? `, ${fn.conserves} déjà saisie${fn.conserves > 1 ? "s" : ""} conservée${fn.conserves > 1 ? "s" : ""}` : ""}.`);
  if (b.dxfProposes) l.push(`${pl(b.dxfProposes, "plan")} de la visite à importer : bouton « Importer le plan de la visite » ci-dessous.`);
  for (const e of b.erreurs || []) l.push(`Non repris : ${e}`);
  return l;
}
