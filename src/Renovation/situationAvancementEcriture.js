// ─────────────────────────────────────────────────────────────────────────────
// situationAvancementEcriture — LECTURES et ÉCRITURES (navigateur) des
// situations enregistrées du tableau d'avancement (tâche 3b ;
// docs/projets/tableau-avancement-situations.md, étape 3).
//
// Aucun calcul ici : ce qu'il faut écrire, et dans quel ordre, vient du module
// pur validationSituation.mjs. Droits : policies « bureau » de la tâche 3a-bis
// (lecture, création ; modification de situations_avancement ; lignes et cases
// figées en création seulement). Aucune fonction serveur.
//
// VALIDER, DANS CET ORDRE (chaque envoi est une seule requête, donc tout ou
// rien pour ce qu'elle contient) :
//   1. brouillon de la date : réutilisé, ou créé (version 1) ;
//   2. lignes figées manquantes (une requête), puis cases figées manquantes
//      (une requête) — sur le brouillon, qui reste un brouillon ;
//   3. relecture complète du brouillon : chaque ligne et chaque case doit
//      redonner exactement le tableau affiché (comparerFigees), sinon arrêt ;
//   4. version corrigée seulement : l'ancienne version reçoit remplacee_par_id ;
//   5. DERNIÈRE étape : le brouillon passe « validée » (date, auteur, total à
//      provisionner, situation précédente).
// Si une étape échoue, la situation n'apparaît PAS validée : un brouillon
// s'affiche recalculé, ses lignes déjà écrites sont ignorées. Après l'étape 4
// sans l'étape 5, l'ancienne version reste la version courante (une version
// n'est remplacée que par une version VALIDÉE, voir versionCourante). Un
// nouveau clic sur « Valider » reprend où l'on s'était arrêté, sans rien
// écrire deux fois ; si ce qui est déjà écrit ne correspond plus au tableau,
// il s'arrête et le dit.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { lireToutParTranches } from "./lectureParTranches";
import {
  figerSituation, reconstruireSituation, comparerFigees, figeeDepuisBase, planLignes, planValeurs, messageConflits,
  champsValidation, nouveauBrouillon, nouvelleVersionCorrigee, brouillonDeLaDate, versionCourante, STATUT_SITUATION,
} from "./validationSituation.js";

