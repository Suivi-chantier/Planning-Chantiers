// ─────────────────────────────────────────────────────────────────────────────
// miseEnServiceClimEtiquette — étiquette fluide à imprimer depuis une fiche de
// mise en service clim SIGNÉE (projet Pôle Énergie, tâche 2.2 ;
// docs/projets/pole-energie.md, étape 2 ; plan de lancement de François :
// « Fiche de mise en service + étiquette fluide → PDF client, étiquette à
// imprimer »).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : miseEnServiceClimEtiquette.js. Le rendu (html2canvas + jsPDF,
// une page par étiquette) est fait par miseEnServiceClimEtiquetteRendu.js.
//
// Deux étapes, testables séparément (scripts/verif-energie-etiquette-fluide.mjs) :
//   1. modeleEtiquettesFluide() : ligne signée → liste d'étiquettes. Construit
//      à partir du CONTENU FIGÉ (contenu_signe), jamais des colonnes de saisie ;
//   2. htmlEtiquettesFluide() : étiquettes → HTML à la charte Profero, adaptée
//      au petit format (bandeau bleu nuit avec logo, accent jaune, pied
//      « Profero — Rénovation & réhabilitation »).
//
// Une étiquette PAR UNITÉ EXTÉRIEURE (choix justifié dans CHOIX_ETIQUETTE) :
// l'étiquette se colle sur l'équipement qui contient le fluide, près des
// vannes de charge, c'est-à-dire sur l'unité extérieure ; c'est aussi là que
// le parc porte la charge du circuit (tâche 1.1). La fiche ne donne qu'UNE
// charge pour toute l'installation : avec une seule unité extérieure, elle est
// celle de son circuit ; avec plusieurs, la charge de chaque unité n'est pas
// connue et s'affiche « non renseigné » avec le total de la fiche, jamais une
// part inventée.
//
// Format : 105 × 74 mm (A7 paysage), soit 8 étiquettes par planche A4
// (planches adhésives 2 × 4 du commerce) ou une étiquette par page sur une
// imprimante d'étiquettes.
//
// Une impossibilité reste visible : champ manquant = « non renseigné », jamais
// vide ni 0. Le PRP vient de src/Energie/parcEquipements.mjs (une seule table).
// ─────────────────────────────────────────────────────────────────────────────
import { NON_RENSEIGNE, FORMATS_CONTENU_SIGNE_LUS, chargeTotale, lireNombre } from "./miseEnServiceClim.mjs";
import { teqCo2, prpFluide, normaliserFluide, nombreFr, dateFr } from "../Energie/parcEquipements.mjs";
import { echapperHtml } from "./securitePdf.mjs";
import {
  OR, ENCRE, TEXTE_SECONDAIRE, BORDURE, FOND_DOUX, JAUNE_PALE, FOND_HERO, HALO_OR, POLICE_TEXTE, POLICE_TITRE, PIED_GAUCHE,
} from "./charteDocProfero.mjs";

/** Format de l'étiquette (mm) et taille du conteneur HTML (px à 96 ppp). */
export const FORMAT_ETIQUETTE = Object.freeze({ largeurMm: 105, hauteurMm: 74, largeurPx: 397, hauteurPx: 280 });

/** Raison du découpage, rappelée dans le compte rendu et les contrôles. */
export const CHOIX_ETIQUETTE = "Une étiquette par unité extérieure : elle se colle sur l'équipement qui contient le fluide (unité extérieure, près des vannes de charge).";

/** Mention réglementaire des équipements contenant des gaz à effet de serre fluorés. */
export const MENTION_GAZ_FLUORES = "Contient des gaz à effet de serre fluorés";
export const MENTION_FLUIDE_NATUREL = "Fluide naturel : ne contient pas de gaz à effet de serre fluorés";
export const MENTION_INDETERMINEE = "Gaz à effet de serre fluorés : non déterminé (fluide hors de la table des PRP)";

/** Nom de l'entreprise imprimé (aucune raison sociale n'est enregistrée dans l'application). */
export const ENTREPRISE_ETIQUETTE = "Profero";

// Fluides naturels (non fluorés) : la mention « gaz fluorés » serait fausse.
const FLUIDES_NATURELS = Object.freeze(["R290", "R744", "R600A", "R717", "R1270"]);

