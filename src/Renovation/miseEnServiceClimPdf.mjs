// ─────────────────────────────────────────────────────────────────────────────
// miseEnServiceClimPdf — PDF de la fiche de mise en service clim SIGNÉE
// (projet Profero Énergie, tâche 5 ; docs/projets/profero-energie.md, étape 5).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : miseEnServiceClimPdf.js. Le rendu (html2pdf) est fait par
// miseEnServiceClimPdfRendu.js, comme la fiche sécurité (securitePdf.mjs /
// securitePdfRendu.js).
//
// Deux étapes, testables séparément (scripts/verif-energie-signature-mes.mjs) :
//   1. modelePdfMiseEnService() : ligne signée → modèle ordonné (en-tête,
//      sections, signatures). Construit à partir du CONTENU FIGÉ
//      (contenu_signe), jamais des colonnes de saisie : le PDF reproduit
//      exactement ce qui a été signé ;
//   2. htmlMiseEnServicePdf() : modèle → HTML à la charte Profero (héros bleu
//      nuit à halos avec logo, accents jaunes, cartes blanches, pied de page
//      « Profero — Rénovation & réhabilitation »), conteneur de 794 px.
//
// Une impossibilité reste visible : valeur absente = « non renseigné » (jamais
// vide ni 0), en évidence pour l'attestation de capacité de l'entreprise ;
// essai d'étanchéité non OK = alerte rouge en tête et dans sa section ;
// signature du technicien absente = « non signée par le technicien ».
//
// Pôle Énergie, tâche 2.1 : section « Photos » — les 4 photos du contenu
// figé, avec leur vignette quand le rendu a pu la lire (paramètre vignettes,
// { chemin: data URL }), sinon « vignette indisponible » ; date du fichier et
// de dépôt. Fiche signée avant les photos obligatoires (forme v1) : la
// section le dit, sans rien inventer.
// ─────────────────────────────────────────────────────────────────────────────
import {
  NON_RENSEIGNE, FORMATS_CONTENU_SIGNE_LUS, PHOTOS_MISE_EN_SERVICE, photosNormalisees, TYPES_FLUIDE, RESULTATS_ETANCHEITE, chargeTotale, alerteEtancheite, lireNombre,
} from "./miseEnServiceClim.mjs";
import { dateFr, dateHeureFr, echapperHtml } from "./securitePdf.mjs";
import {
  OR, ENCRE, TEXTE_SECONDAIRE, BORDURE, FOND_DOUX, JAUNE_PALE, FOND_HERO, HALO_OR, HALO_BLEU, FILET_TITRE,
  POLICE_TEXTE, POLICE_TITRE, PIED_GAUCHE,
} from "./charteDocProfero.mjs";

/** Ordre des sections du PDF. */
export const SECTIONS_PDF_MES = Object.freeze([
  "identification", "materiel", "fluide", "etancheite", "tirage_vide", "mesures", "photos", "technicien", "entreprise", "signatures", "empreinte",
]);

const texte = (v) => (v === null || v === undefined ? "" : String(v)).trim();
const ouNR = (v) => texte(v) || NON_RENSEIGNE;
const nombre = (v, unite) => {
  const n = lireNombre(v);
  return n === null ? NON_RENSEIGNE : `${String(n).replace(".", ",")}${unite ? ` ${unite}` : ""}`;
};
const imagePng = (v) => (typeof v === "string" && v.startsWith("data:image/png;base64,") ? v : null);
const imageVignette = (v) => (typeof v === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(v) ? v : null);

/** Texte de la section photos d'une fiche signée avant les photos obligatoires. */
export const PHOTOS_NON_EXIGEES = "photos non exigées lors de la signature de cette fiche (antérieure aux 4 photos obligatoires)";

function photosModele(c, vignettes) {
  if (!Array.isArray(c.photos)) return { titre: "Photos", nonExigees: true, cartes: [] };
  const liste = photosNormalisees(c.photos);
  return {
    titre: "Photos", nonExigees: false,
    cartes: PHOTOS_MISE_EN_SERVICE.map((emp) => {
      const p = liste.find((x) => x.emplacement === emp.id);
      if (!p) return { libelle: emp.label, manquante: true };
      return {
        libelle: emp.label, manquante: false, nom: p.nom || null,
        priseLe: p.prise_le ? dateHeureFr(p.prise_le) : "date inconnue",
        deposeeLe: p.deposee_le ? dateHeureFr(p.deposee_le) : "date inconnue",
        vignette: imageVignette(vignettes?.[p.path]),
      };
    }),
  };
}

