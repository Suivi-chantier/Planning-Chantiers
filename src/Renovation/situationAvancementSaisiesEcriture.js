// ─────────────────────────────────────────────────────────────────────────────
// situationAvancementSaisiesEcriture — LECTURES et ÉCRITURES (navigateur) des
// saisies à la main du tableau d'avancement : valeurs forcées, lignes saisies
// à la main, chantiers en litige (tâche 3c ;
// docs/projets/tableau-avancement-situations.md, étape 3).
//
// Aucun calcul ici : ce qu'il faut écrire vient du module pur
// situationAvancementSaisies.mjs. Droits : policies « bureau » de la tâche
// 3a-bis (valeurs forcées, lignes manuelles et litiges : lecture, création,
// modification, suppression pour tout collaborateur non ouvrier). Aucune
// fonction serveur, aucun changement de droits.
//
// UNE SITUATION VALIDÉE N'EST JAMAIS MODIFIÉE : avant chaque écriture d'une
// valeur forcée ou d'une ligne manuelle, la version est RELUE et doit être un
// brouillon ; sinon l'écriture est refusée (passer par une version corrigée).
// Les valeurs d'une situation validée sont de toute façon figées dans ses
// propres cases (situations_avancement_valeurs), que ces tables ne touchent
// pas.
//
// Version corrigée : ses valeurs forcées et lignes manuelles sont recopiées
// depuis la version corrigée (saisiesPourVersionCorrigee), juste après sa
// création.
// ─────────────────────────────────────────────────────────────────────────────
import { supabase } from "../supabase";
import { lireToutParTranches } from "./lectureParTranches";
import { preparerForcage, preparerLitige, preparerLevee, saisiesPourVersionCorrigee, lignesManuellesAReprendre } from "./situationAvancementSaisies.js";
import { nouveauBrouillon, brouillonDeLaDate, versionCourante, STATUT_SITUATION } from "./validationSituation.js";
import { chargerVersionsSituations, creerVersionCorrigee, COLONNES_VERSION } from "./situationAvancementEcriture.js";

const COLONNES_FORCAGE = "id, situation_id, cle_ligne, colonne, valeur, valeur_texte, motif, auteur, cree_le";
const COLONNES_MANUELLE = "id, situation_id, operation_id, groupe_libelle, litige, ordre, col_a_devis, col_b_nom_chantier, col_c_montant_ht, col_d_avancement_precedent, col_e_avancement, col_f_total_ht_avancement, col_g_pct_avancement_reel, col_h_pct_avancement_mensuel, col_i_total_ht_avancement_mensuel, col_j_pct_avancement_reel_mensuel, col_k_heures_reelles, col_l_heures_prevues, col_m_heures_prevues_avant_modif, col_n_ratio_heures, col_o_pct_facture, col_p_pct_a_provisionner, col_q_ca_ht_a_provisionner, col_r_pct_acompte, commentaire, auteur, cree_le, modifie_le";
const COLONNES_LITIGE = "id, chantier_id, du, au, motif, auteur, cree_le, modifie_le";
const dateFr = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split("-"); return `${d}/${m}/${y}`; };

const verifier = (res, quoi) => {
  if (res?.error) throw new Error(`${quoi} : ${res.error.message}`);
  return res.data;
};

async function emailConnecte() {
  const { data, error } = await supabase.auth.getUser();
  const email = data?.user?.email;
  if (error || !email) throw new Error("Utilisateur connecté inconnu : reconnectez-vous puis recommencez.");
  return email;
}

/** Valeurs forcées et lignes manuelles d'une version. */
export async function chargerSaisiesSituation(situationId) {
  const [f, m] = await Promise.all([
    lireToutParTranches((a, b) => supabase.from("situations_avancement_forcages").select(COLONNES_FORCAGE).eq("situation_id", situationId).order("id").range(a, b)),
    lireToutParTranches((a, b) => supabase.from("situations_avancement_lignes_manuelles").select(COLONNES_MANUELLE).eq("situation_id", situationId).order("id").range(a, b)),
  ]);
  return { forcages: verifier(f, "Lecture des valeurs forcées") || [], lignesManuelles: verifier(m, "Lecture des lignes saisies à la main") || [] };
}

