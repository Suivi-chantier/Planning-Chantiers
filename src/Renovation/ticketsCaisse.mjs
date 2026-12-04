// ticketsCaisse — TICKETS DE CAISSE pris en photo depuis le téléphone
// (projet « Banque connectée et toutes les factures », tâche 7, admins
// seulement — décision de François du 02/12/2026).
//
// UN TICKET N'A PAS DE CIRCUIT À LUI. Il entre dans l'un des deux circuits
// qui existent déjà, selon ce qu'il paie :
//
//   - TICKET DE CHANTIER → table `commandes` (doc_type « ticket », achat
//     comptoir déjà payé) + `commande_lignes` (chantier, lot, nature, prix HT),
//     EXACTEMENT comme l'écran « Saisie commande ». Le coût chantier vient de
//     ces lignes, lues par le service qui fait foi (chantierFinance.mjs via
//     donneesFinanceChantiers.js) : aucun calcul de coût ici. Les lignes sont
//     construites avec les mêmes règles (même lecture des nombres, prix total
//     = prix saisi sinon PU × quantité, prix verrouillé car payé, nature par
//     défaut matériaux, lot obligatoire) — contrôlé par
//     scripts/verif-tickets-caisse.mjs contre CaptureCommandeMobile.jsx.
//   - TICKET DE FRAIS GÉNÉRAUX → table `factures`, `nature = frais_generaux`
//     (tâche 6) et `type_document = ticket`. Il apparaît donc aussi dans la
//     liste des frais généraux, et reste hors de tout coût chantier, du
//     rapprochement BL et de l'encours fournisseurs (filtres et déclencheurs
//     de la tâche 6, inchangés).
//
// COMMERÇANT : un ticket vient souvent d'un commerçant ponctuel (station,
// restaurant, quincaillerie). Il est rattaché à un fournisseur existant s'il
// est reconnu, sinon son nom est gardé tel quel (fournisseur_id vide, comme le
// permet déjà le modèle) : aucun fournisseur n'est créé pour un ticket.
//
// UNE VALEUR ILLISIBLE RESTE VISIBLE : un montant ou une date que la lecture
// n'a pas trouvés reste vide et est signalé, jamais remplacé par 0.
//
// Prêt pour la liaison bancaire (tâche 8) : chaque ticket porte son montant
// TTC (le montant réellement payé) et sa date. La liaison n'est pas faite ici.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : ticketsCaisse.js.
import { natureSaisie, lignesChantierSansLot, messageLotObligatoire } from "./saisieLotNature.mjs";
import { repartirRemiseGlobale, ecartLignesDocument } from "./prixLignesAchat.mjs";
import { numeroNormalise } from "./rapprochementFactures.mjs";
import { estCategorieFg, NATURE_FRAIS_GENERAUX, NATURE_CHANTIER, STATUT_FG, libelleCategorieFg } from "./facturesFraisGeneraux.mjs";
import { normFournisseur } from "../fournisseursNoms.mjs";

export { NATURE_CHANTIER, NATURE_FRAIS_GENERAUX };

/** Valeur de `commandes.doc_type` et de `factures.type_document` d'un ticket. */
export const TYPE_TICKET = "ticket";

export const NATURES_TICKET = Object.freeze([
  Object.freeze({ id: NATURE_CHANTIER, libelle: "Chantier" }),
  Object.freeze({ id: NATURE_FRAIS_GENERAUX, libelle: "Frais généraux" }),
]);

/** Libellés des montants / champs lus sur le ticket (messages « illisible »). */
const LIBELLES_CHAMPS = Object.freeze({
  commercant: "commerçant",
  date: "date",
  montant_ttc: "montant TTC",
  montant_ht: "montant HT",
  montant_tva: "TVA",
});

// Lecture d'un nombre SAISI — copie exacte de toNum() de CaptureCommandeMobile.jsx
// (« 12,5 m² » → 12.5 ; vide ou non numérique → null). Même lecture = mêmes
// lignes = même coût chantier.
export function nombreSaisi(v) {
  if (v == null || v === "") return null;
  const n = parseFloat(String(v).replace(",", ".").replace(/[^0-9.]/g, ""));
  return isNaN(n) ? null : n;
}