/** Alerte imprimée quand l'essai d'étanchéité est « non OK » (la signature reste possible). */
export const ALERTE_ETANCHEITE_PDF = "Essai d'étanchéité NON OK : cette fiche a été signée malgré un essai d'étanchéité non concluant.";

/** Nom du fichier téléchargé. */
export function nomFichierPdfMiseEnService({ chantierNom, dateIntervention }) {
  const base = texte(chantierNom).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9-]+/g, "_").replace(/^_+|_+$/g, "") || "chantier";
  const d = texte(dateIntervention).slice(0, 10);
  return `Mise_en_service_clim_${base}${/^\d{4}-\d{2}-\d{2}$/.test(d) ? `_${d}` : ""}.pdf`;
}

function signatureModele(sig, libelle, { facultative = false } = {}) {
  if (!sig || typeof sig !== "object") {
    return { libelle, manquante: true, etat: facultative ? "non signée par le technicien" : "non signée", nom: null, image: null };
  }
  return { libelle, manquante: false, etat: null, nom: ouNR(sig.nom), image: imagePng(sig.image) };
}

/**
 * Modèle du PDF d'une fiche signée.
 * @param {object} p
 * @param {object} p.ligne  ligne chantier_mises_en_service_clim (statut 'signee')
 * @param {object?} p.vignettes { chemin de la photo: data URL } (facultatif)
 * @returns {{ ok: true, modele } | { ok: false, erreur }}
 */
