// src/Renovation/contenuCompteRenduV1.mjs — tout ce que l'ouvrier a envoyé
// dans un compte rendu, rassemblé pour être lu SANS l'ouvrir sur la page
// « Validation fin de journée » (demande de François du 17/12/2026 : il ne
// lit les comptes rendus que là, il doit y trouver toutes les données,
// photos comprises).
//
// Module PUR : aucune lecture de base, aucune horloge ; les données arrivent
// en paramètre. Façade front : contenuCompteRenduV1.js.
//
// Ce module n'invente rien : il relit les colonnes déjà écrites par le
// formulaire (photos_chantier, photos_fin_journee, photos de chaque tâche,
// remarque, dictée, remarque/motif/quantité de chaque tâche) et les demandes
// de matériel de la table besoins. Les textes viennent des mêmes fonctions
// que l'écran détaillé et l'e-mail (remarqueAffichee, explicationLigne,
// explicationDepassement, fmtQuantite) : même texte partout.
import { remarqueAffichee } from "./dicteeCrV1.mjs";
import { explicationLigne, explicationDepassement } from "./motifsCompteRendu.mjs";
import { fmtQuantite } from "./suiviQuantite.mjs";

const net = (s) => String(s ?? "").trim();
const arr = (v) => (Array.isArray(v) ? v : []);
const urlValide = (u) => typeof u === "string" && net(u) !== "";
const nomLigne = (t) => net(t?.proposition?.nom) || net(t?.planifie) || "(sans nom)";
const normNom = (s) => net(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Toutes les photos d'un compte rendu, sans doublon, dans l'ordre :
// fin de journée, photos générales du chantier, puis photos de chaque tâche.
// Chaque photo : { url, origine: "fin_journee" | "chantier" | "tache",
//                  tache: nom de la tâche ou null, apres: photo « après » }.
export function photosCompteRendu(rapport) {
  const vues = new Set();
  const out = [];
  const ajouter = (url, info) => {
    if (!urlValide(url) || vues.has(url)) return;
    vues.add(url);
    out.push({ url, ...info });
  };
  arr(rapport?.photos_fin_journee).forEach(u => ajouter(u, { origine: "fin_journee", tache: null, apres: false }));
  arr(rapport?.photos_chantier).forEach(u => ajouter(u, { origine: "chantier", tache: null, apres: false }));
  arr(rapport?.taches).forEach(t => {
    const apres = new Set(arr(t?.photos_apres));
    arr(t?.photos).forEach(u => ajouter(u, { origine: "tache", tache: nomLigne(t), apres: apres.has(u) }));
  });
  return out;
}

// Légende d'une photo, en clair.
export function legendePhoto(p) {
  if (!p) return "";
  if (p.origine === "fin_journee") return "Photo de fin de journée";
  if (p.origine === "chantier") return "Photo générale du chantier";
  return `${p.apres ? "Photo « après »" : "Photo"} — ${p.tache || "tâche"}`;
}

// Ce que l'ouvrier a écrit ou indiqué sur chaque tâche : remarque ou motif,
// motif de dépassement, quantité posée, photo « après » manquante.
// Seules les tâches qui portent au moins une de ces informations sortent.
export function notesTaches(rapport) {
  return arr(rapport?.taches).map(t => {
    const texte = explicationLigne(t);
    const depassement = explicationDepassement(t);
    const quantite = t?.quantite_jour != null && net(t?.unite) ? `Posé : ${fmtQuantite(t.quantite_jour)} ${net(t.unite)}` : null;
    const photoApresManquante = !!t?.photo_apres_manquante;
    if (!texte && !depassement && !quantite && !photoApresManquante) return null;
    return { nom: nomLigne(t), texte: texte || null, depassement: depassement || null, quantite, photoApresManquante };
  }).filter(Boolean);
}

// Jour (AAAA-MM-JJ) d'un horodatage, à l'heure de Paris.
export function jourParis(horodatage) {
  const d = new Date(horodatage);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

const LIBELLES_STATUT_BESOIN = { en_attente: "en attente", traite: "traité", annule: "annulé", commande: "commandé", livre: "livré", refuse: "refusé" };

// Matériel demandé par l'ouvrier sur le chantier du compte rendu, le jour du
// compte rendu (heure de Paris). Les demandes ne sont pas rattachées au
// compte rendu lui-même : on les retrouve par chantier, ouvrier et jour.
//   jourISO : date du compte rendu (AAAA-MM-JJ)
export function materielDuRapport(besoins, rapport, jourISO) {
  const ouvrier = normNom(rapport?.ouvrier);
  const chantier = String(rapport?.chantier_id ?? "");
  if (!ouvrier || !chantier || !jourISO) return [];
  return arr(besoins)
    .filter(b => String(b?.chantier_id ?? "") === chantier
      && normNom(b?.ouvrier_demandeur) === ouvrier
      && jourParis(b?.created_at) === jourISO)
    .map(b => ({
      article: net(b.article) || "(article sans nom)",
      quantite: net(b.quantite) || null,
      unite: net(b.unite) || null,
      statut: LIBELLES_STATUT_BESOIN[b.statut] || net(b.statut) || null,
      photo: urlValide(b.photo_url) ? b.photo_url : null,
    }));
}

// Tout le contenu d'un compte rendu, prêt à afficher.
//   → { photos, remarque, notes, materiel, materielInconnu, vide }
// materielInconnu : la lecture des demandes de matériel a échoué (besoins ===
// null) — l'écran le dit, au lieu de laisser croire qu'il n'y en a pas.
export function contenuCompteRendu(rapport, { besoins = [], jourISO = null } = {}) {
  const photos = photosCompteRendu(rapport);
  const remarque = remarqueAffichee(rapport);
  const notes = notesTaches(rapport);
  const materielInconnu = besoins === null;
  const materiel = materielInconnu ? [] : materielDuRapport(besoins, rapport, jourISO);
  return {
    photos, remarque, notes, materiel, materielInconnu,
    vide: photos.length === 0 && !remarque && notes.length === 0 && materiel.length === 0,
  };
}