// Montant (en-tête : HT, TVA, TTC) : virgule ou point, signe gardé, null si illisible.
const centimes = (v) => {
  if (v == null || v === "") return null;
  const n = Number(String(v).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
};
const montant = (v) => { const c = centimes(v); return c == null ? null : c / 100; };
const dateIso = (v) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const texte = (v) => (v == null ? "" : String(v));
const nombreTexte = (v) => (v == null || v === "" ? "" : String(v));

export const ligneTicketVide = () => ({ libelle: "", reference: "", quantite: "", unite: "U", prix_unitaire: "", prix_total: "", lot_id: "", nature: "materiaux" });

/** Valeurs vides d'un ticket (formulaire). */
export function ticketVide(nature = NATURE_CHANTIER) {
  return {
    nature,
    commercant: "", fournisseur_id: "",
    numero: "", date: "",
    montant_ht: "", montant_tva: "", montant_ttc: "",
    chantier_id: "", lignes: nature === NATURE_CHANTIER ? [ligneTicketVide()] : [],
    categorie_fg: "", notes: "",
  };
}

/**
 * Champs que la lecture n'a PAS trouvés sur le ticket (null, vide ou non
 * numérique). Ils sont affichés « illisible sur le ticket », jamais à 0.
 * @returns {string[]} clés parmi commercant, date, montant_ttc, montant_ht, montant_tva
 */
export function champsIllisibles(v = {}) {
  const out = [];
  if (!String(v.commercant || "").trim()) out.push("commercant");
  if (!dateIso(v.date)) out.push("date");
  for (const k of ["montant_ttc", "montant_ht", "montant_tva"]) if (centimes(v[k]) == null) out.push(k);
  return out;
}

export const libelleChamp = (k) => LIBELLES_CHAMPS[k] || k;

/**
 * Ticket de CHANTIER : valeurs du formulaire depuis la lecture de
 * `analyse-commande` (même lecture que « Saisie commande »). La remise globale
 * non déduite des lignes est répartie par prixLignesAchat (comme l'écran
 * existant). `devinerLot(libellé)` : pré-sélection du lot par mots-clés
 * (guessLotId), `lotsConnus` : ids des lots valides.
 */
export function valeursDepuisLectureChantier(p = {}, { devinerLot = () => "", lotsConnus = [] } = {}) {
  const lignesHT = Array.isArray(p.lignes) ? repartirRemiseGlobale(p.lignes, p.montant_ht).lignes : [];
  const lignes = lignesHT.length
    ? lignesHT.map((l) => {
        const lib = l.designation || l.libelle || "";
        const g = devinerLot(lib);
        return {
          libelle: lib,
          reference: l.reference || "",
          quantite: l.quantite != null ? String(l.quantite) : "",
          unite: "U",
          prix_unitaire: l.prix_unitaire != null ? String(l.prix_unitaire) : "",
          prix_total: l.prix_total != null ? String(l.prix_total) : "",
          lot_id: g && lotsConnus.includes(g) ? g : "",
          nature: "materiaux",
        };
      })
    : [ligneTicketVide()];
  return {
    ...ticketVide(NATURE_CHANTIER),
    commercant: texte(p.fournisseur).trim(),
    numero: texte(p.doc_numero).trim(),
    date: dateIso(p.date_doc) || "",
    montant_ht: nombreTexte(p.montant_ht),
    montant_tva: nombreTexte(p.montant_tva),
    montant_ttc: nombreTexte(p.montant_ttc),
    lignes,
  };
}

/** Ticket de FRAIS GÉNÉRAUX : valeurs depuis la lecture `analyse-facture` (tâche 6). */
export function valeursDepuisLectureFg(p = {}) {
  return {
    ...ticketVide(NATURE_FRAIS_GENERAUX),
    commercant: texte(p.fournisseur).trim(),
    numero: texte(p.numero).trim(),
    date: dateIso(p.date_facture) || "",
    montant_ht: nombreTexte(p.montant_ht),
    montant_tva: nombreTexte(p.montant_tva),
    montant_ttc: nombreTexte(p.montant_ttc),
  };
}

/** Lignes réellement enregistrées (même filtre que « Saisie commande »). */
export function lignesARetenir(lignes = []) {
  return (lignes || []).filter((l) => String(l.libelle || "").trim() || nombreSaisi(l.quantite) != null || nombreSaisi(l.prix_total) != null);
}

/** Prix HT d'une ligne tel qu'il sera enregistré (null si aucun prix). */
export function prixLigne(l = {}) {
  const pu = nombreSaisi(l.prix_unitaire);
  const pt = nombreSaisi(l.prix_total);
  const q = nombreSaisi(l.quantite);
  return pt != null ? pt : (pu != null && q != null ? pu * q : null);
}

/**
 * Contrôle avant enregistrement.
 * Bloquant (les deux natures) : commerçant, date, montant TTC (le montant
 * payé, celui que la banque montrera).
 * Bloquant (chantier) : chantier, au moins une ligne, un prix HT et un lot par
 * ligne — sans prix, la ligne n'aurait pas de coût ; sans lot, ses matériaux
 * ne seraient déduits d'aucune enveloppe (règle de « Saisie commande »).
 * Bloquant (frais généraux) : catégorie de la liste fermée.
 * Avertissements : HT + TVA ≠ TTC, Σ lignes ≠ HT, TTC < HT, HT non lu, n° absent.
 * @returns {{ ok: boolean, erreurs: string[], avertissements: string[] }}
 */
export function controlerTicket(v = {}) {
  const erreurs = [];
  const avertissements = [];
  if (!String(v.commercant || "").trim()) erreurs.push("Commerçant illisible : saisis son nom.");
  if (!dateIso(v.date)) erreurs.push("Date du ticket illisible : saisis-la.");
  const ttc = centimes(v.montant_ttc);
  if (ttc == null) erreurs.push("Montant TTC illisible sur le ticket : saisis-le (c'est le montant payé).");
  const ht = centimes(v.montant_ht);
  const tva = centimes(v.montant_tva);
  if (ht != null && tva != null && ttc != null && Math.abs(ht + tva - ttc) > 5) {
    avertissements.push(`HT + TVA (${((ht + tva) / 100).toFixed(2)} €) ne fait pas le TTC (${(ttc / 100).toFixed(2)} €) : vérifie les montants.`);
  }
  if (ht != null && ttc != null && ttc > 0 && ht > ttc) avertissements.push("Le montant HT dépasse le TTC : vérifie les montants.");
  if (!String(v.numero || "").trim()) avertissements.push("N° du ticket non lu : le ticket sera enregistré sans numéro.");

  if (v.nature === NATURE_CHANTIER) {
    if (!v.chantier_id) erreurs.push("Choisis le chantier.");
    const lignes = lignesARetenir(v.lignes);
    if (!lignes.length) erreurs.push("Ajoute au moins une ligne (article ou montant HT).");
    const sansPrix = lignes.filter((l) => prixLigne(l) == null).length;
    if (sansPrix) erreurs.push(`${sansPrix} ligne${sansPrix > 1 ? "s" : ""} sans prix HT illisible${sansPrix > 1 ? "s" : ""} : saisis le prix HT (sinon pas de coût chantier).`);
    const sansLot = v.chantier_id ? lignesChantierSansLot(lignes, () => v.chantier_id) : [];
    if (sansLot.length) erreurs.push(messageLotObligatoire(sansLot.length));
    if (ht == null) avertissements.push("Montant HT total non lu : le coût chantier sera la somme des lignes.");
    else if (lignes.length && !sansPrix) {
      const e = ecartLignesDocument(lignes.map((l) => ({ ...l, prix_total: prixLigne(l) })), ht / 100);
      if (e.statut === "lignes_au_dessus" || e.statut === "lignes_en_dessous") avertissements.push(`La somme des lignes (${Number(e.somme).toFixed(2)} € HT) ne fait pas le total HT du ticket (${(ht / 100).toFixed(2)} €).`);
    }
  } else if (v.nature === NATURE_FRAIS_GENERAUX) {
    if (!v.categorie_fg) erreurs.push("Choisis la catégorie de frais généraux.");
    else if (!estCategorieFg(v.categorie_fg)) erreurs.push(`Catégorie inconnue : ${v.categorie_fg}.`);
    if (ht == null) avertissements.push("Montant HT non lu : le ticket sera compté à part dans les frais généraux (jamais à 0 €).");
  } else {
    erreurs.push("Choisis : ticket de chantier ou de frais généraux.");
  }
  return { ok: erreurs.length === 0, erreurs, avertissements };
}

const exigerControle = (v) => {
  const c = controlerTicket(v);
  if (!c.ok) throw new Error(c.erreurs.join(" "));
};

/**
 * En-tête `commandes` d'un ticket de chantier : achat comptoir déjà payé,
 * comme un ticket saisi dans « Saisie commande » (statut_facturation
 * « facture » = payé, le ticket fait office de facture).
 * `fournisseur` : { id, nom, regles_numero } reconnu, ou null (nom libre).
 */
export function commandeTicketChantier(v, { fournisseur = null, saisiPar = null, photoUrl = null } = {}) {
  exigerControle({ ...v, nature: NATURE_CHANTIER });
  const numero = String(v.numero || "").trim();
  const complet = !!numero && lignesARetenir(v.lignes).every((l) => prixLigne(l) != null) && !!v.chantier_id;
  return {
    type_evenement: "comptoir",
    doc_type: TYPE_TICKET,
    doc_numero: numero || null,
    numero_normalise: numeroNormalise(numero, fournisseur?.regles_numero || {}),
    numero_en_attente: false,
    numero_commande_fournisseur: null,
    livre_bon_commande_id: null,
    fournisseur_id: fournisseur?.id || null,
    fournisseur_nom: fournisseur?.nom || String(v.commercant).trim(),
    date_doc: v.date,
    montant_ht: nombreSaisi(v.montant_ht),
    montant_tva: montant(v.montant_tva),
    montant_ttc: montant(v.montant_ttc),
    photo_url: photoUrl || null,
    saisi_par: saisiPar,
    statut_completude: complet ? "complete" : "a_completer",
    statut_facturation: "facture",
    notes: String(v.notes || "").trim() || null,
    source: "mobile",
  };
}

/**
 * Lignes `commande_lignes` d'un ticket de chantier — mêmes règles que
 * « Saisie commande » (CaptureCommandeMobile.jsx, enregistrer) : un ticket
 * est payé, son prix est donc verrouillé (coût définitif).
 */
export function lignesTicketChantier(v, { commandeId, phasageId = null } = {}) {
  return lignesARetenir(v.lignes).map((l) => {
    const pu = nombreSaisi(l.prix_unitaire);
    const pt = nombreSaisi(l.prix_total);
    const q = nombreSaisi(l.quantite);
    return {
      commande_id: commandeId,
      libelle: String(l.libelle || "").trim() || "",
      reference: String(l.reference || "").trim() || null,
      quantite: q,
      unite: l.unite || "U",
      prix_unitaire: pu,
      prix_total: pt != null ? pt : (pu != null && q != null ? pu * q : null),
      prix_verrouille: true,
      chantier_id: v.chantier_id || null,
      phasage_id: phasageId,
      lot_id: l.lot_id || null,
      nature: natureSaisie(l.nature),
    };
  });
}

/**
 * Ligne `factures` d'un ticket de frais généraux : nature frais_generaux
 * (tâche 6), type_document « ticket », validé à l'enregistrement (l'admin vient
 * de le vérifier). Aucun BL, aucun frais, aucun coût chantier.
 */
export function factureTicketFg(v, { fournisseur = null, saisiPar = null, fichiers = [], extraction = null } = {}) {
  exigerControle({ ...v, nature: NATURE_FRAIS_GENERAUX });
  return {
    nature: NATURE_FRAIS_GENERAUX,
    categorie_fg: v.categorie_fg,
    type_document: TYPE_TICKET,
    fournisseur_id: fournisseur?.id || null,
    fournisseur_nom: fournisseur?.nom || String(v.commercant).trim(),
    numero: String(v.numero || "").trim() || null,
    date_facture: v.date,
    date_echeance: null,
    periode: null,
    montant_ht: montant(v.montant_ht),
    montant_tva: montant(v.montant_tva),
    montant_ttc: montant(v.montant_ttc),
    frais_ht: null,
    fichiers: Array.isArray(fichiers) ? fichiers : [],
    extraction: extraction ?? null,
    notes: String(v.notes || "").trim() || null,
    photo_url: null,
    statut: STATUT_FG.validee,
    statut_rapprochement: STATUT_FG.validee,
    saisi_par: saisiPar,
  };
}

/**
 * Catégorie proposée pour un ticket de frais généraux : celle du dernier
 * ticket / facture de frais généraux du même fournisseur (id) ou, sans
 * fournisseur reconnu, du même nom de commerçant.
 */
export function categorieProposeeTicket({ fournisseurId = "", commercant = "", factures = [] } = {}) {
  const nom = normFournisseur(commercant);
  const memes = (factures || []).filter((f) => f?.nature === NATURE_FRAIS_GENERAUX && estCategorieFg(f.categorie_fg)
    && (fournisseurId ? f.fournisseur_id === fournisseurId : (!!nom && normFournisseur(f.fournisseur_nom) === nom)));
  if (!memes.length) return null;
  const cle = (f) => `${f.date_facture || "0000-00-00"}|${f.created_at || ""}`;
  const d = memes.reduce((a, b) => (cle(b) > cle(a) ? b : a));
  return { categorie: d.categorie_fg, libelle: libelleCategorieFg(d.categorie_fg) };
}

// ─── LISTE DES TICKETS SAISIS ────────────────────────────────────────────────

/**
 * Tous les tickets, quelle que soit leur porte d'entrée (ce bouton ou
 * « Saisie commande ») : tickets de chantier (`commandes`, doc_type ticket,
 * non remplacés) et tickets de frais généraux (`factures`, type ticket).
 * Coût chantier HT = Σ des lignes rattachées à un chantier — exactement ce que
 * le service de coût lit ; une ligne sans prix est comptée à part.
 */
export function ticketsDepuisDonnees({ commandes = [], factures = [] } = {}) {
  const out = [];
  for (const c of commandes || []) {
    if (c?.doc_type !== TYPE_TICKET || c.remplace_par_id) continue;
    const lignes = Array.isArray(c.lignes) ? c.lignes : [];
    const surChantier = lignes.filter((l) => l.chantier_id);
    const avecPrix = surChantier.filter((l) => centimes(l.prix_total) != null);
    out.push({
      id: `c-${c.id}`, origine: "commande", sourceId: c.id, nature: NATURE_CHANTIER,
      date: dateIso(c.date_doc) || null,
      commercant: c.fournisseur_nom || "", numero: c.doc_numero || "",
      montantTtc: montant(c.montant_ttc), montantHt: montant(c.montant_ht),
      coutChantier: avecPrix.length ? avecPrix.reduce((s, l) => s + centimes(l.prix_total), 0) / 100 : null,
      lignesSansPrix: surChantier.length - avecPrix.length,
      lignesSansChantier: lignes.length - surChantier.length,
      chantiers: [...new Set(surChantier.map((l) => String(l.chantier_id)))],
      categorie: null, saisiPar: c.saisi_par || null, photoUrl: c.photo_url || null, fichiers: [],
      creeLe: c.created_at || null,
    });
  }
  for (const f of factures || []) {
    if (f?.type_document !== TYPE_TICKET) continue;
    out.push({
      id: `f-${f.id}`, origine: "facture", sourceId: f.id, nature: f.nature === NATURE_FRAIS_GENERAUX ? NATURE_FRAIS_GENERAUX : NATURE_CHANTIER,
      date: dateIso(f.date_facture) || null,
      commercant: f.fournisseur_nom || "", numero: f.numero || "",
      montantTtc: montant(f.montant_ttc), montantHt: montant(f.montant_ht),
      coutChantier: null, lignesSansPrix: 0, lignesSansChantier: 0, chantiers: [],
      categorie: f.categorie_fg || null, saisiPar: f.saisi_par || null, photoUrl: null,
      fichiers: Array.isArray(f.fichiers) ? f.fichiers : [], creeLe: f.created_at || null,
    });
  }
  return out.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || String(b.creeLe || "").localeCompare(String(a.creeLe || "")));
}