export function modelePdfMiseEnService({ ligne, vignettes = {} }) {
  if (!ligne) return { ok: false, erreur: "Fiche absente." };
  if (ligne.statut !== "signee") return { ok: false, erreur: "Le PDF se télécharge depuis une fiche signée." };
  const c = ligne.contenu_signe;
  if (!c || typeof c !== "object" || !FORMATS_CONTENU_SIGNE_LUS.includes(c.format)) return { ok: false, erreur: "Contenu signé illisible (forme inconnue)." };
  const empreinte = texte(ligne.empreinte);
  if (!/^[0-9a-f]{64}$/.test(empreinte)) return { ok: false, erreur: "Empreinte du contenu signé illisible." };

  const fl = c.fluide || {};
  const et = c.etancheite || {};
  const tv = c.tirage_vide || {};
  const me = c.mesures || {};
  const te = c.technicien || {};
  const charge = chargeTotale(fl);
  const alerte = alerteEtancheite(c) ? ALERTE_ETANCHEITE_PDF : null;
  const typeFluide = !texte(fl.type) ? NON_RENSEIGNE
    : fl.type === "autre" ? `Autre : ${ouNR(fl.precision)}`
    : (TYPES_FLUIDE.find((t) => t.id === fl.type)?.label || texte(fl.type));
  const resultat = RESULTATS_ETANCHEITE.find((r) => r.id === et.resultat)?.label || NON_RENSEIGNE;
  const compte = { interieure: 0, exterieure: 0 };
  const unites = (Array.isArray(c.unites) ? c.unites : []).map((u) => {
    const type = u?.type === "exterieure" ? "exterieure" : "interieure";
    compte[type] += 1;
    return {
      libelle: `${type === "exterieure" ? "Unité extérieure" : "Unité intérieure"} ${compte[type]}`,
      marque: ouNR(u?.marque), modele: ouNR(u?.modele), numero_serie: ouNR(u?.numero_serie),
      piece: type === "exterieure" ? "—" : ouNR(u?.piece),
    };
  });
  const mode = (x) => ({ soufflage: nombre(x?.soufflage_c, "°C"), reprise: nombre(x?.reprise_c, "°C") });
  const capacite = texte(te.attestation_capacite_entreprise);

  const modele = {
    entete: {
      chantier: ouNR(c.chantier?.nom),
      adresse: ouNR(c.adresse),
      client: ouNR(c.client),
      intervention: dateFr(c.date_intervention),
      signeeLe: dateHeureFr(ligne.signee_le),
      charge: charge.kg === null ? NON_RENSEIGNE : charge.texte,
      empreinteCourte: empreinte.slice(0, 12),
      alerte,
      refaite: !!c.refait_depuis,
    },
    sections: [
      { id: "identification", titre: "Chantier et client", lignes: [
        { libelle: "Chantier", valeur: ouNR(c.chantier?.nom) },
        { libelle: "Client", valeur: ouNR(c.client) },
        { libelle: "Adresse", valeur: ouNR(c.adresse) },
        { libelle: "Date d'intervention", valeur: dateFr(c.date_intervention) },
        ...(c.refait_depuis ? [{ libelle: "Fiche refaite", valeur: "remplace une mise en service signée précédemment (toujours consultable)" }] : []),
      ] },
      { id: "materiel", titre: "Matériel posé", unites },
      { id: "fluide", titre: "Fluide frigorigène", lignes: [
        { libelle: "Type de fluide", valeur: typeFluide },
        { libelle: "Charge usine", valeur: nombre(fl.charge_usine_kg, "kg") },
        { libelle: "Complément de charge", valeur: nombre(fl.complement_kg, "kg") },
        { libelle: "Charge totale", valeur: charge.kg === null ? NON_RENSEIGNE : charge.texte },
      ] },
      { id: "etancheite", titre: "Essai d'étanchéité", alerte, lignes: [
        { libelle: "Méthode", valeur: texte(et.methode) === "azote" ? "Azote" : ouNR(et.methode) },
        { libelle: "Pression", valeur: nombre(et.pression_bar, "bar") },
        { libelle: "Durée", valeur: nombre(et.duree_min, "min") },
        { libelle: "Résultat", valeur: resultat },
      ] },
      { id: "tirage_vide", titre: "Tirage au vide", lignes: [
        { libelle: "Vide atteint", valeur: nombre(tv.valeur, ["mbar", "Pa"].includes(tv.unite) ? tv.unite : "mbar") },
        { libelle: "Durée", valeur: nombre(tv.duree_min, "min") },
      ] },
      { id: "mesures", titre: "Mesures de fonctionnement", froid: mode(me.froid), chaud: mode(me.chaud), observations: texte(me.observations) || null },
      { id: "photos", ...photosModele(c, vignettes) },
      { id: "technicien", titre: "Technicien", lignes: [
        { libelle: "Technicien", valeur: ouNR(te.nom) },
        { libelle: "N° d'attestation d'aptitude", valeur: ouNR(te.attestation_aptitude) },
      ] },
      { id: "entreprise", titre: "Entreprise", capacite: capacite || NON_RENSEIGNE, capaciteManquante: !capacite },
      { id: "signatures", titre: "Signatures", le: dateHeureFr(ligne.signee_le), cartes: [
        signatureModele(ligne.signature_client, "Client"),
        signatureModele(ligne.signature_technicien, "Technicien", { facultative: true }),
      ] },
      { id: "empreinte", titre: "Empreinte du contenu signé", empreinte },
    ],
  };
  return { ok: true, modele };
}

// ─── HTML ───────────────────────────────────────────────────────────────────

