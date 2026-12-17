// Vérification : la page « Validation fin de journée » montre TOUT le contenu
// d'un compte rendu sans l'ouvrir (demande de François du 17/12/2026) —
// toutes les photos (plus de limite à 4), remarque générale, remarques des
// tâches, quantités posées, matériel demandé ; lecture impossible dite en clair.
// Exemple issu des tests, données fictives : « Ouvrier A », chantier « C1 ».
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  photosCompteRendu, legendePhoto, notesTaches, jourParis, materielDuRapport, contenuCompteRendu,
} from "../src/Renovation/contenuCompteRenduV1.mjs";

let nbOk = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); nbOk++; };
const ok = (v, m) => { assert.ok(v, m); nbOk++; };

// ── Données fictives ────────────────────────────────────────────────────────
const rapport = {
  id: "r1", ouvrier: "Ouvrier A", chantier_id: "C1", chantier_nom: "Chantier fictif", date_rapport: "17/12/2026",
  remarque: "RAS, livraison placo demain",
  photos_fin_journee: ["soir1.jpg"],
  photos_chantier: ["g1.jpg", "g2.jpg", "soir1.jpg"],
  taches: [
    { planifie: "Bandes", statut: "en_cours", avancement: 50, heures_reelles: 4, remarque: "2e passe à faire",
      photos: ["t1.jpg", "t2.jpg", "g1.jpg"], photos_apres: ["t2.jpg"] },
    { planifie: "Carrelage", statut: "faite", heures_reelles: 3, quantite_jour: 12.5, unite: "m²", photos: ["t3.jpg", "t4.jpg"] },
    { planifie: "Nettoyage", statut: "faite", heures_reelles: 1 },
    { planifie: "Plinthes", statut: "en_cours", heures_reelles: 1, photo_apres_manquante: true },
  ],
};

// Photos : toutes, sans doublon, dans l'ordre fin de journée → générales → tâches.
const ph = photosCompteRendu(rapport);
eq(ph.map(p => p.url), ["soir1.jpg", "g1.jpg", "g2.jpg", "t1.jpg", "t2.jpg", "t3.jpg", "t4.jpg"], "7 photos, plus de limite à 4, doublons retirés");
eq(ph[0].origine, "fin_journee", "photo du soir reconnue");
eq(ph.find(p => p.url === "t2.jpg"), { url: "t2.jpg", origine: "tache", tache: "Bandes", apres: true }, "photo « après » rattachée à sa tâche");
eq(legendePhoto(ph[0]), "Photo de fin de journée", "légende soir");
eq(legendePhoto(ph[1]), "Photo générale du chantier", "légende générale");
eq(legendePhoto(ph[4]), "Photo « après » — Bandes", "légende photo après");
eq(photosCompteRendu({ photos_chantier: null, taches: "x" }), [], "colonnes vides ou abîmées : aucune photo, pas d'erreur");

// Remarques des tâches : seules celles qui portent une information.
const notes = notesTaches(rapport);
eq(notes.map(n => n.nom), ["Bandes", "Carrelage", "Plinthes"], "tâche sans rien à dire non listée");
eq(notes[0].texte, "2e passe à faire", "remarque de tâche");
eq(notes[1].quantite, "Posé : 12,5 m²", "quantité posée, même format que l'e-mail");
ok(notes[2].photoApresManquante, "photo « après » manquante signalée");

// Matériel demandé : même chantier, même ouvrier, même jour à Paris.
eq(jourParis("2026-12-16T23:30:00Z"), "2026-12-17", "23h30 UTC en hiver = lendemain à Paris");
eq(jourParis("pas une date"), null, "date illisible → inconnue");
const besoins = [
  { chantier_id: "C1", ouvrier_demandeur: "ouvrier a", article: "Vis placo", quantite: "2", unite: "boîtes", statut: "traite", created_at: "2026-12-17T09:00:00Z" },
  { chantier_id: "C1", ouvrier_demandeur: "Ouvrier B", article: "Colle", quantite: "1", statut: "traite", created_at: "2026-12-17T09:00:00Z" },
  { chantier_id: "C2", ouvrier_demandeur: "Ouvrier A", article: "Enduit", quantite: "1", statut: "traite", created_at: "2026-12-17T09:00:00Z" },
  { chantier_id: "C1", ouvrier_demandeur: "Ouvrier A", article: "Bande", quantite: "3", statut: "annule", created_at: "2026-12-16T09:00:00Z" },
];
const mat = materielDuRapport(besoins, rapport, "2026-12-17");
eq(mat, [{ article: "Vis placo", quantite: "2", unite: "boîtes", statut: "traité", photo: null }], "seule la demande du même ouvrier, chantier et jour");

// Contenu complet.
const c = contenuCompteRendu(rapport, { besoins, jourISO: "2026-12-17" });
eq(c.remarque.texte, "RAS, livraison placo demain", "remarque générale");
eq(c.photos.length, 7, "toutes les photos");
eq(c.materiel.length, 1, "matériel du compte rendu");
ok(!c.vide && !c.materielInconnu, "contenu présent");
const inconnu = contenuCompteRendu(rapport, { besoins: null, jourISO: "2026-12-17" });
ok(inconnu.materielInconnu && inconnu.materiel.length === 0, "lecture du matériel impossible : dit comme tel, pas « aucun matériel »");
ok(contenuCompteRendu({ taches: [{ planifie: "X", heures_reelles: 2 }] }).vide, "compte rendu sans écrit ni photo : vide");

// ── Branchement à l'écran ───────────────────────────────────────────────────
const VJ = readFileSync(new URL("../src/Renovation/ValidationJournee.jsx", import.meta.url), "utf8");
const V = readFileSync(new URL("../src/Renovation/Validation.jsx", import.meta.url), "utf8");
ok(!/slice\(0, 4\)/.test(VJ), "plus de limite à 4 photos sur la ligne");
ok(/contenuCompteRendu\(r, \{ besoins, jourISO \}\)/.test(VJ) && /<Ecrits contenu=\{contenu\}/.test(VJ) && /<Photos photos=\{contenu\.photos\}/.test(VJ), "la ligne affiche écrits et photos");
ok(/<Visionneuse /.test(VJ) && /ArrowRight/.test(VJ) && /Escape/.test(VJ), "visionneuse avec flèches et Échap");
ok((VJ.match(/besoins=\{besoins\} jourISO=\{dateFilter\}/g) || []).length === 2, "comptes rendus à valider ET validés");
ok(/from\("besoins"\)/.test(V) && /setBesoinsJour\(bErr \? null/.test(V), "matériel chargé, échec → inconnu");
ok(/materiel=\{besoinsJour === null \? null : materielDuRapport\(besoinsJour, opened, dateFilter\)\}/.test(V), "matériel aussi dans le détail");
ok(/Demandes de matériel illisibles pour le moment/.test(V) && /Demandes de matériel illisibles pour le moment/.test(VJ), "impossibilité visible");
const F = readFileSync(new URL("../src/Renovation/contenuCompteRenduV1.js", import.meta.url), "utf8");
ok(/export \* from "\.\/contenuCompteRenduV1\.mjs"/.test(F), "façade front");
const M = readFileSync(new URL("../src/Renovation/contenuCompteRenduV1.mjs", import.meta.url), "utf8");
ok(!/supabase|Date\.now|new Date\(\)/.test(M.replace(/^\s*\/\/.*$/gm, "")), "module pur : ni base ni horloge");

console.log(`verif-contenu-compte-rendu : ${nbOk} contrôles OK (données fictives)`);
