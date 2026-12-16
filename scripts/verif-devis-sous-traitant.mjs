// Vérification : devis du sous-traitant déposé dans le bloc « Exécution » de la
// fiche chantier (décision de François : « Montant global »).
//
// Exemple issu des tests, données fictives : lectures, montants, chemins et
// noms de fichiers sont inventés pour le contrôle des règles.
//
//   - le total HT lu est PROPOSÉ (arrondi au centime), jamais écrit seul ;
//   - total absent, illisible, négatif, nul ou absurde → aucune proposition et
//     le message « Total HT non lu sur le devis : saisissez-le. » ;
//   - le montant confirmé suit les mêmes bornes ;
//   - la fiche du devis n'écrit jamais montant_sous_traite_ht ;
//   - branchements : le bloc lit le module, n'écrit le montant qu'au clic
//     « Confirmer ce montant », range le fichier dans chantier-documents et
//     réutilise la lecture analyse-facture sans la modifier ;
//   - le sous-traitant n'y a pas accès : ses fonctions ne lisent pas `donnees`.
//
//   node scripts/verif-devis-sous-traitant.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  propositionMontantDevis, confirmationMontant, champsDepotDevis, devisDuChantier, messageEchecLecture,
  dossierDevisSousTraitant, fichierDevisAccepte, fichierDevisLisible, montantVersSaisie, libelleDepot,
  MESSAGE_TOTAL_NON_LU, MESSAGE_MONTANT_NEGATIF, MESSAGE_MONTANT_NUL, MESSAGE_MONTANT_ABSURDE,
  MESSAGE_SAISIE_INVALIDE, CLE_DEVIS_SOUS_TRAITANT, MONTANT_DEVIS_MAX,
} from "../src/Renovation/devisSousTraitant.mjs";
import { versChampsChantier } from "../src/Renovation/chantiersTables.mjs";

let nb = 0;
const ok = (c, msg) => { assert.ok(c, msg); nb++; };
const egal = (a, b, msg) => { assert.equal(a, b, msg); nb++; };
const lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");

// ─── 1. Proposition du montant ──────────────────────────────────────────────
{
  const p = propositionMontantDevis({ montant_ht: 13500, incertitudes: [] });
  ok(p.ok, "total lu → proposition");
  egal(p.montant, 13500, "montant proposé = total lu");
  egal(p.saisie, "13500", "saisie pré-remplie");
  const c = propositionMontantDevis({ montant_ht: 655.204 });
  egal(c.montant, 655.2, "arrondi au centime");
  egal(c.saisie, "655,2", "virgule décimale");
  const t = propositionMontantDevis({ montant_ht: "13 500,50 €" });
  egal(t.montant, 13500.5, "total lu en texte français accepté");
  const i = propositionMontantDevis({ montant_ht: 1200, incertitudes: ["document = devis, pas une facture", "", null] });
  ok(i.ok, "incertitudes n'empêchent pas la proposition");
  egal(i.incertitudes.length, 1, "incertitudes vides écartées");
}

