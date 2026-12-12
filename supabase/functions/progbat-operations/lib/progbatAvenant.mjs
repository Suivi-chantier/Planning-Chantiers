// COPIE GÉNÉRÉE — ne pas éditer ici. Source : src/Renovation/progbatAvenant.mjs (node scripts/sync-progbat-edge-lib.mjs)
// ─────────────────────────────────────────────────────────────────────────────
// progbatAvenant — le devis d'un avenant part dans ProGBat comme avenant de
// l'affaire du chantier initial (projet « Avenants rattachés à leur chantier
// initial », tâche 6, docs/projets/avenants-en-branche.md, décision B).
//
// CE QUE LE DÉPÔT SAIT DE ProGBat (rien n'est inventé ici) :
//   - POST /company/quotes accepte `businessId` (affaire) et `yardId` (chantier
//     technique) : c'est ainsi qu'un devis rejoint une affaire existante
//     (progbatQuotePayload.mjs, construireEnTeteDevis) ;
//   - ProGBat n'a NI champ « avenant » NI devis parent (progbatDevis.mjs,
//     relevé sur la forme réelle de GET /company/quotes le 12/12/2026). Un
//     avenant ProGBat est un devis de plus dans la MÊME affaire et le MÊME
//     chantier technique que le devis initial (Kathleen : D-260103 puis
//     D-260213, D-260217… tous affaire 107 / yard 110) ; Profero le reconnaît
//     comme avenant par son libellé (« avenant ») ou par sa date.
// Donc « envoyer comme avenant » = créer le devis avec le businessId et le
// yardId du chantier initial, et un objet qui dit « Avenant ». Jamais de
// nouvelle affaire, jamais de devis séparé.
//
// Où trouver l'affaire du chantier initial (dans cet ordre) :
//   1. chantiers.progbat_business_id + progbat_yard_id (chantier créé dans
//      ProGBat par l'application, lot 4) ;
//   2. sinon son unique chantier ProGBat relié à la main
//      (chantier_progbat_yards) et l'affaire que portent les devis ProGBat de
//      ce chantier technique (table progbat_devis, lecture seule de ProGBat).
// Plusieurs chantiers techniques ou plusieurs affaires : ambigu, on bloque.
// Aucune affaire : on bloque (impossibilité visible), on ne crée rien à part.
//
// MODULE PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// lignes arrivent en paramètre. Façade front : progbatAvenant.js. Copié dans
// supabase/functions/progbat-quote/lib et progbat-operations/lib par
// scripts/sync-progbat-edge-lib.mjs. Vérifié par scripts/verif-avenants.mjs
// (tests « T6-… », données fictives).
// ─────────────────────────────────────────────────────────────────────────────

export const MODES_ENVOI = Object.freeze({
  DEVIS_CLASSIQUE: "devis_classique",
  AVENANT: "avenant",
  BLOQUE: "bloque",
});

export const SOURCES_AFFAIRE = Object.freeze({
  CHANTIER: "chantier",              // chantiers.progbat_business_id / progbat_yard_id
  YARD_ET_DEVIS: "yard_et_devis",    // chantier_progbat_yards + progbat_devis
});

const txt = (v) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());

/** Identifiant ProGBat exploitable : entier > 0 ; 0, vide ou illisible → null. */
export function idProgbat(v) {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v).trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const distincts = (valeurs) => [...new Set(valeurs.filter((v) => v != null))].sort((a, b) => a - b);

/**
 * Affaire ProGBat d'un chantier (le chantier initial d'un avenant).
 *   chantier : { id, nom, progbat_business_id, progbat_yard_id }
 *   yards    : lignes chantier_progbat_yards ({ chantier_id, progbat_yard_id, progbat_yard_label })
 *   devis    : lignes progbat_devis ({ progbat_yard_id, progbat_business_id, affaire_libelle })
 * → { connue: true, businessId, yardId, source, affaireLibelle }
 *   | { connue: false, code, raison }
 */