const texte = (v) => (v === null || v === undefined ? "" : String(v)).trim();
const ouNR = (v) => texte(v) || NON_RENSEIGNE;
const kg = (v) => {
  const n = lireNombre(v);
  return n === null ? NON_RENSEIGNE : `${nombreFr(n)} kg`;
};

/**
 * Désignation ASHRAE d'un fluide : « R32 » → « R-32 », « r410a » → « R-410A »,
 * « R1234yf » → « R-1234yf ». Texte non reconnu → tel quel ; vide → "".
 */
export function designationAshrae(fluide) {
  const brut = texte(fluide);
  if (!brut) return "";
  const r = /^R(\d+)([A-Z]*)$/.exec(normaliserFluide(brut));
  if (!r) return brut;
  const suffixe = /^(YF|ZE|ZD|YL)$/.test(r[2]) ? r[2].toLowerCase() : r[2];
  return `R-${r[1]}${suffixe}`;
}

/** Fluide de la fiche (type, ou précision pour « autre »). */
function fluideFiche(fl) {
  if (!texte(fl?.type)) return "";
  return fl.type === "autre" ? texte(fl.precision) : texte(fl.type);
}

/** Mention gaz fluorés selon le fluide. */
export function mentionGaz(fluide) {
  const cle = normaliserFluide(fluide);
  if (!cle) return { code: "inconnu", texte: `Gaz à effet de serre fluorés : non déterminé (fluide ${NON_RENSEIGNE})` };
  if (FLUIDES_NATURELS.includes(cle)) return { code: "naturel", texte: MENTION_FLUIDE_NATUREL };
  if (prpFluide(fluide) === null) return { code: "inconnu", texte: MENTION_INDETERMINEE };
  return { code: "fluore", texte: MENTION_GAZ_FLUORES };
}

/** Nom du fichier téléchargé. */
export function nomFichierEtiquettes({ chantierNom, dateIntervention }) {
  const base = texte(chantierNom).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9-]+/g, "_").replace(/^_+|_+$/g, "") || "chantier";
  const d = texte(dateIntervention).slice(0, 10);
  return `Etiquette_fluide_${base}${/^\d{4}-\d{2}-\d{2}$/.test(d) ? `_${d}` : ""}.pdf`;
}

/**
 * Étiquettes d'une fiche signée.
 * @param {object} p
 * @param {object} p.ligne  ligne chantier_mises_en_service_clim (statut 'signee')
 * @returns {{ ok: true, modele: { chantier, etiquettes: object[] } } | { ok: false, erreur }}
 */
