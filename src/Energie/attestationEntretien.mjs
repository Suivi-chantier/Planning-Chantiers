// ─────────────────────────────────────────────────────────────────────────────
// src/Energie/attestationEntretien.mjs — attestation d'entretien d'une
// intervention d'entretien validée, et suivi du délai de 15 jours
// (projet Pôle Énergie, tâche 4.2 ; plan de lancement de François :
// « attestation d'entretien remise au client dans les 15 jours » ;
// « Attestation d'entretien — Intervention d'entretien — E-mail automatique
// sous 15 jours »).
//
// Module pur : aucun accès Supabase, aucune horloge, aucun effet de bord. La
// date du jour arrive en paramètre (« AAAA-MM-JJ »). Façade : attestationEntretien.js.
// Rendu PDF (navigateur) : attestationEntretienRendu.js. Envoi et registre :
// attestationEntretienDonnees.js. Contrôlé par
// scripts/verif-energie-attestation-entretien.mjs.
//
// Règles :
//   - délai : l'attestation part au plus tard 15 jours après la date de
//     l'intervention (date de la visite) : échéance = date + 15 jours ;
//   - seule une intervention d'ENTRETIEN VALIDÉE par le bureau a une
//     attestation (la base le refuse aussi) ; un entretien encore « saisi »
//     affiche l'échéance « après validation » ; un entretien rejeté n'en a pas ;
//   - un envoi enregistré (registre energie_attestations_entretien) vaut
//     « envoyée le … à … » ; envoyée après l'échéance → « hors délai » ;
//   - une impossibilité reste visible : date du jour inconnue → « délai non
//     calculable », jamais « à jour » ; adresse absente → « adresse e-mail non
//     renseignée », jamais d'envoi ; donnée absente sur l'attestation →
//     « non renseigné ».
// ─────────────────────────────────────────────────────────────────────────────
import { lireDate, dateFr, nombreFr, lireNombre, teqCo2, libelleTypeUnite, NON_RENSEIGNE } from "./parcEquipements.mjs";
import { mesuresVersTexte, kgTexte, libelleStatut } from "./interventions.mjs";
import { attestationCapaciteEnVigueur } from "./coffreEntreprise.mjs";
import { ENTREPRISE_ETIQUETTE } from "../Renovation/miseEnServiceClimEtiquette.mjs";
import { echapperHtml, dateHeureFr } from "../Renovation/securitePdf.mjs";
import {
  OR, ENCRE, TEXTE_SECONDAIRE, BORDURE, FOND_DOUX, JAUNE_PALE, FOND_HERO, HALO_OR, HALO_BLEU, FILET_TITRE,
  POLICE_TEXTE, POLICE_TITRE, PIED_GAUCHE,
} from "../Renovation/charteDocProfero.mjs";

/** Délai du plan : attestation remise au client dans les 15 jours. */
export const DELAI_ATTESTATION_JOURS = 15;
export const ADRESSE_NON_RENSEIGNEE = "adresse e-mail non renseignée";
export const CANAUX_ENVOI = Object.freeze([
  Object.freeze({ id: "email", label: "E-mail envoyé par l'application" }),
  Object.freeze({ id: "manuel", label: "Envoyée hors de l'application (saisie manuelle)" }),
]);

const texte = (v) => (v === null || v === undefined ? "" : String(v).trim());
const jour = (v) => (lireDate(v) ? texte(v).slice(0, 10) : null);
const ouNR = (v) => texte(v) || NON_RENSEIGNE;
const deux = (n) => String(n).padStart(2, "0");