export function affaireProgbatDuChantier(chantier, { yards = [], devis = [] } = {}) {
  if (!chantier || typeof chantier !== "object") return { connue: false, code: "chantier_absent", raison: "chantier initial introuvable" };
  const businessId = idProgbat(chantier.progbat_business_id);
  if (businessId != null) {
    const yardId = idProgbat(chantier.progbat_yard_id);
    if (yardId == null) {
      return { connue: false, code: "yard_inconnu", raison: `son affaire ProGBat n° ${businessId} est connue, mais pas son chantier technique : « Relire le chantier ProGBat » depuis son chiffrage` };
    }
    return { connue: true, businessId, yardId, source: SOURCES_AFFAIRE.CHANTIER, affaireLibelle: txt(chantier.progbat_business_code) || null };
  }
  const id = txt(chantier.id);
  const sesYards = (Array.isArray(yards) ? yards : [])
    .filter((y) => y && (y.chantier_id == null || txt(y.chantier_id) === id));
  const idsYards = distincts(sesYards.map((y) => idProgbat(y.progbat_yard_id)));
  if (!idsYards.length) return { connue: false, code: "aucune_affaire", raison: "aucune affaire ProGBat ne lui est reliée" };
  if (idsYards.length > 1) {
    return { connue: false, code: "plusieurs_chantiers_progbat", raison: `il est relié à ${idsYards.length} chantiers ProGBat (${idsYards.join(", ")}) : impossible de choisir seul celui de l'avenant` };
  }
  const yardId = idsYards[0];
  const sesDevis = (Array.isArray(devis) ? devis : []).filter((d) => d && idProgbat(d.progbat_yard_id) === yardId);
  const idsAffaires = distincts(sesDevis.map((d) => idProgbat(d.progbat_business_id)));
  if (!idsAffaires.length) {
    return { connue: false, code: "affaire_inconnue", raison: `son chantier ProGBat ${yardId} est relié, mais aucun devis ProGBat lu ne donne son affaire (relancer la lecture des devis ProGBat)` };
  }
  if (idsAffaires.length > 1) {
    return { connue: false, code: "plusieurs_affaires", raison: `les devis de son chantier ProGBat ${yardId} sont dans ${idsAffaires.length} affaires (${idsAffaires.join(", ")}) : impossible de choisir seul` };
  }
  const businessIdYard = idsAffaires[0];
  const libelle = sesDevis.map((d) => txt(d.affaire_libelle)).find(Boolean)
    || sesYards.map((y) => txt(y.progbat_yard_label)).find(Boolean) || null;
  return { connue: true, businessId: businessIdYard, yardId, source: SOURCES_AFFAIRE.YARD_ET_DEVIS, affaireLibelle: libelle };
}