export function modeleEtiquettesFluide({ ligne }) {
  if (!ligne) return { ok: false, erreur: "Fiche absente." };
  if (ligne.statut !== "signee") return { ok: false, erreur: "L'étiquette fluide s'imprime depuis une fiche signée." };
  const c = ligne.contenu_signe;
  if (!c || typeof c !== "object" || !FORMATS_CONTENU_SIGNE_LUS.includes(c.format)) return { ok: false, erreur: "Contenu signé illisible (forme inconnue)." };

  const fl = c.fluide || {};
  const te = c.technicien || {};
  const fluide = fluideFiche(fl);
  const designation = designationAshrae(fluide) || NON_RENSEIGNE;
  const mention = mentionGaz(fluide);
  const total = chargeTotale(fl);
  const unites = Array.isArray(c.unites) ? c.unites : [];
  const exterieures = unites.filter((u) => u?.type === "exterieure");
  const nbInt = unites.length - exterieures.length;
  const nbExt = exterieures.length;

  // Charges et CO₂ portés par chaque étiquette.
  const unSeulCircuit = nbExt <= 1;
  const totalTexte = total.kg === null ? NON_RENSEIGNE : `${nombreFr(total.kg)} kg`;
  const co2 = teqCo2({ fluide: normaliserFluide(fluide), chargeKg: total.kg });
  const co2Texte = co2.calculable ? co2.texte : `${NON_RENSEIGNE} (${co2.raison})`;
  // Plusieurs unités extérieures : la part de chacune n'est pas sur la fiche.
  const partInconnue = (valeur) => `${NON_RENSEIGNE} (fiche : ${valeur} pour ${nbExt} unités ext.)`;
  const charges = unSeulCircuit
    ? { usine: kg(fl.charge_usine_kg), complement: kg(fl.complement_kg), totale: totalTexte, co2: co2Texte }
    : {
      usine: partInconnue(kg(fl.charge_usine_kg)),
      complement: partInconnue(kg(fl.complement_kg)),
      totale: partInconnue(totalTexte),
      co2: partInconnue(co2.calculable ? co2.texte.replace(" éq. CO₂", "") : NON_RENSEIGNE),
    };

  const commun = {
    fluide: designation,
    mention,
    ...charges,
    miseEnService: dateFr(c.date_intervention) || NON_RENSEIGNE,
    entreprise: ENTREPRISE_ETIQUETTE,
    attestationCapacite: ouNR(te.attestation_capacite_entreprise),
    technicien: ouNR(te.nom),
    attestationAptitude: ouNR(te.attestation_aptitude),
    installation: `${nbExt} unité${nbExt > 1 ? "s" : ""} extérieure${nbExt > 1 ? "s" : ""}, ${nbInt} unité${nbInt > 1 ? "s" : ""} intérieure${nbInt > 1 ? "s" : ""}`,
    empreinteCourte: texte(ligne.empreinte).slice(0, 12) || NON_RENSEIGNE,
  };

  const equipement = (u, i) => ({
    libelle: nbExt > 1 ? `Unité extérieure ${i + 1} sur ${nbExt}` : "Unité extérieure",
    marque: ouNR(u?.marque), modele: ouNR(u?.modele), numeroSerie: ouNR(u?.numero_serie),
  });
  const etiquettes = nbExt
    ? exterieures.map((u, i) => ({ ...commun, equipement: equipement(u, i) }))
    : [{ ...commun, equipement: { libelle: "Installation (aucune unité extérieure sur la fiche)", marque: NON_RENSEIGNE, modele: NON_RENSEIGNE, numeroSerie: NON_RENSEIGNE } }];

  return { ok: true, modele: { chantier: ouNR(c.chantier?.nom), etiquettes } };
}

// ─── HTML ───────────────────────────────────────────────────────────────────

const e = echapperHtml;
const { largeurPx: L, hauteurPx: H } = FORMAT_ETIQUETTE;
const STYLE = `
  .etiquettes-fluide { font-family: ${POLICE_TEXTE}; color: ${ENCRE}; background: #fff; }
  .etiquettes-fluide * { box-sizing: border-box; }
  .etiquette { position: relative; width: ${L}px; height: ${H}px; overflow: hidden; background: #fff; border: 1px solid ${BORDURE}; border-radius: 10px; display: flex; flex-direction: column; font-size: 9.4px; line-height: 1.22; margin-bottom: 8px; }
  .etiquette .bandeau { flex: none; position: relative; overflow: hidden; background: ${FOND_HERO}; color: #fff; padding: 6px 9px 6px; display: flex; align-items: center; gap: 8px; }
  .etiquette .bandeau .halo { position: absolute; right: -40px; top: -55px; width: 130px; height: 130px; border-radius: 50%; background: ${HALO_OR}; }
  .etiquette .bandeau .logo { position: relative; height: 14px; }
  .etiquette .bandeau .txt { position: relative; flex: 1; min-width: 0; }
  .etiquette .bandeau .eb { font-size: 6px; letter-spacing: .2em; font-weight: 700; color: ${OR}; text-transform: uppercase; }
  .etiquette .bandeau .fluide { font-family: ${POLICE_TITRE}; font-weight: 800; font-size: 22px; line-height: 1; text-transform: uppercase; color: #fff; }
  .etiquette .bandeau .kpi { position: relative; flex: none; background: ${OR}; color: ${ENCRE}; border-radius: 7px; padding: 3px 8px; text-align: center; max-width: 120px; }
  .etiquette .bandeau .kpi .l { font-size: 5.5px; letter-spacing: .16em; font-weight: 700; color: #6b5200; text-transform: uppercase; }
  .etiquette .bandeau .kpi .v { font-family: ${POLICE_TITRE}; font-weight: 800; font-size: 13px; line-height: 1.05; }
  .etiquette .mention { flex: none; margin: 4px 8px 0; padding: 3px 6px; border-left: 3px solid ${OR}; background: ${JAUNE_PALE}; font-weight: 700; font-size: 9.4px; text-transform: uppercase; letter-spacing: .03em; }
  .etiquette .mention.naturel, .etiquette .mention.inconnu { text-transform: none; letter-spacing: 0; }
  .etiquette table { flex: none; font-size: inherit; width: calc(100% - 16px); margin: 3px 8px 0; border-collapse: collapse; }
  .etiquette td { padding: 2.6px 2px; border-top: 1px solid ${FOND_DOUX}; vertical-align: top; }
  .etiquette tr:first-child td { border-top: none; }
  .etiquette td.l { width: 36%; color: ${TEXTE_SECONDAIRE}; font-weight: 600; }
  .etiquette td.v { font-weight: 700; }
  .etiquette .nr { color: ${TEXTE_SECONDAIRE}; font-style: italic; font-weight: 500; }
  .etiquette .pied { margin-top: auto; padding: 3px 8px 4px; border-top: 1px solid ${BORDURE}; display: flex; justify-content: space-between; gap: 6px; font-size: 5.6px; color: #9aa2b4; }
  .etiquette .pied b { letter-spacing: .14em; font-weight: 700; text-transform: uppercase; }
`;