export const moisTicket = (t) => (t?.date ? t.date.slice(0, 7) : null);

/** Filtre par mois ("AAAA-MM" ou "sans_date") et nature (vide = tous). */
export function filtrerTickets(tickets = [], { mois = "", nature = "" } = {}) {
  return (tickets || []).filter((t) => {
    if (nature && t.nature !== nature) return false;
    if (mois) {
      const m = moisTicket(t);
      if (mois === "sans_date" ? m != null : m !== mois) return false;
    }
    return true;
  });
}

/** Mois présents, plus récent d'abord ; "sans_date" en dernier s'il y en a. */
export function moisDisponiblesTickets(tickets = []) {
  const mois = [...new Set((tickets || []).map(moisTicket).filter(Boolean))].sort().reverse();
  return (tickets || []).some((t) => moisTicket(t) == null) ? [...mois, "sans_date"] : mois;
}

/**
 * Regroupe par mois (plus récent d'abord). Totaux TTC (montant payé) : un
 * ticket sans TTC lu est COMPTÉ à part (sansTtc), jamais comme 0 €.
 */
export function regrouperTickets(tickets = []) {
  const map = new Map();
  for (const t of tickets || []) {
    const m = moisTicket(t) || "sans_date";
    if (!map.has(m)) map.set(m, { mois: m, tickets: [], ttc: 0, sansTtc: 0, chantier: 0, fg: 0 });
    const g = map.get(m);
    g.tickets.push(t);
    const c = centimes(t.montantTtc);
    if (c == null) g.sansTtc += 1; else g.ttc += c;
    if (t.nature === NATURE_FRAIS_GENERAUX) g.fg += 1; else g.chantier += 1;
  }
  const ordre = (m) => (m === "sans_date" ? "" : m);
  const groupes = [...map.values()].sort((a, b) => ordre(b.mois).localeCompare(ordre(a.mois)))
    .map((g) => ({ mois: g.mois, tickets: g.tickets, totalTtc: g.ttc / 100, sansTtc: g.sansTtc, nbChantier: g.chantier, nbFraisGeneraux: g.fg }));
  return {
    groupes,
    totalTtc: groupes.reduce((n, g) => n + Math.round(g.totalTtc * 100), 0) / 100,
    sansTtc: groupes.reduce((n, g) => n + g.sansTtc, 0),
    nombre: groupes.reduce((n, g) => n + g.tickets.length, 0),
  };
}

