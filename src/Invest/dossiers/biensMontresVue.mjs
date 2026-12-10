// src/Invest/dossiers/biensMontresVue.mjs — logique PURE de la case « Montrer au client » et du motif d'écart
// (fiche Mission, onglet « Recherche & biens », MissionBiens.jsx). Tâche 8 du projet portail-client-invest.
//
// Aucun accès Supabase, aucune horloge, aucun effet de bord. Les motifs et la règle de la précision viennent
// du module de l'espace client (src/Portail/biensVue.mjs) : une seule liste pour le bureau, le client et la base.
//
// Règles :
//   - un bien n'est montré au client que si la case est cochée (faux par défaut) ;
//   - un bien montré ET écarté (statut « refusé ») a toujours un motif ; la base le refuse sinon ;
//   - « Autre raison » demande une précision ; la précision est lue par le client (300 caractères, jamais
//     de vendeur, d'agence, d'honoraires, de négociation ni de lien) ;
//   - tant que la base n'a pas les colonnes, la case est désactivée avec un message, sans rien casser.
import { MOTIFS_ECART, libelleMotif, precisionRefusee, PRECISION_MAX } from "../../Portail/biensVue.mjs";

export { MOTIFS_ECART, libelleMotif, PRECISION_MAX };

export const TEXTES_MONTRER = Object.freeze({
  case: "Montrer au client",
  aide: "Le client voit ce bien dans son espace : type, ville, surface, prix affiché et statut. Jamais l'adresse, le vendeur, l'agence, l'annonce ni vos notes.",
  indisponible: "« Montrer au client » sera disponible après la mise à jour de la base (en attente de validation).",
  motifTitre: "Motif d'écart (lu par le client)",
  motifRequis: "Un bien montré au client et écarté doit avoir un motif d'écart : choisissez-le.",
  precisionAide: `Précision facultative, lue par le client (${PRECISION_MAX} caractères au plus).`,
  sansMotif: "Motif d'écart manquant",
});

/** Vrai si les colonnes de l'espace client existent (base à jour). Aucune ligne : inconnu → faux. */
export const portailDisponible = (lignes = []) => lignes.some((l) => l && l.portailDisponible === true);

/**
 * Motif choisi dans le bureau → valeurs à écrire, ou erreur lisible (contrôle avant écriture ; la base
 * applique la même règle).
 * @returns { erreur } | { valeurs: { motif_ecart, motif_ecart_precision } }
 */
export function valeursMotif({ motif, precision } = {}) {
  if (!motif || !libelleMotif(motif)) return { erreur: "Choisissez un motif d'écart dans la liste." };
  const p = String(precision ?? "").trim();
  const refus = precisionRefusee(p);
  if (refus) return { erreur: refus };
  if (motif === "autre" && !p) return { erreur: "« Autre raison » : écrivez une précision pour le client." };
  return { valeurs: { motif_ecart: motif, motif_ecart_precision: p || null } };
}

/**
 * Clic sur la case « Montrer au client ».
 * @param ligne  ligne de lignesRecherche() (statut de la recherche, montrerClient, motifEcart).
 * @returns { valeurs } à écrire tout de suite, ou { motifRequis: true } : demander le motif d'abord.
 */
export function clicMontrer(ligne, coche) {
  if (coche && ligne?.statut === "refuse" && !ligne?.motifEcart) return { motifRequis: true };
  return { valeurs: { montrer_client: !!coche } };
}

/** « Refuser » un bien montré au client : le motif est demandé avant d'écrire le statut. */
export const refusDemandeMotif = (ligne) => ligne?.montrerClient === true;

/** Erreur d'écriture de la base → message clair pour le collaborateur (jamais un code brut seul). */
export function messageErreurProposition(erreur) {
  const brut = `${erreur?.message || ""} ${erreur?.details || ""} ${erreur?.hint || ""}`;
  if (/invest_propositions_bien_montre_ecarte_motif/.test(brut)) return TEXTES_MONTRER.motifRequis;
  if (/invest_propositions_motif_autre_precision/.test(brut)) return "« Autre raison » : écrivez une précision pour le client.";
  if (/invest_propositions_motif_precision_texte/.test(brut)) return "Précision refusée : 300 caractères au plus, sans vendeur, agence, honoraires, négociation, lien ni adresse e-mail (le client la lit).";
  if (/invest_propositions_motif_ecart_valeur/.test(brut)) return "Motif d'écart inconnu : choisissez-le dans la liste.";
  if (/montrer_client|motif_ecart/.test(brut) && /column|colonne|schema cache/i.test(brut)) return TEXTES_MONTRER.indisponible;
  return erreur?.message ? `Enregistrement refusé : ${erreur.message}` : "Enregistrement refusé.";
}