const e = echapperHtml;
const ROUGE = "#b91c1c";
const STYLE = `
  .fiche-mes { font-family: ${POLICE_TEXTE}; color: ${ENCRE}; font-size: 10.5px; line-height: 1.35; background: #fff; }
  .fiche-mes * { box-sizing: border-box; }
  .fiche-mes .hero { position: relative; overflow: hidden; border-radius: 16px; background: ${FOND_HERO}; padding: 18px 22px; color: #fff; margin-bottom: 10px; }
  .fiche-mes .hero .halo { position: absolute; border-radius: 50%; }
  .fiche-mes .hero .halo-or { right: -60px; top: -75px; width: 235px; height: 235px; background: ${HALO_OR}; }
  .fiche-mes .hero .halo-bleu { left: -45px; bottom: -100px; width: 215px; height: 215px; background: ${HALO_BLEU}; }
  .fiche-mes .hero .logo { position: relative; display: block; height: 30px; margin-bottom: 14px; }
  .fiche-mes .hero .corps { position: relative; display: flex; align-items: flex-end; gap: 18px; }
  .fiche-mes .hero .txt { flex: 1; min-width: 0; }
  .fiche-mes .hero .eb { font-size: 9.5px; letter-spacing: .24em; font-weight: 700; color: ${OR}; text-transform: uppercase; }
  .fiche-mes .hero h1 { font-family: ${POLICE_TITRE}; font-weight: 800; font-size: 28px; line-height: 1.05; margin: 5px 0 4px; text-transform: uppercase; color: #fff; }
  .fiche-mes .hero .sous-titre { color: #aeb6c8; font-size: 11px; }
  .fiche-mes .hero .pills { margin-top: 11px; display: flex; flex-wrap: wrap; gap: 7px; }
  .fiche-mes .hero .pill { border: 1px solid rgba(255,255,255,.22); background: rgba(255,255,255,.07); border-radius: 999px; padding: 4px 11px; font-size: 9.5px; font-weight: 600; color: #e8ebf2; white-space: nowrap; }
  .fiche-mes .hero .pill.rouge { border-color: #fca5a5; background: ${ROUGE}; color: #fff; }
  .fiche-mes .hero-kpi { flex: none; min-width: 120px; background: ${OR}; color: ${ENCRE}; border-radius: 12px; padding: 10px 16px 11px; text-align: center; }
  .fiche-mes .hero-kpi .l { font-size: 8px; letter-spacing: .2em; font-weight: 700; color: #6b5200; text-transform: uppercase; }
  .fiche-mes .hero-kpi .v { font-family: ${POLICE_TITRE}; font-weight: 800; font-size: 24px; line-height: 1.05; margin-top: 2px; white-space: nowrap; }
  .fiche-mes .sh { display: flex; align-items: center; gap: 12px; margin: 12px 0 6px; page-break-after: avoid; break-after: avoid; }
  .fiche-mes .sh h2 { margin: 0; font-family: ${POLICE_TITRE}; font-weight: 800; font-size: 15px; letter-spacing: .14em; text-transform: uppercase; white-space: nowrap; color: ${ENCRE}; }
  .fiche-mes .sh .ln { flex: 1; height: 2px; border-radius: 2px; background: ${FILET_TITRE}; }
  .fiche-mes .carte { border: 1px solid ${BORDURE}; border-radius: 14px; padding: 10px 14px; background: #fff; margin-bottom: 8px; page-break-inside: avoid; break-inside: avoid; }
  .fiche-mes table.kv { width: 100%; border-collapse: collapse; }
  .fiche-mes table.kv td { padding: 3px 4px; border-top: 1px solid ${FOND_DOUX}; vertical-align: top; }
  .fiche-mes table.kv tr:first-child td { border-top: none; }
  .fiche-mes table.kv td.l { width: 38%; color: ${TEXTE_SECONDAIRE}; font-weight: 600; }
  .fiche-mes table.tab { width: 100%; border-collapse: separate; border-spacing: 0; border: 1px solid ${BORDURE}; border-radius: 10px; overflow: hidden; margin: 3px 0; }
  .fiche-mes table.tab th { text-align: left; background: ${ENCRE}; color: #fff; font-weight: 700; font-size: 8.5px; letter-spacing: .06em; text-transform: uppercase; padding: 5px 6px; }
  .fiche-mes table.tab td { padding: 4px 6px; border-top: 1px solid ${FOND_DOUX}; vertical-align: top; }
  .fiche-mes table.tab tbody tr:first-child td { border-top: none; }
  .fiche-mes .nr { color: ${TEXTE_SECONDAIRE}; font-style: italic; }
  .fiche-mes .deux { display: flex; gap: 8px; }
  .fiche-mes .deux > div { flex: 1; min-width: 0; }
  .fiche-mes .avert { border: 1px solid #fca5a5; border-left: 3px solid ${ROUGE}; background: #fee2e2; color: ${ROUGE}; padding: 6px 10px; border-radius: 8px; margin: 5px 0; font-size: 10px; font-weight: 700; }
  .fiche-mes .observations { background: ${JAUNE_PALE}; border-left: 3px solid ${OR}; border-radius: 6px; padding: 5px 9px; margin-top: 6px; white-space: pre-wrap; }
  .fiche-mes .signatures { display: flex; gap: 8px; }
  .fiche-mes .signature { flex: 1 1 45%; min-width: 0; border: 1px solid ${BORDURE}; border-radius: 14px; padding: 9px 12px; background: #fff; page-break-inside: avoid; break-inside: avoid; }
  .fiche-mes .signature .t { font-size: 8.5px; letter-spacing: .12em; color: ${TEXTE_SECONDAIRE}; text-transform: uppercase; font-weight: 700; }
  .fiche-mes .signature .nom { font-weight: 700; font-size: 11.5px; margin-top: 2px; }
  .fiche-mes .signature .img { height: 80px; margin-top: 5px; border: 1px dashed ${BORDURE}; border-radius: 8px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
  .fiche-mes .signature .img img { max-height: 76px; max-width: 100%; }
  .fiche-mes .signature.manquante .etat { color: ${TEXTE_SECONDAIRE}; font-style: italic; margin-top: 4px; }
  .fiche-mes .photos { display: flex; flex-wrap: wrap; gap: 8px; }
  .fiche-mes .photo { flex: 1 1 45%; min-width: 0; border: 1px solid ${BORDURE}; border-radius: 14px; padding: 8px 10px; background: #fff; page-break-inside: avoid; break-inside: avoid; }
  .fiche-mes .photo .t { font-weight: 700; font-size: 10.5px; }
  .fiche-mes .photo .img { height: 130px; margin: 5px 0; border-radius: 8px; overflow: hidden; display: flex; align-items: center; justify-content: center; background: ${FOND_DOUX}; }
  .fiche-mes .photo .img img { max-height: 130px; max-width: 100%; }
  .fiche-mes .photo .d { font-size: 9px; color: ${TEXTE_SECONDAIRE}; }
  .fiche-mes .empreinte { font-family: monospace; font-size: 9px; word-break: break-all; }
  .fiche-mes .pied { margin-top: 14px; padding-top: 7px; border-top: 1px solid ${BORDURE}; display: flex; justify-content: space-between; gap: 10px; font-size: 8.5px; color: #9aa2b4; }
  .fiche-mes .pied b { letter-spacing: .16em; font-weight: 700; text-transform: uppercase; }
`;