// ─── Dates (calendrier grégorien, sans horloge) ─────────────────────────────
function numeroJour(iso) {
  const d = lireDate(iso);
  if (!d) return null;
  const a = d.a - (d.m <= 2 ? 1 : 0);
  const ere = Math.floor(a / 400);
  const ae = a - ere * 400;
  const jda = Math.floor((153 * (d.m + (d.m > 2 ? -3 : 9)) + 2) / 5) + d.j - 1;
  return ere * 146097 + ae * 365 + Math.floor(ae / 4) - Math.floor(ae / 100) + jda - 719468;
}
function depuisNumero(n) {
  const z = n + 719468;
  const ere = Math.floor(z / 146097);
  const jde = z - ere * 146097;
  const ae = Math.floor((jde - Math.floor(jde / 1460) + Math.floor(jde / 36524) - Math.floor(jde / 146096)) / 365);
  const jda = jde - (365 * ae + Math.floor(ae / 4) - Math.floor(ae / 100));
  const mp = Math.floor((5 * jda + 2) / 153);
  const j = jda - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  const a = ae + ere * 400 + (m <= 2 ? 1 : 0);
  return `${a}-${deux(m)}-${deux(j)}`;
}
/** Date + n jours (n entier, éventuellement négatif), ou null si la date est illisible. */
export function ajouterJours(iso, n) {
  const x = numeroJour(iso);
  return x === null || !Number.isInteger(n) ? null : depuisNumero(x + n);
}
/** Écart en jours (b − a), ou null. */
export function ecartJours(a, b) {
  const x = numeroJour(a); const y = numeroJour(b);
  return x === null || y === null ? null : y - x;
}

// ─── Délai de 15 jours ──────────────────────────────────────────────────────
/** Date limite d'envoi : date de l'intervention + 15 jours (null si date illisible). */
export function echeanceAttestation(intervention) {
  return ajouterJours(jour(intervention?.date_intervention), DELAI_ATTESTATION_JOURS);
}

/** Envois enregistrés pour une intervention, le plus ancien d'abord. */
export function envoisIntervention(envois, interventionId) {
  const id = texte(interventionId);
  return (Array.isArray(envois) ? envois : [])
    .filter((x) => id && texte(x?.intervention_id) === id)
    .sort((a, b) => (texte(a.envoyee_le) + texte(a.created_at)).localeCompare(texte(b.envoyee_le) + texte(b.created_at)));
}

/** « Envoyée par e-mail le 18/12/2026 à 14:05 à client@exemple.fr » / « Envoyée le 17/12/2026 (saisie manuelle par X) ». */
export function texteEnvoi(envoi) {
  if (!envoi) return "";
  const a = texte(envoi.destinataire) ? ` à ${texte(envoi.destinataire)}` : "";
  if (envoi.canal === "email") {
    const quand = texte(envoi.created_at) ? dateHeureFr(envoi.created_at) : dateFr(jour(envoi.envoyee_le)) || NON_RENSEIGNE;
    return `Envoyée par e-mail le ${quand}${a}`;
  }
  const par = texte(envoi.created_by) ? ` par ${texte(envoi.created_by)}` : "";
  return `Envoyée le ${dateFr(jour(envoi.envoyee_le)) || NON_RENSEIGNE}${a} (envoi hors de l'application, saisi${par})`;
}

/**
 * État de l'attestation d'une intervention.
 * → { code, niveau, echeance, texte, envoi, envois, retardJours }
 *   code : "sans_objet" (pas un entretien, ou rejeté) | "apres_validation"
 *          (entretien saisi) | "a_envoyer" | "en_retard" | "envoyee" |
 *          "envoyee_hors_delai" | "non_calculable" (date du jour inconnue)
 *   niveau : null | "a_faire" | "en_retard" | "ok" | "inconnu"
 */
