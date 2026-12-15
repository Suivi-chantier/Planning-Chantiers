// src/Portail/biensVue.mjs — logique PURE de la carte « Les biens sélectionnés pour vous » de l'espace client.
//
// Aucun accès Supabase, aucune horloge, aucun effet de bord. Les lignes arrivent de la vue portail_biens
// (champs présentables seulement : id, type_bien, ville, surface, prix, statut, motif_ecart, motif_precision,
// propose_le), lue par PortailClient.jsx pour le client, ou par portail_apercu_client pour l'aperçu du
// bureau ; elles sont passées par etatSection() (portailVue.mjs).
//
// Règles (projet portail-client-invest, tâche 8) :
//   - le client ne voit QUE les biens que Profero a choisi de lui montrer (case « Montrer au client ») ;
//   - aucun compteur : ni « N biens étudiés », ni « N biens écartés » ;
//   - jamais l'adresse exacte (réservée aux propositions validées sous mission signée, tâche 9) : la ville ;
//   - statut en langage client : « Proposé », « Visite prévue », « Visité », « Retenu », « Écarté » ;
//   - un bien écarté porte toujours sa raison (motif + précision éventuelle) ;
//   - aucun bien montré : un texte qui suit l'étape réelle (tâche 4a du lancement) — « Votre conseiller
//     sélectionne des biens pour vous… » seulement pendant la recherche ; avant, « La recherche de biens
//     n'a pas encore commencé… » ; après, les biens « n'ont pas encore été ajoutés à votre espace » ;
//   - erreur de lecture : affichée comme une erreur, jamais comme une carte vide ;
//   - pas de photo : les photos des biens sont rangées dans des données internes et peuvent montrer la rue.
//
// La liste des motifs est la SEULE source : la base n'accepte que ces clés (contrainte
// « motif_ecart_valeur » de la migration) et le bureau (MissionBiens.jsx) les propose dans cet ordre.

/** Colonnes lues dans la vue portail_biens : les seules que le client peut recevoir. */
export const COLONNES_BIENS = Object.freeze(["id", "type_bien", "ville", "surface", "prix", "statut", "motif_ecart", "motif_precision", "propose_le"]);

/** Motifs d'écart : [clé enregistrée en base, libellé lu par le client et par le bureau]. */
export const MOTIFS_ECART = Object.freeze([
  ["prix_trop_eleve", "Prix trop élevé"],
  ["rentabilite_insuffisante", "Rentabilité insuffisante"],
  ["travaux_trop_lourds", "Travaux trop lourds"],
  ["emplacement", "Emplacement"],
  ["etat_diagnostics", "État du bien ou diagnostics"],
  ["copropriete", "Copropriété"],
  ["vendu", "Vendu entre-temps"],
  ["autre", "Autre raison"],
]);
const LIBELLE_MOTIF = Object.freeze(Object.fromEntries(MOTIFS_ECART));
/** Libellé d'un motif ; clé inconnue ou absente : null. */
export const libelleMotif = (cle) => LIBELLE_MOTIF[cle] ?? null;

/** Précision d'un motif : 300 caractères au plus (même limite que la base). */
export const PRECISION_MAX = 300;
/**
 * Mots refusés dans la précision, lue par le client (même règle que la contrainte
 * « motif_precision_texte » de la migration) : vendeur, agence, honoraires, négociation, lien, e-mail.
 * « agencement » reste permis (limites de mot sensibles aux accents).
 */
const PRECISION_INTERDITE = /(?<![\p{L}\p{N}_])(?:vendeurs?|vendeuses?|agences?|honoraires?)(?![\p{L}\p{N}_])|n[eé]goci|https?:\/\/|www\.|@/iu;
/** Raison du refus d'une précision, sinon null (texte vide = pas de précision, accepté). */
export function precisionRefusee(texte) {
  const t = String(texte ?? "").trim();
  if (!t) return null;
  if (t.length > PRECISION_MAX) return `${PRECISION_MAX} caractères au plus.`;
  if (PRECISION_INTERDITE.test(t)) return "Le client lit cette précision : ne citez ni vendeur, ni agence, ni honoraires, ni négociation, ni lien, ni e-mail.";
  return null;
}

/** Statut de la vue → libellé lu par le client et ton de la pastille (portailCharte : fait, actif, attente, neutre). */
export const STATUTS_BIEN_CLIENT = Object.freeze({
  propose: { libelle: "Proposé", ton: "actif" },
  visite_prevue: { libelle: "Visite prévue", ton: "attente" },
  visite: { libelle: "Visité", ton: "actif" },
  retenu: { libelle: "Retenu", ton: "fait" },
  ecarte: { libelle: "Écarté", ton: "neutre" },
});

/** Type de bien de la fiche visite → libellé client. Toute autre valeur : non affichée. */
const TYPES = Object.freeze({
  "Immeuble de rapport": "Immeuble de rapport",
  "Maison": "Maison",
  "Appartement": "Appartement",
  "Local commercial": "Local commercial",
  "Mixte habitation / commerce": "Immeuble mixte (habitation et commerce)",
  "Terrain": "Terrain",
});