export const COLONNES_VERSION = "id, date_situation, version, statut, corrige_situation_id, remplacee_par_id, situation_precedente_id, valide_le, valide_par, total_a_provisionner, total_a_provisionner_etat, commentaire, cree_le, cree_par";
const COLONNES_LIGNE = "id, situation_id, bloc, nature, cle_ligne, ordre, groupe_cle, groupe_nom, chantier_id, chantier_nom, progbat_quote_id, avenant, devis_libelle, libelle, base_libelle, date_fin";
const COLONNES_VALEUR = "id, ligne_id, colonne, valeur, valeur_texte, etat, code, motif, source, forcee, forcage_motif";
const dateFr = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}/${y}`; };

const verifier = (res, quoi) => {
  if (res?.error) throw new Error(`${quoi} : ${res.error.message}`);
  return res.data;
};

/** Toutes les versions de situation (quelques lignes par date). */
export async function chargerVersionsSituations() {
  const res = await lireToutParTranches((a, b) => supabase.from("situations_avancement").select(COLONNES_VERSION).order("date_situation").order("version").range(a, b));
  return verifier(res, "Lecture des situations enregistrées") || [];
}

/** Lignes et cases figées d'une version. */
export async function chargerSituationFigee(situationId) {
  const lignes = verifier(await lireToutParTranches((a, b) => supabase.from("situations_avancement_lignes").select(COLONNES_LIGNE)
    .eq("situation_id", situationId).order("ordre").order("id").range(a, b)), "Lecture des lignes figées") || [];
  const valeurs = [];
  const ids = lignes.map((l) => l.id);
  for (let i = 0; i < ids.length; i += 100) {
    const lot = ids.slice(i, i + 100);
    const res = await lireToutParTranches((a, b) => supabase.from("situations_avancement_valeurs").select(COLONNES_VALEUR).in("ligne_id", lot).order("id").range(a, b));
    valeurs.push(...(verifier(res, "Lecture des cases figées") || []));
  }
  return { lignes, valeurs };
}

/** Adresse e-mail de l'utilisateur connecté (auteur de la validation). */
async function emailConnecte() {
  const { data, error } = await supabase.auth.getUser();
  const email = data?.user?.email;
  if (error || !email) throw new Error("Utilisateur connecté inconnu : reconnectez-vous puis recommencez.");
  return email;
}

/**
 * Valide la situation affichée.
 * @param {string} date        date de la situation
 * @param {Object} situation   tableau affiché (sortie de calculerSituationAvancement)
 * @param {string} precedenteId version qui a servi de colonne D (ou null)
 * → la version validée
 */
export async function validerSituation({ date, situation, precedenteId = null }) {
  const figee = figerSituation(situation); // refuse une case impossible à enregistrer, avant toute écriture
  const auteur = await emailConnecte();
  const versions = await chargerVersionsSituations();

  // 1. Brouillon de la date
  let brouillon = brouillonDeLaDate(versions, date);
  if (!brouillon) {
    if (versionCourante(versions, date)) throw new Error(`La situation du ${dateFr(date)} est déjà validée : pour la changer, créez une version corrigée.`);
    brouillon = verifier(await supabase.from("situations_avancement").insert(nouveauBrouillon(date, versions, auteur)).select(COLONNES_VERSION).single(), "Création du brouillon");
  }

  // 2. Lignes puis cases figées manquantes (reprise d'une validation interrompue)
  const deja = await chargerSituationFigee(brouillon.id);
  const pl = planLignes(figee, deja.lignes, brouillon.id);
  if (pl.conflits.length) throw new Error(messageConflits(pl.conflits));
  let lignes = deja.lignes;
  if (pl.aInserer.length) {
    const ajoutees = verifier(await supabase.from("situations_avancement_lignes").insert(pl.aInserer).select(COLONNES_LIGNE), "Enregistrement des lignes");
    lignes = [...lignes, ...(ajoutees || [])];
  }
  const pv = planValeurs(figee, lignes, deja.valeurs);
  if (pv.conflits.length) throw new Error(messageConflits(pv.conflits));
  if (pv.aInserer.length) {
    verifier(await supabase.from("situations_avancement_valeurs").insert(pv.aInserer).select("id"), "Enregistrement des valeurs");
  }

  // 3. Relecture complète : ce qui est enregistré redonne exactement le tableau affiché
  const relu = await chargerSituationFigee(brouillon.id);
  const ecart = comparerFigees(figee, figeeDepuisBase({ version: { ...brouillon, ...figee.total }, ...relu }));
  if (!ecart.identiques) throw new Error(`Validation arrêtée : la relecture ne redonne pas le tableau affiché (${ecart.differences.slice(0, 3).join(" ; ")}). La situation reste un brouillon.`);
  const rejoue = comparerFigees(figee, figerSituation(reconstruireSituation({ version: brouillon, ...relu })));
  if (!rejoue.identiques) throw new Error(`Validation arrêtée : le tableau relu diffère du tableau affiché (${rejoue.differences.slice(0, 3).join(" ; ")}). La situation reste un brouillon.`);

  // 4. Version corrigée : l'ancienne est marquée remplacée (avant la validation, index « une version courante par date »)
  if (brouillon.corrige_situation_id) {
    const ancienne = versions.find((v) => String(v.id) === String(brouillon.corrige_situation_id));
    if (!ancienne || ancienne.statut !== STATUT_SITUATION.VALIDEE) throw new Error("Validation arrêtée : la version corrigée ne correspond à aucune version validée.");
    if (ancienne.remplacee_par_id == null) {
      const maj = verifier(await supabase.from("situations_avancement").update({ remplacee_par_id: brouillon.id, modifie_le: new Date().toISOString() })
        .eq("id", ancienne.id).eq("statut", STATUT_SITUATION.VALIDEE).is("remplacee_par_id", null).select("id"), "Remplacement de l'ancienne version");
      if (!maj?.length) throw new Error("Validation arrêtée : l'ancienne version n'a pas pu être marquée remplacée (déjà remplacée ?). Rechargez la page.");
    } else if (String(ancienne.remplacee_par_id) !== String(brouillon.id)) {
      throw new Error("Validation arrêtée : l'ancienne version est déjà remplacée par une autre version. Rechargez la page.");
    }
  }

  // 5. Dernière étape : le brouillon devient la situation validée
  const champs = champsValidation({ figee, auteur, maintenant: new Date().toISOString(), precedenteId });
  const valides = verifier(await supabase.from("situations_avancement").update(champs)
    .eq("id", brouillon.id).eq("statut", STATUT_SITUATION.BROUILLON).select(COLONNES_VERSION), "Validation");
  if (!valides?.length) throw new Error("Validation non enregistrée : le brouillon n'existe plus ou a déjà été validé. Rechargez la page.");
  return valides[0];
}

/** Crée une version corrigée (brouillon recalculé) d'une version validée courante. */
export async function creerVersionCorrigee(versionValidee) {
  const auteur = await emailConnecte();
  const versions = await chargerVersionsSituations();
  const fraiche = versions.find((v) => String(v.id) === String(versionValidee?.id));
  const ligne = nouvelleVersionCorrigee(fraiche, versions, auteur);
  return verifier(await supabase.from("situations_avancement").insert(ligne).select(COLONNES_VERSION).single(), "Création de la version corrigée");
}