const sansAccents = (s) => txt(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Objet du devis d'un avenant : il dit « Avenant », pour que le devis se lise
 * avenant partout (dans ProGBat, et dans Profero qui reconnaît un avenant
 * ProGBat à son libellé). Objet vide : laissé vide (la règle « objet du devis
 * manquant » le signale) ; mention déjà présente : inchangé.
 */
export function objetAvenant(objet) {
  const o = txt(objet);
  if (!o) return o;
  if (/\bavenants?\b/.test(sansAccents(o))) return o;
  return `Avenant — ${o}`;
}

/** « #107 — KATHLEEN T2 » */
export function libelleAffaire(businessId, nomInitial) {
  const nom = txt(nomInitial);
  return nom ? `#${businessId} — ${nom}` : `#${businessId}`;
}

/**
 * Comment partira le devis d'un chantier.
 *   chantier : le chantier du chiffrage ({ id, nom, chantier_parent_id, progbat_business_id })
 *   parent   : son chantier initial (ou null s'il est introuvable)
 *   affaire  : affaireProgbatDuChantier(parent, …)
 * → { mode: "devis_classique" }
 *   | { mode: "avenant", businessId, yardId, parentId, parentNom, source, affaireLibelle, libelle, detail }
 *   | { mode: "bloque", code, message, parentId, parentNom }
 */
export function decisionEnvoiAvenant({ chantier = null, parent = null, affaire = null } = {}) {
  const M = MODES_ENVOI;
  if (!chantier || typeof chantier !== "object") return { mode: M.DEVIS_CLASSIQUE };
  const parentId = txt(chantier.chantier_parent_id) || null;
  if (!parentId) return { mode: M.DEVIS_CLASSIQUE };
  const bloque = (code, message, parentNom = null) => ({ mode: M.BLOQUE, code, message, parentId, parentNom });
  const regle = "Un avenant part toujours dans l'affaire ProGBat de son chantier initial, jamais comme un devis séparé.";
  if (parentId === txt(chantier.id)) {
    return bloque("rattachement_invalide", `Envoi impossible : ce chantier est rattaché à lui-même. Corriger « Devis classique ou avenant » sur sa fiche. ${regle}`);
  }
  if (!parent) {
    return bloque("initial_introuvable", `Envoi impossible : ce chantier est un avenant, mais son chantier initial est introuvable. Vérifier « Devis classique ou avenant » sur sa fiche. ${regle}`);
  }
  const parentNom = txt(parent.nom) || parentId;
  if (txt(parent.chantier_parent_id) && txt(parent.chantier_parent_id) !== txt(parent.id)) {
    return bloque("rattachement_invalide", `Envoi impossible : le chantier initial « ${parentNom} » est lui-même un avenant. Corriger le rattachement sur la fiche. ${regle}`, parentNom);
  }
  if (!affaire || !affaire.connue) {
    const pourquoi = txt(affaire?.raison) || "aucune affaire ProGBat ne lui est reliée";
    return bloque(
      "initial_sans_affaire",
      `Envoi impossible : le chantier initial « ${parentNom} » n'a pas encore d'affaire ProGBat utilisable (${pourquoi}). ${regle} Créer d'abord le devis du chantier initial dans ProGBat (ou relier son chantier ProGBat), puis revenir ici.`,
      parentNom,
    );
  }
  const propre = idProgbat(chantier.progbat_business_id);
  if (propre != null && propre !== affaire.businessId) {
    return bloque(
      "affaire_propre_differente",
      `Envoi impossible : ce chantier a déjà sa propre affaire ProGBat (n° ${propre}), différente de celle du chantier initial « ${parentNom} » (n° ${affaire.businessId}). À trancher à la main avant tout nouveau devis. ${regle}`,
      parentNom,
    );
  }
  const libelle = `Sera envoyé comme avenant de l'affaire ${libelleAffaire(affaire.businessId, parentNom)}`;
  const detail = [
    `Le devis est créé dans l'affaire ProGBat n° ${affaire.businessId}${affaire.affaireLibelle ? ` (${affaire.affaireLibelle})` : ""}, chantier technique ${affaire.yardId}, celle du chantier initial : aucune nouvelle affaire n'est créée.`,
    "Son objet commence par « Avenant » si ce n'est pas déjà dit.",
    parent.archive_le ? "Le chantier initial est archivé : son affaire ProGBat reste utilisée." : null,
  ].filter(Boolean).join(" ");
  return {
    mode: M.AVENANT, businessId: affaire.businessId, yardId: affaire.yardId,
    parentId, parentNom, source: affaire.source, affaireLibelle: affaire.affaireLibelle ?? null,
    libelle, detail,
  };
}

/**
 * Décision à partir du contexte chargé par les fonctions serveur :
 *   chantier : chantier du chiffrage (avec chantier_parent_id)
 *   avenant  : { parent, yards, devis } (chargé seulement pour un avenant) ou null
 */
export function decisionDepuisContexte({ chantier = null, avenant = null } = {}) {
  if (!chantier || !txt(chantier.chantier_parent_id)) return { mode: MODES_ENVOI.DEVIS_CLASSIQUE };
  const parent = avenant?.parent ?? null;
  const affaire = parent ? affaireProgbatDuChantier(parent, { yards: avenant?.yards || [], devis: avenant?.devis || [] }) : null;
  return decisionEnvoiAvenant({ chantier, parent, affaire });
}

/**
 * Chiffrage tel qu'il part dans ProGBat : pour un avenant, l'affaire et le
 * chantier technique du chantier initial, et l'objet « Avenant — … ».
 * Devis classique ou envoi bloqué : chiffrage inchangé (le blocage est porté
 * à part). Utilisé À L'IDENTIQUE par le serveur et l'aperçu (même empreinte).
 */
export function projetPourEnvoi(projet, decision) {
  if (!projet || decision?.mode !== MODES_ENVOI.AVENANT) return projet;
  return {
    ...projet,
    progbat_business_id: String(decision.businessId),
    progbat_yard_id: String(decision.yardId),
    devis_objet: objetAvenant(projet.devis_objet),
  };
}

/** Identifiants affaire / chantier technique à reporter sur les chiffrages du chantier. */
export function idsEffectifs(chantier, decision) {
  if (decision?.mode === MODES_ENVOI.AVENANT) return { businessId: decision.businessId, yardId: decision.yardId };
  if (decision?.mode === MODES_ENVOI.BLOQUE) return { businessId: null, yardId: null };
  return { businessId: chantier?.progbat_business_id ?? null, yardId: chantier?.progbat_yard_id ?? null };
}

/**
 * Étapes « client → chantier ProGBat → devis » vues pour un avenant : le
 * chantier ProGBat est celui du chantier initial (fait, rien à créer), ou
 * l'étape est bloquée avec sa raison. Devis classique : inchangées.
 */
export function etapesPourAvenant(etapes, decision) {
  if (!etapes || !decision || decision.mode === MODES_ENVOI.DEVIS_CLASSIQUE) return etapes;
  if (decision.mode === MODES_ENVOI.AVENANT) {
    const clientFait = !!etapes.client?.fait;
    return {
      ...etapes,
      chantier: {
        ...(etapes.chantier || {}), fait: true, businessId: decision.businessId, yardId: decision.yardId,
        code: decision.affaireLibelle || null, avenant: true, prerequis: null, alerte: null, libelle_avenant: decision.libelle,
      },
      devis: {
        ...(etapes.devis || {}),
        prerequis: etapes.devis?.fait ? null : (clientFait ? null : "Le devis se crée après le client ProGBat."),
      },
      avenant: { mode: decision.mode, libelle: decision.libelle, detail: decision.detail, businessId: decision.businessId, yardId: decision.yardId, parentNom: decision.parentNom },
    };
  }
  return {
    ...etapes,
    chantier: { ...(etapes.chantier || {}), fait: false, businessId: null, yardId: null, prerequis: decision.message, bloque_avenant: true },
    avenant: { mode: decision.mode, code: decision.code, message: decision.message, parentNom: decision.parentNom ?? null },
  };
}