export function etatAttestation(intervention, envois, aujourdhui) {
  const i = intervention || {};
  const base = { echeance: null, envoi: null, envois: [], retardJours: null };
  if (i.type !== "entretien" || i.statut === "rejetee") return { ...base, code: "sans_objet", niveau: null, texte: "" };
  const echeance = echeanceAttestation(i);
  const ech = dateFr(echeance);
  if (!echeance) return { ...base, code: "non_calculable", niveau: "inconnu", texte: "Attestation d'entretien : délai non calculable (date de l'intervention illisible)" };
  const auj = jour(aujourdhui);
  if (i.statut !== "validee") {
    const depasse = auj && auj > echeance ? ` — délai de 15 jours dépassé` : "";
    return { ...base, echeance, code: "apres_validation", niveau: depasse ? "en_retard" : null,
      texte: `Attestation d'entretien à envoyer après la validation par le bureau, au plus tard le ${ech}${depasse}` };
  }
  const liste = envoisIntervention(envois, i.id);
  if (liste.length) {
    const envoi = liste[0];
    const d = jour(envoi.envoyee_le);
    const hors = d && d > echeance;
    const autres = liste.length > 1 ? ` (${liste.length} envois)` : "";
    return { ...base, echeance, envoi, envois: liste, code: hors ? "envoyee_hors_delai" : "envoyee", niveau: "ok",
      texte: `${texteEnvoi(envoi)}${hors ? ` — hors délai de 15 jours (à envoyer au plus tard le ${ech})` : ""}${autres}` };
  }
  if (!auj) return { ...base, echeance, code: "non_calculable", niveau: "inconnu", texte: `Attestation à envoyer au plus tard le ${ech} (date du jour inconnue : retard non calculable)` };
  if (auj > echeance) {
    const n = ecartJours(echeance, auj);
    return { ...base, echeance, retardJours: n, code: "en_retard", niveau: "en_retard",
      texte: `Attestation en retard : à envoyer au plus tard le ${ech} (${n} jour${n > 1 ? "s" : ""} de retard)` };
  }
  return { ...base, echeance, code: "a_envoyer", niveau: "a_faire", texte: `Attestation à envoyer au plus tard le ${ech}` };
}

// ─── Adresse du client ──────────────────────────────────────────────────────
const RE_EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

/**
 * Adresse e-mail du client, lue sur la fiche client existante : celle de
 * l'équipement (client_id), sinon celle du client du chantier.
 * → { email: string | null, client: fiche | null, source: "equipement" | "chantier" | null, texte }
 */
export function adresseClient(equipement, { clients = [], chantiers = [] } = {}) {
  const fiche = (id) => (Array.isArray(clients) ? clients : []).find((c) => texte(c?.id) && texte(c.id) === texte(id)) || null;
  const chantier = (Array.isArray(chantiers) ? chantiers : []).find((c) => texte(c?.id) && texte(c.id) === texte(equipement?.chantier_id)) || null;
  const candidats = [
    ["equipement", texte(equipement?.client_id) ? fiche(equipement.client_id) : null],
    ["chantier", texte(chantier?.client_id) ? fiche(chantier.client_id) : null],
  ];
  for (const [source, c] of candidats) {
    if (!c) continue;
    const email = texte(c.email);
    if (!email) continue;
    if (!RE_EMAIL.test(email)) return { email: null, client: c, source, texte: `adresse e-mail invalide sur la fiche client (« ${email} »)` };
    return { email, client: c, source, texte: email };
  }
  const client = candidats.find(([, c]) => c)?.[1] || null;
  return { email: null, client, source: null, texte: ADRESSE_NON_RENSEIGNEE };
}

/** Nom affiché d'une fiche client (même règle que clientsDonnees.libelleClient). */
export function nomFicheClient(c) {
  if (!c) return "";
  if (c.type === "societe") return [texte(c.raison_sociale), texte(c.contact_nom) ? `(${texte(c.contact_nom)})` : ""].filter(Boolean).join(" ");
  return [texte(c.prenom), texte(c.nom)].filter(Boolean).join(" ");
}

// ─── Modèle de l'attestation ────────────────────────────────────────────────
/** Nom du fichier PDF. */
export function nomFichierAttestation({ clientNom, dateIntervention }) {
  const b = texte(clientNom).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9-]+/g, "_").replace(/^_+|_+$/g, "") || "client";
  const d = jour(dateIntervention);
  return `Attestation_entretien_${b}${d ? `_${d}` : ""}.pdf`;
}

/**
 * Modèle de l'attestation : seulement des données réelles de l'intervention,
 * de l'équipement, de la fiche client et du coffre (attestation de capacité
 * en vigueur à la date de l'intervention).
 * @returns {{ ok: true, modele } | { ok: false, erreur }}
 */