/** Tous les litiges (en cours et levés). */
export async function chargerLitiges() {
  const res = await lireToutParTranches((a, b) => supabase.from("chantiers_litiges").select(COLONNES_LITIGE).order("id").range(a, b));
  return verifier(res, "Lecture des chantiers en litige") || [];
}

/** Relit la version et refuse si ce n'est plus un brouillon. */
async function brouillonRelu(situationId) {
  const v = verifier(await supabase.from("situations_avancement").select(COLONNES_VERSION).eq("id", situationId).maybeSingle(), "Relecture de la situation");
  if (!v) throw new Error("Situation introuvable : rechargez la page.");
  if (v.statut !== STATUT_SITUATION.BROUILLON) throw new Error(`La situation du ${dateFr(v.date_situation)} (version ${v.version}) est validée : elle ne se modifie plus. Créez une version corrigée.`);
  return v;
}

/**
 * Le brouillon de la date, créé (version 1) s'il n'existe pas encore. Refusé
 * si la date a déjà une situation validée sans correction en préparation.
 */
export async function assurerBrouillon(date) {
  const versions = await chargerVersionsSituations();
  const b = brouillonDeLaDate(versions, date);
  if (b) return b;
  if (versionCourante(versions, date)) throw new Error(`La situation du ${dateFr(date)} est validée : pour la changer, créez d'abord une version corrigée.`);
  const auteur = await emailConnecte();
  return verifier(await supabase.from("situations_avancement").insert(nouveauBrouillon(date, versions, auteur)).select(COLONNES_VERSION).single(), "Création du brouillon");
}

// ── Valeurs forcées ─────────────────────────────────────────────────────────
/** Force une case (remplace un forçage existant de la même case). */
export async function forcerCase({ date, situationId = null, cleLigne, colonne, saisie, motif }) {
  const auteur = await emailConnecte();
  const brouillon = situationId ? await brouillonRelu(situationId) : await assurerBrouillon(date);
  const p = preparerForcage({ situationId: brouillon.id, cleLigne, colonne, saisie, motif, auteur });
  if (!p.ok) throw new Error(`Valeur non forcée : ${p.erreur}.`);
  const existant = verifier(await supabase.from("situations_avancement_forcages").select("id").eq("situation_id", brouillon.id)
    .eq("cle_ligne", p.ligne.cle_ligne).eq("colonne", colonne).maybeSingle(), "Lecture du forçage existant");
  if (existant) {
    verifier(await supabase.from("situations_avancement_forcages").update({ valeur: p.ligne.valeur, valeur_texte: p.ligne.valeur_texte, motif: p.ligne.motif, auteur, cree_le: new Date().toISOString() })
      .eq("id", existant.id).select("id"), "Mise à jour de la valeur forcée");
  } else {
    verifier(await supabase.from("situations_avancement_forcages").insert(p.ligne).select("id"), "Enregistrement de la valeur forcée");
  }
  return brouillon;
}

/** Retire un forçage (la case revient à la valeur calculée). */
export async function retirerForcage({ situationId, forcageId }) {
  await brouillonRelu(situationId);
  const r = verifier(await supabase.from("situations_avancement_forcages").delete().eq("id", forcageId).eq("situation_id", situationId).select("id"), "Retrait de la valeur forcée");
  if (!r?.length) throw new Error("Valeur forcée introuvable : rechargez la page.");
}

// ── Lignes saisies à la main ────────────────────────────────────────────────
/** Ajoute une ligne manuelle (champs préparés par champsLigneManuelle). */
export async function ajouterLigneManuelle({ date, situationId = null, champs }) {
  const auteur = await emailConnecte();
  const brouillon = situationId ? await brouillonRelu(situationId) : await assurerBrouillon(date);
  verifier(await supabase.from("situations_avancement_lignes_manuelles").insert({ ...champs, situation_id: brouillon.id, auteur }).select("id"), "Enregistrement de la ligne saisie à la main");
  return brouillon;
}

/** Modifie une ligne manuelle d'un brouillon. */
export async function modifierLigneManuelle({ situationId, id, champs }) {
  const auteur = await emailConnecte();
  await brouillonRelu(situationId);
  const r = verifier(await supabase.from("situations_avancement_lignes_manuelles").update({ ...champs, auteur, modifie_le: new Date().toISOString() })
    .eq("id", id).eq("situation_id", situationId).select("id"), "Modification de la ligne saisie à la main");
  if (!r?.length) throw new Error("Ligne introuvable : rechargez la page.");
}