/**
 * Doublons possibles avant enregistrement : même n° chez le même commerçant,
 * ou même commerçant + même TTC (ou même HT) + même date. Proposer, jamais
 * imposer : l'écran demande confirmation.
 */
export function doublonsTicket(v = {}, tickets = []) {
  const nom = normFournisseur(v.commercant);
  const num = String(v.numero || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const ttc = centimes(v.montant_ttc);
  const ht = centimes(v.montant_ht);
  return (tickets || []).filter((t) => {
    if (!nom || normFournisseur(t.commercant) !== nom) return false;
    const tn = String(t.numero || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    if (num && tn && tn === num) return true;
    if (!v.date || t.date !== v.date) return false;
    return (ttc != null && centimes(t.montantTtc) === ttc) || (ht != null && centimes(t.montantHt) === ht);
  });
}

/**
 * Message affiché quand un ticket ressemble à un ticket déjà enregistré
 * (doublonsTicket). Rien n'est créé tant que l'utilisateur ne confirme pas
 * explicitement (second appui « Enregistrer quand même »).
 */
export function messageDoublonTicket(doublons = []) {
  const d = (doublons || [])[0];
  if (!d) return "";
  const date = d.date ? d.date.split("-").reverse().join("/") : "date inconnue";
  const ttc = d.montantTtc != null ? ` (${Number(d.montantTtc).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} € TTC)` : "";
  return `Doublon possible : un ticket ${d.commercant || "de ce commerçant"} du ${date}${ttc} est déjà enregistré. Rien n'a été créé.`;
}