export function modeleAttestation({ intervention, equipement = null, client = null, documentsCoffre = null } = {}) {
  const i = intervention;
  if (!i) return { ok: false, erreur: "Intervention absente." };
  if (i.type !== "entretien") return { ok: false, erreur: "L'attestation d'entretien se produit pour une intervention d'entretien." };
  if (i.statut !== "validee") return { ok: false, erreur: "L'attestation d'entretien se produit après la validation de l'intervention par le bureau." };
  const date = jour(i.date_intervention);
  if (!date) return { ok: false, erreur: "Date de l'intervention illisible." };
  const e = equipement || {};
  const clientNom = texte(e.client_nom) || nomFicheClient(client);
  const fluide = texte(i.fluide) || texte(e.fluide);
  const co2 = teqCo2({ fluide, chargeKg: e.charge_kg, typeUnite: e.type_unite });
  const puissance = lireNombre(e.puissance_kw);
  let capacite;
  if (documentsCoffre === null || documentsCoffre === undefined) capacite = `${NON_RENSEIGNE} (coffre administratif non lu)`;
  else {
    const a = attestationCapaciteEnVigueur(documentsCoffre, date);
    capacite = a.valide ? `n° ${a.numero}${a.categorie ? `, catégorie ${a.categorie}` : ""}` : `${NON_RENSEIGNE} (${a.texte})`;
  }
  const etancheite = i.resultat_etancheite === "fuite" ? `Fuite détectée — ${ouNR(i.localisation_fuite)}`
    : i.resultat_etancheite === "ok" ? "Contrôle effectué : aucune fuite" : "non contrôlée lors de cet entretien";
  const modele = {
    reference: texte(i.id).slice(0, 8).toUpperCase() || NON_RENSEIGNE,
    dateIntervention: dateFr(date),
    echeance: dateFr(echeanceAttestation(i)),
    clientNom: clientNom || NON_RENSEIGNE,
    validation: libelleStatut(i),
    sections: [
      { id: "client", titre: "Client et installation", lignes: [
        { libelle: "Client", valeur: clientNom || NON_RENSEIGNE },
        { libelle: "Adresse de l'installation", valeur: ouNR(e.adresse) },
        { libelle: "Date de l'entretien", valeur: dateFr(date) },
      ] },
      { id: "equipement", titre: "Équipement entretenu", lignes: [
        { libelle: "Type d'unité", valeur: equipement ? libelleTypeUnite(e.type_unite) : NON_RENSEIGNE },
        { libelle: "Marque et modèle", valeur: [texte(e.marque), texte(e.modele)].filter(Boolean).join(" ") || NON_RENSEIGNE },
        { libelle: "N° de série", valeur: ouNR(e.numero_serie) },
        { libelle: "Puissance", valeur: puissance === null ? NON_RENSEIGNE : `${nombreFr(puissance)} kW` },
        { libelle: "Fluide frigorigène", valeur: fluide || NON_RENSEIGNE },
        { libelle: "Charge du circuit", valeur: kgTexte(e.charge_kg) },
        { libelle: "Équivalent CO₂", valeur: co2.calculable ? co2.texte : `${NON_RENSEIGNE} (${co2.raison})` },
      ] },
      { id: "intervention", titre: "Entretien réalisé", lignes: [
        { libelle: "Étanchéité", valeur: etancheite },
        { libelle: "Fluide chargé", valeur: kgTexte(i.kg_charges) },
        { libelle: "Fluide récupéré", valeur: kgTexte(i.kg_recuperes) },
        ...(texte(i.numero_bsff) ? [{ libelle: "N° BSFF", valeur: texte(i.numero_bsff) }] : []),
      ], mesures: mesuresVersTexte(i.mesures) || null, observations: texte(i.observations) || null },
      { id: "intervenants", titre: "Intervenants", lignes: [
        { libelle: "Technicien", valeur: ouNR(i.technicien_nom) },
        { libelle: "N° d'attestation d'aptitude", valeur: ouNR(i.technicien_attestation) },
        { libelle: "Entreprise", valeur: ENTREPRISE_ETIQUETTE },
        { libelle: "Attestation de capacité (fluides)", valeur: capacite },
        { libelle: "Validation", valeur: libelleStatut(i) },
      ] },
    ],
  };
  return { ok: true, modele };
}