/** Supprime une ligne manuelle d'un brouillon, et les valeurs forcées posées dessus. */
export async function supprimerLigneManuelle({ situationId, id }) {
  await brouillonRelu(situationId);
  verifier(await supabase.from("situations_avancement_forcages").delete().eq("situation_id", situationId).eq("cle_ligne", `manuelle:${id}`).select("id"), "Retrait des valeurs forcées de la ligne");
  const r = verifier(await supabase.from("situations_avancement_lignes_manuelles").delete().eq("id", id).eq("situation_id", situationId).select("id"), "Suppression de la ligne saisie à la main");
  if (!r?.length) throw new Error("Ligne introuvable : rechargez la page.");
}

/** Reprend les lignes manuelles de la situation précédente validée (D = son avancement). */
export async function reprendreLignesManuelles({ date, situationId = null, precedente }) {
  const auteur = await emailConnecte();
  const aReprendre = lignesManuellesAReprendre(precedente?.lignes, precedente?.valeurs);
  if (!aReprendre.length) throw new Error("La situation précédente validée n'a aucune ligne saisie à la main.");
  const brouillon = situationId ? await brouillonRelu(situationId) : await assurerBrouillon(date);
  verifier(await supabase.from("situations_avancement_lignes_manuelles").insert(aReprendre.map((l) => ({ ...l, situation_id: brouillon.id, auteur }))).select("id"), "Reprise des lignes saisies à la main");
  return { brouillon, nb: aReprendre.length };
}

// ── Version corrigée ────────────────────────────────────────────────────────
/**
 * Crée la version corrigée (situationAvancementEcriture.creerVersionCorrigee),
 * puis y recopie les valeurs forcées et lignes manuelles de la version
 * corrigée. → { version, copie: { forcages, lignesManuelles }, erreurCopie }
 */
export async function creerVersionCorrigeeAvecSaisies(versionValidee) {
  const version = await creerVersionCorrigee(versionValidee);
  try {
    const auteur = await emailConnecte();
    const source = await chargerSaisiesSituation(versionValidee.id);
    const copie = saisiesPourVersionCorrigee({ ...source, nouvelleSituationId: version.id, auteur, nouvelId: () => crypto.randomUUID() });
    if (copie.lignesManuelles.length) verifier(await supabase.from("situations_avancement_lignes_manuelles").insert(copie.lignesManuelles).select("id"), "Recopie des lignes saisies à la main");
    if (copie.forcages.length) verifier(await supabase.from("situations_avancement_forcages").insert(copie.forcages).select("id"), "Recopie des valeurs forcées");
    return { version, copie: { forcages: copie.forcages.length, lignesManuelles: copie.lignesManuelles.length }, erreurCopie: null };
  } catch (e) {
    return { version, copie: null, erreurCopie: e?.message || String(e) };
  }
}

// ── Litiges ─────────────────────────────────────────────────────────────────
/** Marque un chantier en litige à partir d'une date (motif obligatoire). */
export async function marquerLitige({ chantierId, du, motif }) {
  const auteur = await emailConnecte();
  const litiges = await chargerLitiges();
  const p = preparerLitige({ chantierId, du, motif, auteur, litiges });
  if (!p.ok) throw new Error(`Litige non enregistré : ${p.erreur}.`);
  return verifier(await supabase.from("chantiers_litiges").insert(p.ligne).select(COLONNES_LITIGE).single(), "Enregistrement du litige");
}

/** Lève un litige à une date. */
export async function leverLitige({ litige, au }) {
  const p = preparerLevee(litige, au);
  if (!p.ok) throw new Error(`Litige non levé : ${p.erreur}.`);
  const r = verifier(await supabase.from("chantiers_litiges").update({ ...p.champs, modifie_le: new Date().toISOString() })
    .eq("id", litige.id).is("au", null).select(COLONNES_LITIGE), "Levée du litige");
  if (!r?.length) throw new Error("Litige introuvable ou déjà levé : rechargez la page.");
  return r[0];
}