export const TEXTES_BIENS = Object.freeze({
  titre: "Les biens sélectionnés pour vous",
  intro: "Les biens que votre conseiller a étudiés pour vous, y compris ceux qu'il a écartés et pourquoi.",
  chargement: "Chargement des biens sélectionnés…",
  erreur: "Impossible d'afficher les biens sélectionnés pour le moment. Réessayez dans quelques instants.",
  vide: "Votre conseiller sélectionne des biens pour vous…",
  avantStrategie: "La recherche de biens n'a pas encore commencé : elle démarrera une fois votre stratégie d'investissement définie avec votre conseiller. Les biens retenus pour vous apparaîtront alors ici.",
  avantRecherche: "La recherche de biens va bientôt commencer : les biens retenus pour vous apparaîtront ici.",
  apresRecherche: "Les biens étudiés pour vous n'ont pas encore été ajoutés à votre espace. Votre conseiller vous les présentera ici ; n'hésitez pas à lui en parler.",
  neutre: "Les biens que votre conseiller retiendra pour vous apparaîtront ici.",
  raison: "Pourquoi il est écarté",
  raisonInconnue: "Votre conseiller vous en expliquera la raison.",
  sansTitre: "Bien sélectionné pour vous",
});

const texte = (v) => (typeof v === "string" ? v.trim() : "");
const positif = (v) => {
  if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
  const n = typeof v === "number" ? v : Number(String(v).trim());
  return Number.isFinite(n) && n > 0 ? n : null;
};
const nombreFr = (n, decimales) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: decimales }).format(n);

/** « 85 m² » ; null si absent, nul ou incohérent (> 100 000 m²). */
export function surfaceFr(v) {
  const n = positif(v);
  return n === null || n > 100000 ? null : `${nombreFr(n, 1)} m²`;
}
/** « 250 000 € » ; null si absent ou nul. */
export function prixFr(v) {
  const n = positif(v);
  return n === null ? null : `${nombreFr(Math.round(n), 0)} €`;
}
/** « Maison à Ville », « Bien à Ville », « Maison », sinon « Bien sélectionné pour vous ». Jamais d'adresse. */
export function titreBien(ligne = {}) {
  const type = TYPES[texte(ligne.type_bien)] || null;
  const ville = texte(ligne.ville);
  if (type && ville) return `${type} à ${ville}`;
  if (ville) return `Bien à ${ville}`;
  return type || TEXTES_BIENS.sansTitre;
}

/** Plus récent d'abord, puis identifiant : même ordre pour le client et l'aperçu. */
const ordre = (a, b) => String(b.propose_le || "").localeCompare(String(a.propose_le || "")) || String(a.id).localeCompare(String(b.id));

/**
 * Texte d'une carte sans bien, selon l'étape réelle (repereParcours() de ouEnEst.mjs) : jamais « sélectionne
 * des biens » avant que la recherche ait commencé. Repère absent : texte historique ; repère inconnu : neutre.
 */
export function texteBiensVide(repere) {
  if (repere === undefined) return TEXTES_BIENS.vide;
  if (!repere || !repere.connu) return TEXTES_BIENS.neutre;
  const recherche = repere.position?.recherche;
  if (recherche === "pendant") return TEXTES_BIENS.vide;
  if (recherche === "avant") return repere.position?.strategie === "apres" ? TEXTES_BIENS.avantRecherche : TEXTES_BIENS.avantStrategie;
  if (recherche === "apres") return TEXTES_BIENS.apresRecherche;
  return TEXTES_BIENS.neutre;
}

/**
 * Biens à afficher.
 * @param section  résultat d'etatSection() sur la vue portail_biens ; undefined = encore en chargement.
 * @param repere   repereParcours() (ouEnEst.mjs) : choisit le texte d'une carte sans bien ; absent = texte historique.
 * @returns { etat: "chargement" | "erreur" | "vide", texte }
 *        | { etat: "pret", biens: [{ id, titre, details: [texte…], statut: { cle, libelle, ton }, raison: { motif, precision } | null, date }] }
 */
export function biensSelectionnes(section, repere) {
  if (section === undefined || section === null || section.etat === "chargement") return { etat: "chargement", texte: TEXTES_BIENS.chargement };
  if (section.etat === "erreur" || !Array.isArray(section.lignes)) return { etat: "erreur", texte: TEXTES_BIENS.erreur };
  const lignes = section.lignes.filter((l) => l && l.id !== undefined && l.id !== null);
  if (!lignes.length) return { etat: "vide", texte: texteBiensVide(repere) };
  const biens = [...lignes].sort(ordre).map((l) => {
    const cle = STATUTS_BIEN_CLIENT[l.statut] ? l.statut : "propose";
    const prix = prixFr(l.prix);
    const details = [surfaceFr(l.surface), prix && `Prix affiché : ${prix}`].filter(Boolean);
    const precision = texte(l.motif_precision);
    const raison = cle === "ecarte"
      ? { motif: libelleMotif(l.motif_ecart) || TEXTES_BIENS.raisonInconnue, precision: precision || null }
      : null;
    return { id: l.id, titre: titreBien(l), details, statut: { cle, ...STATUTS_BIEN_CLIENT[cle] }, raison, date: l.propose_le || null };
  });
  return { etat: "pret", biens };
}