// ─── HTML (charte Profero) ──────────────────────────────────────────────────
const h = echapperHtml;
const STYLE = `
  .attestation-entretien { font-family: ${POLICE_TEXTE}; color: ${ENCRE}; font-size: 10.5px; line-height: 1.35; background: #fff; }
  .attestation-entretien * { box-sizing: border-box; }
  .attestation-entretien .hero { position: relative; overflow: hidden; border-radius: 16px; background: ${FOND_HERO}; padding: 18px 22px; color: #fff; margin-bottom: 10px; }
  .attestation-entretien .hero .halo { position: absolute; border-radius: 50%; }
  .attestation-entretien .hero .halo-or { right: -60px; top: -75px; width: 235px; height: 235px; background: ${HALO_OR}; }
  .attestation-entretien .hero .halo-bleu { left: -45px; bottom: -100px; width: 215px; height: 215px; background: ${HALO_BLEU}; }
  .attestation-entretien .hero .logo { position: relative; display: block; height: 30px; margin-bottom: 14px; }
  .attestation-entretien .hero .corps { position: relative; display: flex; align-items: flex-end; gap: 18px; }
  .attestation-entretien .hero .txt { flex: 1; min-width: 0; }
  .attestation-entretien .hero .eb { font-size: 9.5px; letter-spacing: .24em; font-weight: 700; color: ${OR}; text-transform: uppercase; }
  .attestation-entretien .hero h1 { font-family: ${POLICE_TITRE}; font-weight: 800; font-size: 28px; line-height: 1.05; margin: 5px 0 4px; text-transform: uppercase; color: #fff; }
  .attestation-entretien .hero .sous-titre { color: #aeb6c8; font-size: 11px; }
  .attestation-entretien .hero-kpi { flex: none; min-width: 120px; background: ${OR}; color: ${ENCRE}; border-radius: 12px; padding: 10px 16px 11px; text-align: center; }
  .attestation-entretien .hero-kpi .l { font-size: 8px; letter-spacing: .2em; font-weight: 700; color: #6b5200; text-transform: uppercase; }
  .attestation-entretien .hero-kpi .v { font-family: ${POLICE_TITRE}; font-weight: 800; font-size: 22px; line-height: 1.05; margin-top: 2px; white-space: nowrap; }
  .attestation-entretien .sh { display: flex; align-items: center; gap: 12px; margin: 12px 0 6px; }
  .attestation-entretien .sh h2 { margin: 0; font-family: ${POLICE_TITRE}; font-weight: 800; font-size: 15px; letter-spacing: .14em; text-transform: uppercase; white-space: nowrap; color: ${ENCRE}; }
  .attestation-entretien .sh .ln { flex: 1; height: 2px; border-radius: 2px; background: ${FILET_TITRE}; }
  .attestation-entretien .carte { border: 1px solid ${BORDURE}; border-radius: 14px; padding: 10px 14px; background: #fff; margin-bottom: 8px; page-break-inside: avoid; break-inside: avoid; }
  .attestation-entretien table.kv { width: 100%; border-collapse: collapse; }
  .attestation-entretien table.kv td { padding: 3px 4px; border-top: 1px solid ${FOND_DOUX}; vertical-align: top; }
  .attestation-entretien table.kv tr:first-child td { border-top: none; }
  .attestation-entretien table.kv td.l { width: 38%; color: ${TEXTE_SECONDAIRE}; font-weight: 600; }
  .attestation-entretien .nr { color: ${TEXTE_SECONDAIRE}; font-style: italic; }
  .attestation-entretien .bloc { background: ${JAUNE_PALE}; border-left: 3px solid ${OR}; border-radius: 6px; padding: 5px 9px; margin-top: 6px; white-space: pre-wrap; }
  .attestation-entretien .declaration { margin-top: 10px; font-size: 10.5px; }
  .attestation-entretien .pied { margin-top: 14px; padding-top: 7px; border-top: 1px solid ${BORDURE}; display: flex; justify-content: space-between; gap: 10px; font-size: 8.5px; color: #9aa2b4; }
  .attestation-entretien .pied b { letter-spacing: .16em; font-weight: 700; text-transform: uppercase; }
`;
const valeurHtml = (v) => (texte(v).startsWith(NON_RENSEIGNE) ? `<span class="nr">${h(v)}</span>` : h(v));
const tableKv = (lignes) => `<table class="kv"><tbody>${lignes.map((l) => `<tr><td class="l">${h(l.libelle)}</td><td>${valeurHtml(l.valeur)}</td></tr>`).join("")}</tbody></table>`;