const valeur = (v) => (texte(v).startsWith(NON_RENSEIGNE) ? `<span class="nr">${e(v)}</span>` : e(v));
const ligneKv = (l, v, attr = "") => `<tr${attr}><td class="l">${e(l)}</td><td class="v">${valeur(v)}</td></tr>`;

function etiquetteHtml(t, logoUrl) {
  const eq = t.equipement;
  const appareil = [eq.marque, eq.modele].every((x) => x === NON_RENSEIGNE) ? NON_RENSEIGNE : `${eq.marque} ${eq.modele}`;
  return `<div class="etiquette" data-etiquette-fluide>
    <div class="bandeau"><div class="halo"></div>
      ${logoUrl ? `<img class="logo" src="${e(logoUrl)}" alt="Profero" crossorigin="anonymous">` : ""}
      <div class="txt"><div class="eb">Fluide frigorigène</div><div class="fluide" data-fluide>${e(t.fluide)}</div></div>
      <div class="kpi"><div class="l">Équivalent CO₂</div><div class="v" data-co2>${t.co2.startsWith(NON_RENSEIGNE) ? "non renseigné" : e(t.co2.replace(" éq. CO₂", ""))}</div></div>
    </div>
    <div class="mention ${e(t.mention.code)}" data-mention>${e(t.mention.texte)}</div>
    <table><tbody>
      ${ligneKv("Charge usine", t.usine, " data-charge-usine")}
      ${ligneKv("Charge complémentaire", t.complement, " data-charge-complement")}
      ${ligneKv("Charge totale", t.totale, " data-charge-totale")}
      ${ligneKv("Équivalent CO₂", t.co2, " data-co2-detail")}
      ${ligneKv("Mise en service", t.miseEnService, " data-mise-en-service")}
      ${ligneKv(eq.libelle, `${appareil} — n° de série : ${eq.numeroSerie}`, " data-equipement")}
      ${ligneKv("Entreprise", `${t.entreprise} — n° d'attestation de capacité : ${t.attestationCapacite}`, " data-entreprise")}
      ${ligneKv("Technicien", `${t.technicien} — n° d'attestation d'aptitude : ${t.attestationAptitude}`, " data-technicien")}
    </tbody></table>
    <div class="pied"><b>${e(PIED_GAUCHE)}</b><span>${e(t.installation)} — fiche ${e(t.empreinteCourte)}…</span></div>
  </div>`;
}

/**
 * HTML complet (avec styles) : une div .etiquette de 397 × 280 px par étiquette.
 * @param {object} modele résultat de modeleEtiquettesFluide().modele
 */
export function htmlEtiquettesFluide(modele, { logoUrl = null } = {}) {
  return `<div class="etiquettes-fluide"><style>${STYLE}</style>
  ${modele.etiquettes.map((t) => etiquetteHtml(t, logoUrl)).join("\n")}
</div>`;
}