const valeurHtml = (v) => (v === NON_RENSEIGNE ? `<span class="nr">${e(v)}</span>` : e(v));
const tableKv = (lignes) => `<table class="kv"><tbody>${lignes.map((l) => `<tr><td class="l">${e(l.libelle)}</td><td>${valeurHtml(l.valeur)}</td></tr>`).join("")}</tbody></table>`;
const titreSection = (t, id) => `<div class="sh" data-section="${e(id)}"><h2>${e(t)}</h2><span class="ln"></span></div>`;
const carteKv = (s) => `${titreSection(s.titre, s.id)}<div class="carte">${tableKv(s.lignes)}</div>`;

function heroHtml(t, logoUrl) {
  const pills = [`Intervention du ${t.intervention}`, `Signée le ${t.signeeLe}`, `Empreinte ${t.empreinteCourte}…`];
  return `<div class="hero">
    <div class="halo halo-or"></div><div class="halo halo-bleu"></div>
    ${logoUrl ? `<img class="logo" src="${e(logoUrl)}" alt="Profero" crossorigin="anonymous">` : ""}
    <div class="corps">
      <div class="txt">
        <div class="eb">Fiche de mise en service climatisation</div>
        <h1>${e(t.chantier)}</h1>
        <div class="sous-titre">${e(t.adresse)} — client : ${e(t.client)}</div>
        <div class="pills">${t.alerte ? `<span class="pill rouge">Essai d'étanchéité non OK</span>` : ""}${pills.map((x) => `<span class="pill">${e(x)}</span>`).join("")}</div>
      </div>
      <div class="hero-kpi"><div class="l">Charge totale</div><div class="v">${e(t.charge)}</div></div>
    </div>
  </div>`;
}

const rendus = {
  identification: carteKv,
  materiel: (s) => `${titreSection(s.titre, s.id)}${s.unites.length
    ? `<table class="tab"><thead><tr><th>Unité</th><th>Marque</th><th>Modèle</th><th>N° de série</th><th>Pièce desservie</th></tr></thead><tbody>${
      s.unites.map((u) => `<tr><td><b>${e(u.libelle)}</b></td><td>${valeurHtml(u.marque)}</td><td>${valeurHtml(u.modele)}</td><td>${valeurHtml(u.numero_serie)}</td><td>${valeurHtml(u.piece)}</td></tr>`).join("")}</tbody></table>`
    : `<div class="carte nr">${e(NON_RENSEIGNE)}</div>`}`,
  fluide: carteKv,
  etancheite: (s) => `${titreSection(s.titre, s.id)}<div class="carte">${s.alerte ? `<div class="avert" data-alerte-etancheite>${e(s.alerte)}</div>` : ""}${tableKv(s.lignes)}</div>`,
  tirage_vide: carteKv,
  mesures: (s) => `${titreSection(s.titre, s.id)}<div class="carte"><div class="deux">
    <div>${tableKv([{ libelle: "Froid — soufflage", valeur: s.froid.soufflage }, { libelle: "Froid — reprise", valeur: s.froid.reprise }])}</div>
    <div>${tableKv([{ libelle: "Chaud — soufflage", valeur: s.chaud.soufflage }, { libelle: "Chaud — reprise", valeur: s.chaud.reprise }])}</div>
  </div>${s.observations ? `<div class="observations">${e(s.observations)}</div>` : ""}</div>`,
  photos: (s) => `${titreSection(s.titre, s.id)}${s.nonExigees
    ? `<div class="carte nr" data-photos-non-exigees>${e(PHOTOS_NON_EXIGEES)}</div>`
    : `<div class="photos">${s.cartes.map((c) => c.manquante
      ? `<div class="photo"><div class="t">${e(c.libelle)}</div><div class="avert" data-photo-manquante>photo non jointe</div></div>`
      : `<div class="photo" data-photo><div class="t">${e(c.libelle)}</div>
        <div class="img">${c.vignette ? `<img class="vignette-photo" src="${e(c.vignette)}" alt="${e(c.libelle)}">` : `<span class="nr">vignette indisponible (photo conservée dans l'application)</span>`}</div>
        <div class="d">Prise le ${e(c.priseLe)} (date du fichier) — déposée le ${e(c.deposeeLe)}${c.nom ? ` — ${e(c.nom)}` : ""}</div></div>`).join("")}</div>`}`,
  technicien: carteKv,
  entreprise: (s) => `${titreSection(s.titre, s.id)}<div class="carte">${s.capaciteManquante
    ? `<div class="avert" data-capacite-manquante>N° d'attestation de capacité de l'entreprise (fluides frigorigènes) : ${e(NON_RENSEIGNE)}</div>`
    : tableKv([{ libelle: "N° d'attestation de capacité (fluides frigorigènes)", valeur: s.capacite }])}</div>`,
  signatures: (s) => `${titreSection(s.titre, s.id)}<div class="signatures">${s.cartes.map((c) => c.manquante
    ? `<div class="signature manquante"><div class="t">${e(c.libelle)}</div><div class="etat">${e(c.etat)}</div></div>`
    : `<div class="signature"><div class="t">${e(c.libelle)}</div><div class="nom">${e(c.nom)}</div><div class="nr">le ${e(s.le)}</div>
      <div class="img">${c.image ? `<img class="image-signature" src="${e(c.image)}" alt="Signature de ${e(c.nom)}">` : `<span class="avert">image de signature illisible</span>`}</div></div>`).join("")}</div>`,
  empreinte: (s) => `${titreSection(s.titre, s.id)}<div class="carte"><div class="nr">Empreinte sha256 du contenu figé au moment de la signature : toute modification la changerait.</div><div class="empreinte" data-empreinte>${e(s.empreinte)}</div></div>`,
};

/**
 * HTML complet (avec styles) prêt pour html2pdf.
 * @param {object} modele résultat de modelePdfMiseEnService().modele
 */
export function htmlMiseEnServicePdf(modele, { logoUrl = null } = {}) {
  const t = modele.entete;
  const s = Object.fromEntries(modele.sections.map((x) => [x.id, x]));
  return `<div class="page fiche-mes"><style>${STYLE}</style>
  ${heroHtml(t, logoUrl)}
  ${SECTIONS_PDF_MES.map((id) => rendus[id](s[id])).join("\n")}
  <div class="pied"><b>${e(PIED_GAUCHE)}</b><span>Mise en service clim — ${e(t.chantier)} — empreinte ${e(t.empreinteCourte)}…</span></div>
</div>`;
}