// ─── 2. Refus : total non lu ou absurde → message, jamais de chiffre ────────
for (const [lecture, motif] of [
  [{ montant_ht: null }, null],
  [{}, null],
  [null, null],
  [{ montant_ht: "" }, null],
  [{ montant_ht: "environ douze mille" }, null],
  [{ montant_ht: Number.NaN }, null],
  [{ montant_ht: -2500 }, MESSAGE_MONTANT_NEGATIF],
  [{ montant_ht: "-2500" }, MESSAGE_MONTANT_NEGATIF],
  [{ montant_ht: 0 }, MESSAGE_MONTANT_NUL],
  [{ montant_ht: MONTANT_DEVIS_MAX + 1 }, MESSAGE_MONTANT_ABSURDE],
  [{ montant_ht: 1e12 }, MESSAGE_MONTANT_ABSURDE],
]) {
  const p = propositionMontantDevis(lecture);
  ok(!p.ok, `aucune proposition pour ${JSON.stringify(lecture)}`);
  ok(p.message.includes(MESSAGE_TOTAL_NON_LU), `message « total HT non lu » pour ${JSON.stringify(lecture)}`);
  ok(!("montant" in p), "aucun montant inventé");
  if (motif) ok(p.message.startsWith(motif), `motif dit : ${motif}`);
}
// Aucun calcul de repli : un TTC ou des lignes ne remplacent jamais le total HT.
ok(!propositionMontantDevis({ montant_ht: null, montant_ttc: 16200, bls: [{ montant_ht: 13500 }] }).ok, "pas de repli sur le TTC ni les lignes");
egal(MESSAGE_TOTAL_NON_LU, "Total HT non lu sur le devis : saisissez-le.", "texte du message");
ok(messageEchecLecture("Le document n'a pas pu être lu par l'IA : erreur 403.").startsWith(MESSAGE_TOTAL_NON_LU), "échec de lecture → même message");
ok(messageEchecLecture("erreur 403.").includes("(erreur 403)"), "raison de l'échec conservée");
egal(messageEchecLecture(""), MESSAGE_TOTAL_NON_LU, "échec sans raison");

// ─── 3. Confirmation par l'utilisateur ──────────────────────────────────────
{
  const v = confirmationMontant("13 500,00");
  ok(v.ok, "saisie confirmée");
  egal(v.champs.montant_sous_traite_ht, 13500, "montant écrit = montant confirmé");
  egal(Object.keys(v.champs).join(","), "montant_sous_traite_ht", "seul le montant est écrit");
  egal(confirmationMontant("655,2").champs.montant_sous_traite_ht, 655.2, "décimales");
  for (const s of ["", "  ", "abc", "-100", "- 100", "0", "0,00", String(MONTANT_DEVIS_MAX + 1)]) {
    ok(!confirmationMontant(s).ok, `saisie refusée : « ${s} »`);
  }
  egal(confirmationMontant("abc").erreur, MESSAGE_SAISIE_INVALIDE, "message de saisie illisible");
}

// ─── 4. Fiche du devis : jamais le montant du contrat ───────────────────────
{
  const depot = { path: "sous-traitance-devis/ch-fictif/1_devis.pdf", nom: "devis.pdf", taille: 1234, type: "application/pdf" };
  const champs = champsDepotDevis({ depot, deposeLe: "2026-12-16T09:00:00.000Z", deposePar: "Conducteur fictif", montantLu: 13500 });
  ok(champs && champs[CLE_DEVIS_SOUS_TRAITANT], "fiche du devis produite");
  ok(!("montant_sous_traite_ht" in champs), "le dépôt n'écrit pas le montant du contrat");
  egal(champs[CLE_DEVIS_SOUS_TRAITANT].montant_lu, 13500, "total lu gardé pour trace");
  egal(champsDepotDevis({ depot, montantLu: -5 })[CLE_DEVIS_SOUS_TRAITANT].montant_lu, null, "total absurde non gardé");
  egal(champsDepotDevis({ depot: { path: "" } }), null, "pas de chemin → rien");

  const chantier = { id: "ch-fictif", nom: "Chantier fictif", mode_execution: "sous_traite", montant_sous_traite_ht: null, ...champs };
  const d = devisDuChantier(chantier);
  egal(d.chemin, depot.path, "fiche relue");
  egal(d.montantLu, 13500, "total lu relu");
  egal(libelleDepot(d), "déposé le 16/12/2026 par Conducteur fictif", "libellé de dépôt");
  egal(devisDuChantier({ id: "x" }), null, "aucun devis → null");
  egal(devisDuChantier({ [CLE_DEVIS_SOUS_TRAITANT]: { chemin: " " } }), null, "fiche vide → null");

  // Rangement en base : dans `donnees` (jsonb), le montant du contrat reste vide.
  const ligne = versChampsChantier(chantier);
  ok(ligne.donnees && ligne.donnees[CLE_DEVIS_SOUS_TRAITANT], "fiche rangée dans donnees");
  egal(ligne.montant_sous_traite_ht ?? null, null, "montant du contrat inchangé par le dépôt");
}

