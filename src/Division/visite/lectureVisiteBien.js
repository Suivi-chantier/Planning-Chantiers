// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — LECTURES côté Invest pour l'étude d'un bien (tâche 5 du projet
// visite-terrain-plan-decoupe) : liste des biens, visite terrain d'un bien,
// bien d'une opération, opérations issues d'un bien, fichiers du relevé laser.
//
// LECTURE SEULE : aucune écriture (ni insert, ni update, ni upsert, ni delete),
// aucune fonction en base. Tables lues : invest_biens, operations ; stockage :
// téléchargement dans le bucket privé invest-documents, sous
// biens/<bien>/releve/ seulement. Contrôlé par scripts/verif-division-page.mjs.
//
// Droits : ceux de l'utilisateur (aucune fonction « security definer »). Un
// compte sans accès au Stock de biens de Profero Invest ne voit aucun bien :
// l'écran le dit au lieu d'afficher une liste vide comme un résultat.
// Convention de la couche de données : { …, erreur }, jamais d'exception.
// ─────────────────────────────────────────────────────────────────────────────
import { executer, message } from "../donnees/commun.js";
import { cheminReleveDuBien } from "../../Invest/releveLaserVisite.mjs";

// statut = avis du conseiller (projet statuts-biens-avis) et conseiller_profero : filtres de l'écran de recherche (tâche 3 des premiers retours).
const COLS_BIEN_LISTE = "id, reference_interne, adresse, code_postal, ville, archive_le, statut, conseiller_profero";
const COLS_BIEN_VISITE = "id, reference_interne, adresse, code_postal, ville, archive_le, visite_data";

/** Biens non archivés lisibles par l'utilisateur → { biens, erreur }. */
export async function listerBiensPourPlan(client) {
  const { data, erreur } = await executer(client.from("invest_biens").select(COLS_BIEN_LISTE)
    .is("archive_le", null).order("reference_interne", { ascending: true }).limit(2000));
  return { biens: data || [], erreur };
}

/** Un bien et sa visite terrain → { bien (null = introuvable ou non autorisé), erreur }. */
export async function lireBienAvecVisite(client, bienId) {
  if (!bienId) return { bien: null, erreur: null };
  const { data, erreur } = await executer(client.from("invest_biens").select(COLS_BIEN_VISITE).eq("id", String(bienId)).maybeSingle());
  return { bien: data || null, erreur };
}

/** Bien Invest d'une opération (operations.invest_bien_id) → { bienId (null = aucun), erreur }. */
export async function bienDeOperation(client, operationId) {
  if (!operationId) return { bienId: null, erreur: null };
  const { data, erreur } = await executer(client.from("operations").select("id, invest_bien_id").eq("id", operationId).maybeSingle());
  return { bienId: data?.invest_bien_id || null, erreur };
}

/** Opérations issues d'un bien (operations.invest_bien_id = bien) → { operationIds, erreur }. */
export async function operationsDuBien(client, bienId) {
  if (!bienId) return { operationIds: [], erreur: null };
  const { data, erreur } = await executer(client.from("operations").select("id").eq("invest_bien_id", String(bienId)));
  return { operationIds: (data || []).map((o) => o.id).filter(Boolean), erreur };
}

/**
 * Liens opération → bien de toutes les opérations issues d'un bien
 * (operations.invest_bien_id), pour compter sur une opération les études
 * faites sur son bien avant l'achat → { liens: [{ id, invest_bien_id }], erreur }.
 */
export async function liensBiensOperations(client) {
  const { data, erreur } = await executer(client.from("operations").select("id, invest_bien_id").not("invest_bien_id", "is", null).limit(2000));
  return { liens: data || [], erreur };
}

/**
 * Télécharge un fichier du relevé laser d'un bien → { fichier (File), erreur }.
 * Refusé si le chemin n'est pas un fichier de relevé de CE bien.
 */
export async function telechargerFichierVisite(client, { bienId, chemin, nom = null }) {
  if (!cheminReleveDuBien(bienId, chemin)) return { fichier: null, erreur: "Fichier hors du relevé de ce bien." };
  try {
    const { data, error } = await client.storage.from("invest-documents").download(chemin);
    if (error) return { fichier: null, erreur: error.message || String(error) };
    const nomFichier = nom || chemin.split("/").pop();
    const fichier = typeof File === "function"
      ? new File([data], nomFichier, { type: data?.type || "application/dxf" })
      : Object.assign(data, { name: nomFichier });
    return { fichier, erreur: null };
  } catch (e) {
    return { fichier: null, erreur: message(e) };
  }
}