/** HTML complet (avec styles), conteneur de 794 px, prêt pour html2pdf. */
export function htmlAttestation(modele, { logoUrl = null } = {}) {
  const sections = modele.sections.map((s) => `<div class="sh" data-section="${h(s.id)}"><h2>${h(s.titre)}</h2><span class="ln"></span></div>
  <div class="carte">${tableKv(s.lignes)}${s.mesures ? `<div class="bloc" data-mesures><b>Mesures relevées</b>\n${h(s.mesures)}</div>` : ""}${s.observations ? `<div class="bloc" data-observations><b>Observations</b>\n${h(s.observations)}</div>` : ""}</div>`).join("\n");
  return `<div class="page attestation-entretien"><style>${STYLE}</style>
  <div class="hero"><div class="halo halo-or"></div><div class="halo halo-bleu"></div>
    ${logoUrl ? `<img class="logo" src="${h(logoUrl)}" alt="Profero" crossorigin="anonymous">` : ""}
    <div class="corps"><div class="txt">
      <div class="eb">Attestation d'entretien — climatisation / pompe à chaleur</div>
      <h1>${h(modele.clientNom)}</h1>
      <div class="sous-titre">Entretien du ${h(modele.dateIntervention)} — référence ${h(modele.reference)}</div>
    </div>
    <div class="hero-kpi"><div class="l">Date de l'entretien</div><div class="v">${h(modele.dateIntervention)}</div></div></div>
  </div>
  ${sections}
  <p class="declaration">L'entreprise ${h(ENTREPRISE_ETIQUETTE)} atteste avoir réalisé l'entretien de l'équipement décrit ci-dessus le ${h(modele.dateIntervention)}.</p>
  <div class="pied"><b>${h(PIED_GAUCHE)}</b><span>Attestation d'entretien — ${h(modele.clientNom)} — ${h(modele.dateIntervention)}</span></div>
</div>`;
}

// ─── E-mail ─────────────────────────────────────────────────────────────────
/** Sujet, texte et HTML de l'e-mail au client (pièce jointe : le PDF). */
export function courrielAttestation(modele) {
  const sujet = `Attestation d'entretien de votre climatisation — ${modele.dateIntervention}`;
  const lignes = [
    "Bonjour,",
    "",
    `Vous trouverez ci-joint l'attestation d'entretien de votre équipement de climatisation, entretenu le ${modele.dateIntervention}.`,
    "Nous vous conseillons de la conserver avec les documents de votre installation.",
    "",
    "Cordialement,",
    ENTREPRISE_ETIQUETTE,
  ];
  const texteBrut = lignes.join("\n");
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1a1f2e">${lignes.map((l) => (l ? `<p style="margin:0 0 8px">${h(l)}</p>` : "")).join("")}</div>`;
  return { sujet, texte: texteBrut, html };
}

/** Lien « ouvrir dans ma messagerie » pré-rempli (le PDF est à joindre à la main). Adresse absente → null. */
export function lienMailto(email, courriel) {
  const a = texte(email);
  if (!a || !RE_EMAIL.test(a)) return null;
  const corps = `${courriel.texte}\n\n(Pièce jointe à ajouter : l'attestation téléchargée depuis l'application.)`;
  return `mailto:${encodeURIComponent(a)}?subject=${encodeURIComponent(courriel.sujet)}&body=${encodeURIComponent(corps)}`;
}

// ─── Saisie d'un envoi hors de l'application ────────────────────────────────
/** Ce qui empêche d'enregistrer un envoi manuel (liste vide = enregistrable). */
export function erreursEnvoiManuel({ envoyee_le } = {}, intervention, aujourdhui) {
  const e = [];
  const d = jour(envoyee_le);
  if (!d) { e.push("date d'envoi"); return e; }
  const auj = jour(aujourdhui);
  if (auj && d > auj) e.push("date d'envoi dans le futur");
  const di = jour(intervention?.date_intervention);
  if (di && d < di) e.push("date d'envoi antérieure à l'intervention");
  return e;
}

/** Vrai si l'attestation peut être produite / envoyée pour cette intervention. */
export function attestationDisponible(intervention) {
  return intervention?.type === "entretien" && intervention?.statut === "validee";
}