// ─── 5. Fichiers et dossier ─────────────────────────────────────────────────
egal(dossierDevisSousTraitant("ch-fictif"), "sous-traitance-devis/ch-fictif", "dossier du devis");
egal(dossierDevisSousTraitant(""), null, "pas de chantier → pas de dossier");
egal(dossierDevisSousTraitant("a/../b"), "sous-traitance-devis/a_b", "dossier nettoyé");
ok(fichierDevisAccepte({ name: "devis.pdf", type: "application/pdf" }), "PDF accepté");
ok(fichierDevisAccepte({ name: "photo.jpg", type: "image/jpeg" }), "photo acceptée");
ok(!fichierDevisAccepte({ name: "devis.xlsx", type: "application/vnd.ms-excel" }), "tableur refusé");
ok(fichierDevisLisible({ name: "devis.PDF", type: "" }), "PDF lisible");
ok(!fichierDevisLisible({ name: "photo.heic", type: "image/heic" }), "HEIC non lisible : le dire");
egal(montantVersSaisie(null), "", "montant vide");

// ─── 6. Branchements ────────────────────────────────────────────────────────
{
  const bloc = lire("src/Renovation/BlocExecutionChantier.jsx");
  ok(bloc.includes('from "./devisSousTraitant.js"'), "le bloc lit le module");
  ok(bloc.includes("analyserFactureAvecRepli"), "lecture par analyse-facture réutilisée");
  ok(bloc.includes("uploadDocumentChantier") && bloc.includes("urlDocumentChantier"), "bucket chantier-documents (URL signée)");
  ok(bloc.includes("Confirmer ce montant"), "bouton de confirmation");
  // Le montant n'est écrit qu'à partir de confirmationMontant (clic de l'utilisateur).
  const devisBloc = bloc.slice(bloc.indexOf("function DevisSousTraitant"), bloc.indexOf("export default function BlocExecutionChantier"));
  ok(!/montant_sous_traite_ht\s*:/.test(devisBloc), "aucune écriture directe du montant dans le bloc devis");
  egal((devisBloc.match(/confirmationMontant\(/g) || []).length, 1, "une seule voie d'écriture du montant");
  ok(lire("src/Renovation/devisSousTraitant.js").includes('export * from "./devisSousTraitant.mjs"'), "façade front");
  const pur = lire("src/Renovation/devisSousTraitant.mjs");
  ok(!/supabase|Date\.now|new Date/.test(pur.replace(/^\/\/.*$/gm, "")), "module pur : ni Supabase ni horloge");
  ok(lire("src/Renovation/PageChantiers.jsx").includes("auteur={profil?.nom || null}"), "auteur du dépôt transmis");
  ok(lire("src/Renovation/journalMaj.js").includes("devis du sous-traitant"), "entrée au journal des mises à jour");
  // Le sous-traitant ne lit pas la colonne donnees (fonctions de son espace).
  const migrations = readdirSync(new URL("../supabase/migrations/", import.meta.url))
    .filter((f) => f.endsWith(".sql"))
    .map((f) => lire(`supabase/migrations/${f}`))
    .filter((sql) => /function\s+public\.sous_traitant_(mes_chantiers|chantier)\s*\(/i.test(sql));
  ok(migrations.length > 0, "fonctions de l'espace sous-traitant trouvées");
  for (const sql of migrations) ok(!/\bdonnees\b/.test(sql), "l'espace sous-traitant ne lit pas donnees");
}

console.log(`OK — devis du sous-traitant : ${nb} contrôles (données fictives).`);
