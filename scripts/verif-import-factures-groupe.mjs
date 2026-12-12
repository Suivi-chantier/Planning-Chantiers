// Vérifie l'import groupé de factures (projet import-factures-groupe, tâches 1 et 2) :
//   - règles pures : un PDF = une facture, lots de 3 lectures au plus, doublons
//     de fichier (empreinte) et de n° (fournisseur + n°), lecture impossible
//     gardée « illisible » avec sa raison, jamais 0 € ;
//   - migration : purement additive, policy RESTRICTIVE
//     profero_collaborateurs_seulement + copie exacte de la policy bureau_all
//     de `factures`, aucun bucket, aucun SECURITY DEFINER ;
//   - isolement : seule la liste « À attribuer » lit la nouvelle table, aucun
//     chiffre (tuiles, encours, coûts, frais généraux) ne la lit ;
//   - page : réservé aux administrateurs, base pas à jour → message clair ;
//   - tâche 2 : attribution une par une par les circuits existants (aucune
//     seconde lecture, même enregistrement, même refus de doublon), ligne
//     marquée attribuée (empreinte gardée), échec du marquage dit clairement,
//     migration additive (deux colonnes), code utilisable avant la migration.
//   - écran d'une facture : plus d'un PDF (admin) → import groupé proposé avant
//     toute analyse ; photos et autres rôles : comportement inchangé.
//   - avoir lu (montants recopiés en positif, signalé par la lecture) : badge
//     « Avoir », montant en crédit, jamais attribuable comme facture.
//   - tâche 3 : proposition d'après les factures déjà enregistrées du même
//     fournisseur (frais généraux · catégorie, ou chantier), jamais pour un
//     avoir, un doublon, une illisible ou un fournisseur non reconnu (raison
//     dite) ; attribution groupée réservée aux lignes proposées « Frais
//     généraux » (première facture d'un fournisseur : une par une), par
//     l'enregistrement existant, une erreur n'arrête pas les autres, bilan
//     ligne par ligne ; aucune ligne sans n°, date ou montant (jamais 0).
//   - tâche 4 : même détection d'avoir (detectionAvoir.mjs) dans la saisie
//     unitaire « Nouvelle facture » (chantier, frais généraux) et « Scanner un
//     document » : encadré rouge, montant en crédit, enregistrement bloqué
//     (écran ET couche données) ; « Ce n'est pas un avoir » seulement si le
//     seul signe est une remarque de la lecture, jamais un montant négatif.
//   - tâche 6 : facture en devise étrangère (detectionDevise.mjs) : badge et
//     montant « à convertir » dans la liste, jamais cochable en attribution
//     groupée, encadré orange + case « J'ai saisi les montants en euros »
//     obligatoire (écran ET couche données), jamais de conversion ni de taux.
//   - tâche 5 : après une attribution réussie depuis « À attribuer », la
//     fenêtre « Paiement trouvé » de Scanner un document
//     (PropositionPaiementScan, inchangé, administrateurs seulement) ; jamais
//     après un doublon refusé ou un échec ; attribution groupée : pas de
//     fenêtres enchaînées, bouton « Chercher le paiement » par facture du bilan.
// Aucun réseau, aucune base : exemples issus des tests, données fictives.
//   node scripts/verif-import-factures-groupe.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as G from "../src/Renovation/importFacturesGroupe.mjs";
import * as D from "../src/Renovation/detectionAvoir.mjs";
import * as V from "../src/Renovation/detectionDevise.mjs";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
const sansCommentairesSql = (s) => s.replace(/--.*$/gm, "");

const cas = [];
const test = (nom, f) => cas.push([nom, f]);

const H = (c) => c.repeat(64); // empreinte fictive
const LECTURE_OK = { fournisseur: "FLEET PRO", tva_fournisseur: "FR00123456789", numero: "F-2026-118", date_facture: "2026-11-19", montant_ht: 120.5, montant_tva: 24.1, montant_ttc: 144.6 };

test("1. module pur + façade", () => {
  const pur = sansCommentaires(lire("src/Renovation/importFacturesGroupe.mjs"));
  assert.ok(!/supabase|new Date\(|Date\.now\(|localStorage|fetch\(|crypto\./.test(pur), "ni base, ni horloge, ni effet de bord");
  assert.match(lire("src/Renovation/importFacturesGroupe.js"), /export \* from "\.\/importFacturesGroupe\.mjs";/);
});

test("2. un PDF = une facture ; les autres fichiers sont refusés", () => {
  const { pdf, refuses } = G.trierFichiersDeposes([
    { name: "HYPER U - 19_11 - 5042 - 17.54€.pdf", type: "application/pdf" },
    { name: "FACTURE.PDF", type: "" },
    { name: "photo.jpg", type: "image/jpeg" },
  ]);
  assert.deepEqual(pdf.map(f => f.name), ["HYPER U - 19_11 - 5042 - 17.54€.pdf", "FACTURE.PDF"]);
  assert.deepEqual(refuses.map(f => f.name), ["photo.jpg"]);
});

test("3. lots de 3 lectures au plus (70 fichiers → 24 lots)", () => {
  assert.equal(G.LECTURES_SIMULTANEES, 3);
  const lots = G.decouperEnLots(Array.from({ length: 70 }, (_, i) => i));
  assert.equal(lots.length, 24);
  assert.ok(lots.every(l => l.length <= 3));
  assert.deepEqual(lots.at(-1), [69]);
  assert.deepEqual(lots.flat(), Array.from({ length: 70 }, (_, i) => i));
  assert.deepEqual(G.decouperEnLots([]), []);
});

test("4. doublon de fichier : même empreinte → pas de nouvel envoi, signalé", () => {
  const f = [
    { cle: "HYPER U - 19_11 - 5042 - 17.54€.pdf", empreinte: H("a") },
    { cle: "HYPER U - 19_11 - 5042 - 17.54€ (1).pdf", empreinte: H("a") },
    { cle: "deja.pdf", empreinte: H("b") },
    { cle: "nouvelle.pdf", empreinte: H("c") },
  ];
  const r = G.separerDoublonsFichier(f, [H("b")]);
  assert.deepEqual(r.aEnvoyer.map(x => x.cle), ["HYPER U - 19_11 - 5042 - 17.54€.pdf", "nouvelle.pdf"]);
  assert.deepEqual(r.doublons.map(d => [d.fichier.cle, d.motif]), [["HYPER U - 19_11 - 5042 - 17.54€ (1).pdf", "meme_import"], ["deja.pdf", "deja_importe"]]);
  assert.ok(G.empreinteValide(H("a")) && !G.empreinteValide("ABC") && !G.empreinteValide(H("A")));
});

test("5. doublon par fournisseur + n° : facture enregistrée ou autre ligne de la liste", () => {
  const ex = {
    factures: [{ id: "f1", fournisseur_id: "four-1", numero: " f-2026-118 " }, { id: "f2", fournisseur_id: "four-2", numero: "X" }],
    aAttribuer: [{ id: "a1", fournisseur_id: "four-1", numero: "F-2026-118" }, { id: "a2", fournisseur_id: "four-2", numero: "Y" }],
  };
  assert.deepEqual(G.chercherDoublonNumero({ fournisseur_id: "four-1", numero: "F-2026-118" }, ex), { doublon_facture_id: "f1", doublon_a_attribuer_id: "a1" });
  assert.deepEqual(G.chercherDoublonNumero({ fournisseur_id: "four-2", numero: "y" }, ex), { doublon_facture_id: null, doublon_a_attribuer_id: "a2" });
  assert.deepEqual(G.chercherDoublonNumero({ fournisseur_id: "four-3", numero: "X" }, ex), { doublon_facture_id: null, doublon_a_attribuer_id: null }, "autre fournisseur : pas un doublon");
  assert.deepEqual(G.chercherDoublonNumero({ fournisseur_id: null, numero: "X" }, ex), { doublon_facture_id: null, doublon_a_attribuer_id: null }, "fournisseur non reconnu : aucune comparaison");
  assert.deepEqual(G.chercherDoublonNumero({ fournisseur_id: "four-1", numero: "" }, ex), { doublon_facture_id: null, doublon_a_attribuer_id: null });
  assert.deepEqual(G.chercherDoublonNumero({ id: "a1", fournisseur_id: "four-1", numero: "F-2026-118" }, { aAttribuer: ex.aAttribuer }), { doublon_facture_id: null, doublon_a_attribuer_id: null }, "une ligne n'est pas son propre doublon");
});

test("6. ligne à insérer : lue (valeurs de la lecture, fournisseur reconnu)", () => {
  const l = G.ligneAAttribuer({ nomFichier: "FLEET.pdf", empreinte: H("d"), chemin: "a_attribuer/1_x.pdf", lecture: LECTURE_OK, fournisseur: { id: "four-1" }, fournisseurNomLu: "FLEET PRO", tvaLue: "FR00123456789", doublons: { doublon_facture_id: "f1", doublon_a_attribuer_id: null }, saisiPar: "Testeur" });
  assert.deepEqual(l, {
    fichiers: ["a_attribuer/1_x.pdf"], nom_fichier: "FLEET.pdf", empreinte_sha256: H("d"),
    etat_lecture: "lue", raison_illisible: null, extraction: LECTURE_OK,
    fournisseur_id: "four-1", fournisseur_nom_lu: "FLEET PRO", tva_lue: "FR00123456789",
    numero: "F-2026-118", date_facture: "2026-11-19", montant_ht: 120.5, montant_tva: 24.1, montant_ttc: 144.6,
    doublon_facture_id: "f1", doublon_a_attribuer_id: null, saisi_par: "Testeur",
  });
  const sansHt = G.ligneAAttribuer({ nomFichier: "x.pdf", empreinte: H("e"), chemin: "a_attribuer/2.pdf", lecture: { numero: "12", date_facture: "19/11/2026" } });
  assert.equal(sansHt.etat_lecture, "lue");
  assert.equal(sansHt.montant_ht, null, "montant non lu : vide, jamais 0");
  assert.equal(sansHt.date_facture, null, "date mal formée : vide");
  assert.throws(() => G.ligneAAttribuer({ empreinte: H("e"), chemin: "" }), /non archivé/);
  assert.throws(() => G.ligneAAttribuer({ empreinte: "zz", chemin: "a" }), /Empreinte/);
});

test("7. lecture impossible : « illisible » avec la raison, aucun montant (jamais 0 €)", () => {
  const err = G.ligneAAttribuer({ nomFichier: "scan.pdf", empreinte: H("f"), chemin: "a_attribuer/3.pdf", erreurLecture: new Error("Le document n'a pas pu être lu par l'IA : erreur 500.") });
  assert.equal(err.etat_lecture, "illisible");
  assert.equal(err.raison_illisible, "Le document n'a pas pu être lu par l'IA : erreur 500.");
  for (const k of ["numero", "date_facture", "montant_ht", "montant_tva", "montant_ttc", "fournisseur_id", "doublon_facture_id"]) assert.equal(err[k], null, k);
  const vide = G.ligneAAttribuer({ nomFichier: "blanc.pdf", empreinte: H("1"), chemin: "a_attribuer/4.pdf", lecture: { fournisseur: "?", montant_ht: null } });
  assert.equal(vide.etat_lecture, "illisible");
  assert.match(vide.raison_illisible, /Ni numéro de facture ni montant/);
  assert.equal(vide.montant_ht, null);
  assert.deepEqual(G.etatLecture(null), { etat: "illisible", raison: "Lecture impossible : aucune réponse exploitable." });
});

test("8. état affiché : lue / illisible + raison / doublon / en attente / inconnu", () => {
  assert.deepEqual(G.etatAffiche({ etat_lecture: "lue" }), { cle: "lue", libelle: "Lue", ton: "success" });
  assert.equal(G.etatAffiche({ etat_lecture: "illisible", raison_illisible: "PDF vide" }).libelle, "Lecture impossible : PDF vide");
  assert.equal(G.etatAffiche({ etat_lecture: "lue", doublon_facture_id: "f1" }).cle, "doublon");
  assert.match(G.etatAffiche({ etat_lecture: "lue", doublon_facture_id: "f1" }).libelle, /facture déjà enregistrée/);
  assert.match(G.etatAffiche({ etat_lecture: "lue", doublon_a_attribuer_id: "a1" }).libelle, /autre facture de cette liste/);
  assert.equal(G.etatAffiche({ etat_lecture: "en_attente" }).cle, "en_attente");
  assert.equal(G.etatAffiche({ etat_lecture: "bizarre" }).libelle, "État inconnu (bizarre)");
  assert.equal(G.montantAffiche(null), "illisible");
  assert.equal(G.montantAffiche(""), "illisible");
  assert.match(G.montantAffiche(1234.5), /^1\s?234,50 €$/u);
  assert.match(G.montantAffiche(0), /^0,00 €$/, "un 0 réellement lu reste 0");
});

test("9. barre d'avancement « 12 / 70 lues » et bilan", () => {
  assert.equal(G.texteAvancement({ faits: 12, total: 70 }), "12 / 70 lues");
  assert.equal(G.texteAvancement({ faits: 0, total: 1 }), "0 / 1 lue");
  assert.equal(G.texteBilanImport({ lues: 66, illisibles: 2, doublonsFichier: 1, erreurs: 1, refuses: 0 }),
    "66 factures lues · 2 illisibles (gardées dans la liste) · 1 fichier déjà importé (non renvoyé) · 1 en erreur (non enregistré)");
});

test("10. table absente (migration non appliquée) distinguée d'une autre erreur", () => {
  assert.equal(G.tableAbsente({ code: "PGRST205", message: "Could not find the table 'public.factures_a_attribuer' in the schema cache" }), true);
  assert.equal(G.tableAbsente({ code: "42P01", message: 'relation "public.factures_a_attribuer" does not exist' }), true);
  assert.equal(G.tableAbsente({ code: "", message: "Could not find the table 'public.factures_a_attribuer' in the schema cache" }), true);
  assert.equal(G.tableAbsente({ code: "42501", message: "permission denied" }), false);
  assert.equal(G.tableAbsente(null), false);
  assert.equal(G.MESSAGE_TABLE_ABSENTE, "Import groupé indisponible : la base n'est pas encore à jour.");
  assert.equal(G.erreurEmpreinteDejaPresente({ code: "23505", message: 'duplicate key value violates unique constraint "factures_a_attribuer_empreinte_unique"' }), true);
  assert.equal(G.erreurEmpreinteDejaPresente({ code: "23505", message: "autre" }), false);
});

test("11. migration purement additive, collaborateurs seulement, mêmes droits que factures", () => {
  const fichiers = readdirSync(join(racine, "supabase/migrations")).filter(f => /_factures_a_attribuer\.sql$/.test(f));
  assert.deepEqual(fichiers, ["20261205120000_factures_a_attribuer.sql"]);
  const sql = sansCommentairesSql(lire(`supabase/migrations/${fichiers[0]}`)).toLowerCase();
  assert.match(sql, /create table public\.factures_a_attribuer \(/);
  assert.ok(!/\b(drop|truncate|delete\s+from|update\s+public|alter\s+table\s+public\.(?!factures_a_attribuer\b))/.test(sql), "aucune suppression ni modification d'un objet existant");
  assert.ok(!/security\s+definer|create\s+(or\s+replace\s+)?function|create\s+trigger/.test(sql), "aucune fonction, aucun déclencheur");
  assert.ok(!/storage\.|insert\s+into/.test(sql), "aucun bucket créé, aucune donnée écrite");
  assert.match(sql, /alter table public\.factures_a_attribuer enable row level security;/);
  assert.match(sql, /create policy profero_collaborateurs_seulement on public\.factures_a_attribuer as restrictive for all to authenticated\s+using \(\(select public\.est_collaborateur_actif\(\)\)\) with check \(\(select public\.est_collaborateur_actif\(\)\)\);/);
  assert.match(sql, /create policy bureau_all on public\.factures_a_attribuer for all to authenticated\s+using \(\(select not public\.est_ouvrier\(\)\)\) with check \(\(select not public\.est_ouvrier\(\)\)\);/);
  assert.equal((sql.match(/create policy/g) || []).length, 2, "exactement deux policies");
  assert.match(sql, /revoke all on table public\.factures_a_attribuer from anon;/);
  assert.match(sql, /empreinte_sha256\)/, "empreinte unique");
  assert.match(sql, /etat_lecture <> 'illisible' or raison_illisible is not null/);
  assert.match(sql, /montant_ht is null and montant_tva is null and montant_ttc is null/);
  assert.match(lire("sql/202612_factures_a_attribuer_rollback.sql"), /drop table if exists public\.factures_a_attribuer;/);
});

function fichiersSrc(dir = "src") {
  return readdirSync(join(racine, dir), { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? fichiersSrc(`${dir}/${e.name}`) : /\.(m?js|jsx)$/.test(e.name) ? [`${dir}/${e.name}`] : []);
}

test("12. isolement : aucun chiffre ne lit la liste « À attribuer »", () => {
  const lecteurs = fichiersSrc().filter(f => /factures_a_attribuer|TABLE_A_ATTRIBUER/.test(sansCommentaires(lire(f)))).sort();
  assert.deepEqual(lecteurs, ["src/Renovation/importFacturesGroupe.mjs", "src/Renovation/importFacturesGroupeDonnees.js"]);
  const importeurs = fichiersSrc().filter(f => /importFacturesGroupeDonnees/.test(sansCommentaires(lire(f)))).sort();
  assert.deepEqual(importeurs, ["src/Renovation/ImportFacturesGroupe.jsx"]);
  const usages = fichiersSrc().filter(f => /from "\.\/ImportFacturesGroupe\.jsx"/.test(lire(f)));
  assert.deepEqual(usages, ["src/Renovation/RapprochementFactures.jsx"]);
  const donnees = sansCommentaires(lire("src/Renovation/importFacturesGroupeDonnees.js"));
  assert.ok(!/from\("factures"\)\.(insert|update|delete|upsert)/.test(donnees), "aucune écriture dans factures");
  // Quatre écritures, toutes dans factures_a_attribuer : insertion, marquage,
  // suppression, et (chantiers sous-traités, tâche 13) enregistrement de la
  // lecture d'une facture déposée par un sous-traitant, seulement si elle est
  // encore « en attente ».
  assert.equal((donnees.match(/\.(insert|update|delete|upsert)\(/g) || []).length, 4, "quatre écritures, toutes dans factures_a_attribuer : insertion, marquage, suppression, lecture d'un dépôt sous-traitant");
  assert.match(donnees, /supabase\.from\(TABLE_A_ATTRIBUER\)\.update\(maj\)\s*\.eq\("id", ligne\.id\)\.eq\("etat_lecture", ETAT_EN_ATTENTE\)/);
  assert.match(donnees, /supabase\.from\(TABLE_A_ATTRIBUER\)\.insert\(ligne\)/);
  assert.match(donnees, /supabase\.from\(TABLE_A_ATTRIBUER\)\s*\.update\(\{ attribuee_facture_id: factureId, attribuee_le: new Date\(\)\.toISOString\(\) \}\)\s*\.eq\("id", id\)\.is\("attribuee_le", null\)/);
  assert.match(donnees, /supabase\.from\(TABLE_A_ATTRIBUER\)\.delete\(\)\.eq\("id", id\)/);
});

test("13. mêmes briques que la saisie unitaire (archivage, lecture, reconnaissance), 3 à la fois", () => {
  const d = sansCommentaires(lire("src/Renovation/importFacturesGroupeDonnees.js"));
  assert.match(d, /import \{ deposerFichierFacture, lireFacture \} from "\.\/factureScanneeDonnees";/);
  assert.match(d, /deposerFichierFacture\(file, DOSSIER_A_ATTRIBUER\)/);
  assert.equal(G.DOSSIER_A_ATTRIBUER, "a_attribuer");
  assert.match(d, /lireFacture\(\[file\], fournisseurs\)/, "un PDF = une facture");
  assert.match(d, /tvaFournisseurLue\(lecture, texte\)/);
  assert.match(d, /reconnaitreFournisseur\(\{ tva: tvaLue, nom: nomLu \}, fournisseurs\)/);
  assert.match(d, /decouperEnLots\(aEnvoyer, LECTURES_SIMULTANEES\)/);
  assert.match(d, /separerDoublonsFichier\(avecEmpreinte, empreintesConnues\)/, "empreintes contrôlées avant tout envoi");
  assert.match(d, /createSignedUrl\(chemin, 900\)/, "aperçu par URL signée, comme les factures existantes");
  assert.match(d, /crypto\.subtle\.digest\("SHA-256"/);
});

test("14. page : administrateurs seulement, base pas à jour → message clair, jamais une liste vide trompeuse", () => {
  const page = sansCommentaires(lire("src/Renovation/RapprochementFactures.jsx"));
  assert.match(page, /const estAdmin = profil\?\.role === "admin";/);
  assert.match(page, /useFacturesAAttribuer\(\{ fournisseurs, profil, actif: estAdmin \}\)/);
  assert.match(page, /const boutonImportGroupe = estAdmin && \(/);
  assert.match(page, /Importer plusieurs factures/);
  assert.match(page, /\.\.\.\(estAdmin \? \[\{ id: ONGLET_A_ATTRIBUER, label: "À attribuer", icon: Inbox, count: aAttribuer\.disponible \? aAttribuer\.lignes\.length : null \}\] : \[\]\)/);
  assert.match(page, /ongletAccueil === ONGLET_A_ATTRIBUER && estAdmin \?/);
  assert.match(page, /accept="application\/pdf,\.pdf" multiple/);
  const comp = sansCommentaires(lire("src/Renovation/ImportFacturesGroupe.jsx"));
  assert.match(comp, /if \(absente\) return alerte\(SEMANTIC\.warning, <><strong>\{MESSAGE_TABLE_ABSENTE\}<\/strong>/);
  assert.match(comp, /Ce n'est pas une liste vide : la lecture a échoué/);
  assert.match(comp, /onDrop=/, "glisser-déposer");
  assert.match(comp, /texteAvancement\(imp\)/);
  assert.match(comp, /MESSAGE_ATTRIBUTION_INDISPONIBLE/, "colonnes d'attribution absentes : message clair");
  assert.ok(!/factures_a_attribuer|a_attribuer/.test(lire("src/access.js")), "aucune page ni droit ajouté dans access.js");
});

test("15. journal et workflow", () => {
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Rapprochement factures : importer plusieurs factures d'un coup"/);
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Rapprochement factures : attribuer les factures importées"/);
  const wf = lire(".github/workflows/verify-import-factures-groupe.yml");
  assert.match(wf, /node scripts\/verif-import-factures-groupe\.mjs/);
  for (const p of ["scripts/verif-import-factures-groupe.mjs", "src/Renovation/importFacturesGroupe.mjs", "src/Renovation/importFacturesGroupeDonnees.js", "src/Renovation/ImportFacturesGroupe.jsx", "src/Renovation/RapprochementFactures.jsx", "supabase/migrations/*_factures_a_attribuer.sql", "supabase/migrations/*_factures_a_attribuer_attribution.sql", "sql/202612_factures_a_attribuer_attribution_rollback.sql"]) {
    assert.ok(wf.includes(`'${p}'`), p);
  }
});

// ── Tâche 2 : attribution une par une ───────────────────────────────────────

test("16. lignes attribuées : hors de la liste et du compteur, empreinte gardée", () => {
  const toutes = [
    { id: "a1", empreinte_sha256: H("a"), etat_lecture: "lue" },
    { id: "a2", empreinte_sha256: H("b"), etat_lecture: "lue", attribuee_le: "2026-12-05T10:00:00Z", attribuee_facture_id: "f9" },
    { id: "a3", empreinte_sha256: H("c"), etat_lecture: "illisible", raison_illisible: "PDF vide" },
    { id: "a4", empreinte_sha256: H("d"), etat_lecture: "lue", attribuee_le: "2026-12-05T11:00:00Z", attribuee_facture_id: null },
  ];
  assert.deepEqual(G.lignesNonAttribuees(toutes).map(l => l.id), ["a1", "a3"]);
  assert.deepEqual(G.idsAttribuees(toutes), ["a2", "a4"], "facture supprimée plus tard (lien vidé) : reste attribuée");
  assert.deepEqual(G.lignesNonAttribuees(null), []);
  // L'empreinte d'une ligne attribuée bloque toujours le réimport du même PDF.
  const r = G.separerDoublonsFichier([{ cle: "meme.pdf", empreinte: H("b") }], toutes.map(l => l.empreinte_sha256));
  assert.deepEqual(r.doublons.map(d => d.motif), ["deja_importe"]);
  assert.equal(G.attributionPossible(toutes[0]), true);
  assert.equal(G.attributionPossible(toutes[2]), true, "une illisible s'attribue aussi");
  assert.equal(G.attributionPossible(toutes[1]), false);
  assert.equal(G.attributionPossible({ etat_lecture: "en_attente" }), false);
  assert.match(G.etatAffiche({ etat_lecture: "lue", doublon_a_attribuer_id: "a2" }, { attribuees: ["a2"] }).libelle, /facture déjà attribuée/);
  assert.match(G.etatAffiche({ etat_lecture: "lue", doublon_a_attribuer_id: "a1" }, { attribuees: ["a2"] }).libelle, /autre facture de cette liste/);
});

test("17. lecture stockée rejouée (aucune seconde lecture) ; illisible → champs vides, jamais 0", () => {
  const ext = { ...LECTURE_OK, bls: [{ bl_numero: "BL1", montant_ht: 120.5 }], frais: [] };
  const ligne = { etat_lecture: "lue", fournisseur_nom_lu: "FLEET PRO", tva_lue: "FR00123456789", numero: "F-2026-118", montant_ht: 120.5 };
  const r = G.lectureStockee(ligne, ext);
  assert.equal(r.lecture, ext, "la lecture brute (avec ses BL) est reprise telle quelle");
  assert.deepEqual([r.illisible, r.tva, r.nom], [false, "FR00123456789", "FLEET PRO"]);
  const sansExt = G.lectureStockee({ ...ligne, date_facture: "2026-11-19", montant_ht: null }, null);
  assert.equal(sansExt.lecture.numero, "F-2026-118");
  assert.equal(sansExt.lecture.montant_ht, null, "montant non lu : vide, jamais 0");
  assert.deepEqual(sansExt.lecture.bls, []);
  const ill = G.lectureStockee({ etat_lecture: "illisible", raison_illisible: "Le document n'a pas pu être lu par l'IA : erreur 500.", fournisseur_nom_lu: "HYPER U" }, { montant_ht: 0 });
  assert.equal(ill.lecture, null, "illisible : aucune valeur reprise");
  assert.equal(ill.illisible, true);
  assert.equal(ill.nom, "HYPER U");
  assert.match(G.texteLigneIllisible(ill.raison), /complétez les champs à la main\. Aucun montant n'est inventé\./);
  assert.match(G.texteLigneIllisible(ill.raison), /erreur 500/);
});

test("18. bilan d'attribution : onglet de destination ; marquage en échec dit clairement", () => {
  const ok = G.texteResultatAttribution({ nature: "chantier", nomFichier: "FLEET.pdf", marquage: {} });
  assert.equal(ok.ton, "success");
  assert.equal(ok.texte, "« FLEET.pdf » est attribuée : elle est maintenant dans l'onglet « Factures de chantier », à rapprocher.");
  assert.match(G.texteResultatAttribution({ nature: "frais_generaux", marquage: {} }).texte, /onglet « Frais généraux »\.$/);
  const ko = G.texteResultatAttribution({ nature: "chantier", nomFichier: "FLEET.pdf", marquage: { erreur: "réseau coupé" } });
  assert.equal(ko.ton, "danger");
  assert.match(ko.texte, /est bien enregistrée.*n'a pas pu être retirée de la liste « À attribuer » : réseau coupé\. Ne l'attribuez pas une seconde fois/);
  assert.match(G.texteConfirmationSuppression({ nom_fichier: "HYPER U (1).pdf" }), /^Retirer « HYPER U \(1\)\.pdf » de la liste « À attribuer » \?[\s\S]*le PDF archivé reste conservé/);
});

test("19. colonnes d'attribution absentes (migration non appliquée) distinguées d'une autre erreur", () => {
  assert.equal(G.colonneAttributionAbsente({ code: "42703", message: "column factures_a_attribuer.attribuee_facture_id does not exist" }), true);
  assert.equal(G.colonneAttributionAbsente({ code: "PGRST204", message: "Could not find the 'attribuee_le' column of 'factures_a_attribuer' in the schema cache" }), true);
  assert.equal(G.colonneAttributionAbsente({ code: "42703", message: "column factures_a_attribuer.autre does not exist" }), false);
  assert.equal(G.colonneAttributionAbsente({ code: "42501", message: "permission denied" }), false);
  assert.equal(G.colonneAttributionAbsente(null), false);
  const d = sansCommentaires(lire("src/Renovation/importFacturesGroupeDonnees.js"));
  // Depuis la tâche 13 (chantiers sous-traités), les colonnes relues dépendent
  // de ce qui existe en base : colonnes() retire celles qui manquent.
  assert.match(d, /if \(error && colonneAttributionAbsente\(error\)\) \{\s*attributionDisponible = false;\s*\(\{ data, error \} = await lire\(colonnes\(\)\)\);/, "liste toujours lue, attribution indisponible");
  assert.match(d, /attributionDisponible \? COLONNES_ATTRIBUTION : null/, "colonnes d'attribution retirées de la relecture");
  const comp = sansCommentaires(lire("src/Renovation/ImportFacturesGroupe.jsx"));
  assert.match(comp, /const peutAttribuer = attributionDisponible && attributionPossible\(l, l\.extraction\)/);
  assert.match(comp, /lignes && !attributionDisponible\s*\? alerte\(SEMANTIC\.warning, MESSAGE_ATTRIBUTION_INDISPONIBLE/);
});

test("20. migration tâche 2 : purement additive (deux colonnes), aucune policy", () => {
  const fichiers = readdirSync(join(racine, "supabase/migrations")).filter(f => /_factures_a_attribuer_attribution\.sql$/.test(f));
  assert.deepEqual(fichiers, ["20261205150000_factures_a_attribuer_attribution.sql"]);
  const sql = sansCommentairesSql(lire(`supabase/migrations/${fichiers[0]}`)).toLowerCase();
  assert.match(sql, /alter table public\.factures_a_attribuer\s+add column attribuee_facture_id uuid references public\.factures\(id\) on delete set null,\s+add column attribuee_le timestamptz;/);
  assert.ok(!/\b(drop|truncate|delete\s+from|update\s+public|rename|insert\s+into)\b/.test(sql), "aucune suppression, aucune donnée écrite");
  assert.ok(!/create\s+policy|alter\s+policy|grant|revoke|security\s+definer|create\s+(or\s+replace\s+)?function|create\s+trigger|storage\./.test(sql), "aucun droit, aucune fonction, aucun bucket");
  const alters = sql.match(/alter table public\.[a-z_]+/g) || [];
  assert.ok(alters.length && alters.every(a => a === "alter table public.factures_a_attribuer"), "seule factures_a_attribuer est modifiée");
  assert.match(lire("sql/202612_factures_a_attribuer_attribution_rollback.sql"), /drop column if exists attribuee_facture_id/);
});

test("21. attribution par les circuits existants : même écran, même enregistrement, aucune seconde lecture", () => {
  const page = sansCommentaires(lire("src/Renovation/RapprochementFactures.jsx"));
  const i = page.indexOf("const ouvrirAttribution = async");
  const j = page.indexOf("const marquerSiAttribution = async");
  assert.ok(i > 0 && j > i, "ouvrirAttribution présent");
  const ouvrir = page.slice(i, j);
  assert.ok(!/lireFacture\(|analyserFactureAvecRepli\(|deposerFichierFacture\(/.test(ouvrir), "ni seconde lecture, ni nouveau dépôt");
  assert.match(ouvrir, /setArchives\(chemins\); setFichiers\(chemins\);/, "chemins archivés réutilisés tels quels");
  assert.match(ouvrir, /reconnaitreFournisseur\(\{ tva, nom \}, fournisseurs\)/);
  assert.match(ouvrir, /setFact\(valeursFactureLue\(p\)\)/);
  assert.match(ouvrir, /await rapprocherLecture\(p, reco\.fournisseur\)/, "rapprochement BL comme après une lecture");
  assert.match(ouvrir, /proposerCategorieFg\(fid, \{ \.\.\.FG_VIDE, \.\.\.valeursFactureFgDepuisLecture\(p\) \}, false\)/, "catégorie proposée comme aujourd'hui");
  assert.match(ouvrir, /setIaErr\(texteLigneIllisible\(raison\)\)/);
  // Marquage seulement après l'enregistrement réussi par les fonctions existantes.
  assert.match(page, /if \(r\.erreur\) \{ setSaveErr\(r\.erreur\); setSaving\(false\); return; \}\s*const f = \{ id: r\.id \};\s*await marquerSiAttribution\(f\.id, NATURE_CHANTIER\);/);
  assert.match(page, /if \(r\.erreur\) \{ setSaveErr\(r\.erreur\); return; \}\s*await marquerSiAttribution\(r\.id, NATURE_FRAIS_GENERAUX\);/);
  assert.match(page, /await marquerSiAttribution\(archivee\?\.id, NATURE_CHANTIER\);/);
  assert.equal((page.match(/enregistrerFactureARapprocher\(\{/g) || []).length, 1, "un seul enregistrement chantier");
  assert.equal((page.match(/enregistrerFactureFraisGeneraux\(\{/g) || []).length, 1, "un seul enregistrement frais généraux");
  assert.match(page, /onAttribuer=\{ouvrirAttribution\}/);
  assert.match(page, /setAttribution\(null\);/, "une nouvelle facture repart sans attribution");
  // Doublon refusé par le circuit existant (même fournisseur + même n°).
  const sd = sansCommentaires(lire("src/Renovation/factureScanneeDonnees.js"));
  assert.match(sd, /if \(doublon\?\.length\) return \{ erreur: MESSAGE_FACTURE_EXISTANTE, doublon: true \};/);
  const fg = sansCommentaires(lire("src/Renovation/facturesFraisGenerauxDonnees.js"));
  assert.match(fg, /if \(doublon\?\.length\) return \{ erreur: "Cette facture existe déjà pour ce fournisseur\." \};/);
});

test("22. liste : Chantier / Frais généraux / Supprimer (avec confirmation), échec visible", () => {
  const comp = sansCommentaires(lire("src/Renovation/ImportFacturesGroupe.jsx"));
  for (const a of ['data-import-groupe-attribuer="chantier"', 'data-import-groupe-attribuer="frais_generaux"', "data-import-groupe-supprimer"]) assert.ok(comp.includes(a), a);
  assert.match(comp, /if \(!window\.confirm\(texteConfirmationSuppression\(ligne\)\)\) return;/);
  assert.match(comp, /const lignes = toutes == null \? null : lignesNonAttribuees\(toutes\);/, "liste et compteur : non attribuées seulement");
  assert.match(comp, /empreintesConnues: \(toutes \|\| \[\]\)\.map\(l => l\.empreinte_sha256\)/, "empreintes des lignes attribuées gardées");
  assert.match(comp, /setResultat\(texteResultatAttribution\(\{ nature, nomFichier: ligne\.nom_fichier, marquage \}\)\);/);
  assert.match(comp, /if \(prep\.erreur\) \{ setOuverture/, "PDF non téléchargé : dit sur la ligne");
  const d = sansCommentaires(lire("src/Renovation/importFacturesGroupeDonnees.js"));
  assert.match(d, /storage\.from\("factures-privees"\)\.download\(chemin\)/, "PDF retéléchargé pour les actions qui relisent la facture");
});

test("23. écran d'une facture : plus d'un PDF → import groupé proposé (admin), photos inchangées", () => {
  const pdf = (n) => ({ name: `facture-${n}.pdf`, type: "application/pdf" });
  const photo = (n) => ({ name: `page-${n}.jpg`, type: "image/jpeg" });
  const soixanteDix = Array.from({ length: 70 }, (_, i) => pdf(i));
  const r = G.propositionImportGroupe({ fichiers: soixanteDix, estAdmin: true });
  assert.equal(r.proposer, true); assert.equal(r.nbPdf, 70); assert.equal(r.pdf.length, 70);
  assert.equal(G.texteProposition(70), "Vous avez déposé 70 PDF. Un PDF = une facture : pour les importer chacune séparément, utilisez l'import groupé.");
  assert.equal(G.propositionImportGroupe({ fichiers: [pdf(1)], estAdmin: true }).proposer, false, "un seul PDF : rien");
  assert.equal(G.propositionImportGroupe({ fichiers: [photo(1), photo(2), photo(3)], estAdmin: true }).proposer, false, "photos : rien");
  assert.equal(G.propositionImportGroupe({ fichiers: [pdf(1), photo(2), photo(3)], estAdmin: true }).proposer, false, "un PDF + photos : rien");
  assert.equal(G.propositionImportGroupe({ fichiers: soixanteDix, estAdmin: false }).proposer, false, "autres rôles : comportement actuel");
  assert.equal(G.propositionImportGroupe({ fichiers: [pdf(1), pdf(2)], estAdmin: true, nbPdfRefuse: 2 }).proposer, false, "« une seule facture » : plus de question");
  assert.equal(G.propositionImportGroupe({ fichiers: [pdf(1), pdf(2), pdf(3)], estAdmin: true, nbPdfRefuse: 2 }).proposer, true, "PDF ajoutés ensuite : la question revient");
  assert.equal(G.propositionImportGroupe({ fichiers: [{ name: "FACTURE.PDF", type: "" }, pdf(2)], estAdmin: true }).proposer, true, "PDF reconnu à l'extension");
});

test("24. écran d'une facture : encadré, analyse bloquée, import groupé démarré avec les fichiers", () => {
  // Fichier brut : le retrait des commentaires /* */ est trompé par « image/* » dans cette page.
  const page = lire("src/Renovation/RapprochementFactures.jsx");
  assert.match(page, /propositionImportGroupe\(\{\s*fichiers: photos\.map\(p => p\.file\), estAdmin: estAdmin && !attribution, nbPdfRefuse: nbPdfUneFacture,/);
  assert.match(page, /if \(propImportGroupe\.proposer\) return;/, "pas d'analyse comme une seule facture sans réponse");
  assert.match(page, /disabled=\{!photos\.length \|\| propImportGroupe\.proposer\}/);
  assert.match(page, /aAttribuer\.importer\(pdf\);/, "import groupé lancé avec les PDF déjà choisis");
  assert.match(page, /Importer ces \{propImportGroupe\.nbPdf\} factures séparément/);
  assert.match(page, /Non, c'est une seule facture en plusieurs PDF/);
  assert.match(page, /onClick=\{\(\) => setNbPdfUneFacture\(propImportGroupe\.nbPdf\)\}/);
});

test("25. avoir détecté (exemples issus des tests, données fictives) : signes, faux positifs écartés", () => {
  // Exemple issu des tests, données fictives : avoir lu avec ses montants en positif.
  const AVOIR = {
    id: "a1", etat_lecture: "lue", nom_fichier: "GROSSISTE - 18_11 - AV-001 - 120.00€.pdf", montant_ht: 100, montant_ttc: 120,
    incertitudes: ["Le document est un AVOIR (n° AV-001), pas une facture. Il annule ou crédite la facture FA-0999 liée au BL 12345. Les montants sont recopiés en positif, tels qu'imprimés, mais ils sont à traiter comme un crédit."],
  };
  const d = G.detecterAvoir(AVOIR);
  assert.equal(d.avoir, true); assert.equal(d.numeroOrigine, "FA-0999");
  // Même avoir, signe trouvé seulement dans la lecture complète (extraction).
  const sansRemarques = { ...AVOIR, incertitudes: undefined };
  assert.equal(G.detecterAvoir(sansRemarques).avoir, false);
  assert.equal(G.detecterAvoir(sansRemarques, { incertitudes: AVOIR.incertitudes }).avoir, true);
  // Autres signes : montant lu négatif ; « à traiter en négatif » ; nom de fichier « - -120.00€ ».
  assert.equal(G.detecterAvoir({ montant_ht: -50 }).avoir, true);
  assert.equal(G.detecterAvoir({}, { montant_ttc: "-60.00" }).avoir, true);
  assert.equal(G.detecterAvoir({ incertitudes: ["Remboursement (reprise) : ils doivent probablement être traités en négatif, en avoir."] }).avoir, true);
  assert.equal(G.detecterAvoir({ nom_fichier: "GROSSISTE - 18_11 - AV-001 - -120.00€.pdf" }).avoir, true);
  assert.equal(G.detecterAvoir({ incertitudes: ["Il s'agit d'une note de crédit."] }).avoir, true);
  // Faux positifs écartés : une facture ordinaire n'est pas un avoir.
  for (const l of [
    { nom_fichier: "MAGASIN - 19_11 - 5042 - 17.54€ (1).pdf", montant_ht: 14.62 },
    { nom_fichier: "MAGASIN - 27_11 - 054-101-046 0098 - 34.18€.pdf" },
    { nom_fichier: "A - 2026-11-19 - 17.54€.pdf" },
    { incertitudes: ["Le document précise : « Ce document n'est pas un avoir »."] },
    { incertitudes: ["Le numéro retenu est un n° de preuve d'achat, pas un n° de facture ou d'avoir."] },
    { incertitudes: ["Facture d'acompte, TVA autoliquidée."], montant_ht: 4500 },
    {},
  ]) assert.equal(G.detecterAvoir(l).avoir, false, JSON.stringify(l));
  assert.equal(G.detecterAvoir({}).numeroOrigine, null);
});

test("26. avoir : montant en crédit, jamais attribuable comme facture, message explicite", () => {
  assert.equal(G.montantAvoirAffiche(815.22), "−815,22 € HT (avoir)");
  assert.equal(G.montantAvoirAffiche("-815.22"), "−815,22 € HT (avoir)", "jamais positif, jamais « −− »");
  assert.equal(G.montantAvoirAffiche(null), "illisible HT (avoir)", "pas de 0 inventé");
  const AVOIR = { id: "a1", etat_lecture: "lue", montant_ht: 100, incertitudes: ["Le document est un AVOIR. Il annule la facture FA-0999."] };
  assert.equal(G.attributionPossible(AVOIR), false, "avoir : ni Chantier ni Frais généraux");
  assert.equal(G.attributionPossible({ ...AVOIR, incertitudes: [] }), true, "facture ordinaire : attribuable");
  assert.equal(G.attributionPossible({ ...AVOIR, incertitudes: [] }, { incertitudes: AVOIR.incertitudes }), false, "signe dans la lecture complète");
  const t = G.texteBlocageAvoir({ numeroOrigine: "FA-0999" });
  assert.match(t, /^Avoir : à saisir comme avoir de la facture d'origine n° FA-0999 depuis l'onglet « Factures de chantier », bouton « Créer un avoir fournisseur »/);
  assert.match(t, /il ne peut pas être enregistré comme facture/);
  assert.match(G.texteBlocageAvoir({}), /de sa facture d'origine \(n° non lu\)/);
  // Écran : badge, montant en crédit, boutons désactivés, message ; double garde à l'ouverture.
  const comp = sansCommentaires(lire("src/Renovation/ImportFacturesGroupe.jsx"));
  assert.match(comp, /const av = detecterAvoir\(l, l\.extraction\);\s*const dev = detecterDeviseLigne\(l, l\.extraction\);\s*const peutAttribuer = attributionDisponible && attributionPossible\(l, l\.extraction\)/);
  assert.ok(comp.includes("data-import-groupe-badge-avoir") && />Avoir<\/span>/.test(comp), "badge « Avoir »");
  assert.match(comp, /montantAvoirAffiche\(l\.montant_ht\)/);
  assert.match(comp, /data-import-groupe-blocage-avoir[^>]*>\{texteBlocageAvoir\(av\)\}/);
  assert.match(comp, /const avComplet = detecterAvoir\(l, prep\.extraction\);\s*if \(avComplet\.avoir\)/, "garde après relecture complète");
  assert.match(comp, /onClick=\{\(\) => aa\.supprimer\(l\)\} disabled=\{!!ou\.enCours\}/, "Supprimer reste possible pour un avoir");
  const page = sansCommentaires(lire("src/Renovation/RapprochementFactures.jsx"));
  const i = page.indexOf("const ouvrirAttribution = async");
  assert.match(page.slice(i, i + 400), /const av = detecterAvoir\(ligne, ext\);\s*if \(av\.avoir\) throw new Error\(texteBlocageAvoir\(av\)\);/, "écran de vérification jamais ouvert pour un avoir");
  // Aucun circuit parallèle : la création d'avoir reste la seule (creer_avoir_fournisseur).
  assert.ok(!/creer_avoir_fournisseur/.test(comp), "pas de création d'avoir depuis la liste");
  assert.equal((page.match(/rpc\("creer_avoir_fournisseur"/g) || []).length, 1);
  // Liste : les remarques de la lecture sont lues (seul signe d'un avoir aux montants positifs).
  assert.match(lire("src/Renovation/importFacturesGroupeDonnees.js"), /incertitudes:extraction->incertitudes";/);
});

// ── Tâche 3 : attribution rapide (exemples issus des tests, données fictives) ──
const F_CARBU = "f-carbu", F_GROSSISTE = "f-grossiste", F_MIXTE = "f-mixte", F_NEUF = "f-neuf";
const DEJA = [
  { id: "x1", fournisseur_id: F_CARBU, nature: "frais_generaux", categorie_fg: "vehicule", type_document: "facture", numero: "C-1", date_facture: "2026-09-30", created_at: "2026-10-01" },
  { id: "x2", fournisseur_id: F_CARBU, nature: "frais_generaux", categorie_fg: "carburant", type_document: "facture", numero: "C-2", date_facture: "2026-10-31", created_at: "2026-11-01" },
  { id: "x3", fournisseur_id: F_GROSSISTE, nature: "chantier", categorie_fg: null, type_document: "facture", numero: "G-1", date_facture: "2026-10-12" },
  { id: "x4", fournisseur_id: F_GROSSISTE, nature: "frais_generaux", categorie_fg: "outillage", type_document: "avoir", numero: "AV-9", date_facture: "2026-10-20" },
  { id: "x5", fournisseur_id: F_MIXTE, nature: "chantier", categorie_fg: null, type_document: "facture", numero: "M-1", date_facture: "2026-10-01" },
  { id: "x6", fournisseur_id: F_MIXTE, nature: "frais_generaux", categorie_fg: "autre", type_document: "facture", numero: "M-2", date_facture: "2026-10-02" },
];
const L = (o = {}) => ({ id: "l1", etat_lecture: "lue", fournisseur_id: F_CARBU, numero: "C-3", date_facture: "2026-11-30", montant_ht: 120.5, montant_tva: 24.1, montant_ttc: 144.6, nom_fichier: "CARBU - 30_11 - C-3 - 144.60€.pdf", fichiers: ["a_attribuer/c3.pdf"], ...o });

test("27. proposition d'après les factures déjà enregistrées du fournisseur", () => {
  const fg = G.propositionAttribution(L(), { factures: DEJA });
  assert.equal(fg.type, "frais_generaux"); assert.equal(fg.categorie, "carburant", "catégorie de la DERNIÈRE facture (même règle que la saisie unitaire)");
  assert.equal(fg.texte, "Proposé : Frais généraux · Carburant, d'après les factures précédentes de ce fournisseur");
  const ch = G.propositionAttribution(L({ fournisseur_id: F_GROSSISTE }), { factures: DEJA });
  assert.equal(ch.type, "chantier", "l'avoir du grossiste ne compte pas");
  assert.equal(ch.texte, "Proposé : Chantier, d'après les factures précédentes de ce fournisseur");
  // Aucune proposition : la raison est toujours dite.
  const sans = (o, extra = {}) => G.propositionAttribution(L(o), { factures: DEJA, ...extra });
  const cas = [
    [sans({ fournisseur_id: null }), /fournisseur non reconnu/],
    [sans({ etat_lecture: "illisible", numero: null, montant_ht: null }), /lecture impossible/],
    [sans({ doublon_facture_id: "x2" }), /doublon/],
    [sans({ doublon_a_attribuer_id: "l9" }), /doublon/],
    [sans({ montant_ht: -50 }), /avoir/],
    [sans({ incertitudes: ["Le document est un AVOIR. Il annule la facture C-2."] }), /avoir/],
    [sans({ fournisseur_id: F_NEUF }), /aucune facture précédente/],
    [sans({ fournisseur_id: F_MIXTE }), /chantier \(1\) et de frais généraux \(1\)/],
    [sans({}, { factures: null, erreurFactures: "réseau coupé" }), /non lues \(réseau coupé\)/],
    [sans({}, { factures: null }), /en cours de lecture/],
    [sans({ attribuee_le: "2026-12-01T10:00:00Z" }), /déjà attribuée/],
  ];
  for (const [p, re] of cas) { assert.equal(p.type, null); assert.match(p.texte, /^Pas de proposition : /); assert.match(p.raison, re); }
});

test("28. sélection groupée : frais généraux seulement, champs obligatoires, jamais un avoir", () => {
  const el = (o, prop) => G.eligibiliteGroupeFg(L(o), { proposition: prop ?? G.propositionAttribution(L(o), { factures: DEJA }) });
  assert.deepEqual(el({}), { eligible: true, raison: null }, "proposée « Frais généraux » : cochable");
  const refus = [
    [{ fournisseur_id: F_NEUF }, /^Première facture de ce fournisseur : attribuez-la une par une\.$/],
    [{ fournisseur_id: F_MIXTE }, /factures de chantier et de frais généraux : à attribuer une par une/],
    [{ fournisseur_id: F_GROSSISTE }, /Proposée en Chantier : à attribuer une par une/],
    [{ numero: null }, /N° de facture non lu.*aucun n° inventé/],
    [{ numero: "  " }, /N° de facture non lu/],
    [{ montant_ht: null }, /Montant HT non lu.*jamais 0 inventé/],
    [{ date_facture: null }, /Date de facture non lue/],
    [{ fournisseur_id: null }, /Fournisseur non reconnu/],
    [{ etat_lecture: "illisible" }, /Lecture impossible/],
    [{ doublon_facture_id: "x2" }, /Doublon/],
    [{ montant_ttc: -144.6 }, /Avoir/],
    [{ nom_fichier: "CARBU - 30_11 - C-3 - -144.60€.pdf" }, /Avoir/],
    [{ attribuee_facture_id: "x7" }, /Déjà attribuée/],
  ];
  for (const [o, re] of refus) { const e = el(o); assert.equal(e.eligible, false, JSON.stringify(o)); assert.match(e.raison, re); }
  assert.equal(G.eligibiliteGroupeFg(L(), { proposition: G.propositionAttribution(L(), { factures: null, erreurFactures: "x" }) }).eligible, false, "historique non lu : nature inconnue");
  assert.equal(G.eligibiliteGroupeFg(L(), { proposition: null }).eligible, false);
});

test("29. récapitulatif : catégorie proposée de chacune ou catégorie unique, exclusions dites", () => {
  const lignes = [L(), L({ id: "l2", fournisseur_id: F_NEUF, numero: "N-1" }), L({ id: "l3", numero: null }), L({ id: "l4", fournisseur_id: F_GROSSISTE, numero: "G-2" })];
  const propositions = Object.fromEntries(lignes.map(l => [l.id, G.propositionAttribution(l, { factures: DEJA })]));
  const fournisseurs = [{ id: F_CARBU, nom: "CARBU FICTIF" }, { id: F_NEUF, nom: "NEUF FICTIF" }];
  const r = G.construireAttributionGroupeeFg({ lignes, propositions, fournisseurs });
  assert.deepEqual(r.aEnregistrer.map(x => [x.ligne.id, x.categorie]), [["l1", "carburant"]]);
  assert.deepEqual(r.exclues.map(x => x.ligne.id), ["l2", "l3", "l4"]);
  assert.match(r.exclues[0].raison, /Première facture de ce fournisseur/, "sans historique : jamais en groupe, même avec une catégorie unique");
  assert.match(r.exclues[1].raison, /N° de facture non lu/);
  assert.match(r.exclues[2].raison, /Proposée en Chantier/);
  const f = r.aEnregistrer[0].facture;
  assert.deepEqual(f, { fournisseur_id: F_CARBU, fournisseur_nom: "CARBU FICTIF", numero: "C-3", date_facture: "2026-11-30", date_echeance: "",
    montant_ht: 120.5, montant_tva: 24.1, montant_ttc: 144.6, categorie_fg: "carburant", notes: "", fichiers: ["a_attribuer/c3.pdf"], extraction: null });
  const u = G.construireAttributionGroupeeFg({ lignes, propositions, fournisseurs, categorieUnique: "logiciel_abonnement" });
  assert.deepEqual(u.aEnregistrer.map(x => [x.ligne.id, x.categorie]), [["l1", "logiciel_abonnement"]], "catégorie unique pour toutes, parmi les lignes éligibles seulement");
  assert.deepEqual(u.exclues.map(x => x.ligne.id), ["l2", "l3", "l4"]);
  assert.equal(G.construireAttributionGroupeeFg({ lignes, propositions, categorieUnique: "inconnue" }).aEnregistrer.length, 1, "catégorie hors liste ignorée");
  // Lecture complète relue juste avant l'enregistrement : échéance et lecture gardées, n°/montants inchangés.
  const c = G.completerAvecLecture(f, { numero: "AUTRE", date_echeance: "2026-12-15", montant_ht: 999 });
  assert.equal(c.date_echeance, "2026-12-15"); assert.equal(c.numero, "C-3"); assert.equal(c.montant_ht, 120.5); assert.equal(c.extraction.numero, "AUTRE");
  assert.equal(G.completerAvecLecture(f, { date_echeance: "15/12/2026" }).date_echeance, "");
  // Le contrôle EXISTANT des frais généraux accepte la facture construite.
  return import("../src/Renovation/facturesFraisGeneraux.mjs").then(FG => {
    assert.equal(FG.controlerFactureFg(c).ok, true);
    assert.equal(FG.ligneFactureFg(c, { saisiPar: "test" }).statut, "a_rapprocher", "statut « enregistrée », comme l'onglet Frais généraux");
  });
});

test("30. bilan ligne par ligne : enregistrée / refusée + raison, une erreur n'arrête pas les autres", () => {
  const b = G.bilanAttributionGroupee([
    { ligne: L(), statut: G.RESULTAT_ENREGISTREE },
    { ligne: L({ id: "l2", nom_fichier: "B.pdf", numero: "B-1" }), statut: G.RESULTAT_REFUSEE, erreur: "Cette facture existe déjà pour ce fournisseur." },
    { ligne: L({ id: "l3", nom_fichier: "C.pdf", numero: "C-9" }), statut: G.RESULTAT_ENREGISTREE_NON_RETIREE, erreur: "réseau coupé" },
  ]);
  assert.equal(b.texte, "2 / 3 factures enregistrées en frais généraux · 1 restée dans la liste · 1 refusée");
  assert.equal(b.ton, "warning");
  assert.deepEqual(b.lignes.map(x => x.texte.split(" :")[0]), ["enregistrée en frais généraux", "refusée", "enregistrée en frais généraux, mais pas retirée de la liste (réseau coupé)"]);
  assert.match(b.lignes[1].texte, /refusée : Cette facture existe déjà pour ce fournisseur\./);
  assert.match(b.lignes[2].texte, /ne l'attribuez pas une seconde fois/);
  assert.equal(G.bilanAttributionGroupee([{ ligne: L(), statut: G.RESULTAT_ENREGISTREE }]).ton, "success");
  assert.equal(G.texteBoutonGroupe(1), "Attribuer 1 facture en frais généraux");
  assert.equal(G.texteBoutonGroupe(8), "Attribuer 8 factures en frais généraux");
});

test("31. attribution groupée : enregistrement existant, une par une, marquage, chantier jamais groupé", () => {
  const d = sansCommentaires(lire("src/Renovation/importFacturesGroupeDonnees.js"));
  const i = d.indexOf("export async function attribuerGroupeFraisGeneraux");
  assert.ok(i > 0);
  const corps = d.slice(i);
  assert.match(corps, /for \(const \{ ligne, facture \} of items\)/, "une facture après l'autre");
  assert.match(corps, /const av = detecterAvoir\(ligne, ext\.extraction\);\s*if \(av\.avoir\)/, "avoir repéré dans la lecture complète : refusé");
  assert.match(corps, /await enregistrerFactureFraisGeneraux\(completerAvecLecture\(facture, ext\.extraction\), \{ saisiPar, valider: false, nomsFichiers: \[ligne\.nom_fichier\]\.filter\(Boolean\) \}\)/, "fonction existante");
  assert.match(corps, /await marquerFactureAttribuee\(ligne\.id, enr\.id\)/, "marquée attribuée comme en tâche 2");
  assert.match(corps, /catch \(e\) \{\s*r = \{ ligne, statut: RESULTAT_REFUSEE/, "une erreur n'arrête pas les autres");
  assert.match(d, /import \{ enregistrerFactureFraisGeneraux \} from "\.\/facturesFraisGenerauxDonnees";/);
  assert.match(d, /supabase\.from\("factures"\)\s*\.select\("id, fournisseur_id, nature, categorie_fg, type_document, numero, date_facture, created_at"\)/, "historique lu en lecture seule");
  assert.ok(!/enregistrerFactureARapprocher|rapprocherLecture/.test(d), "aucune attribution groupée de chantier");
  const comp = sansCommentaires(lire("src/Renovation/ImportFacturesGroupe.jsx"));
  assert.match(comp, /construireAttributionGroupeeFg\(\{ lignes: choisies, propositions, categorieUnique, fournisseurs \}\)/);
  assert.match(comp, /data-import-groupe-recap/, "récapitulatif avant enregistrement");
  assert.match(comp, /data-import-groupe-confirmer onClick=\{confirmerGroupe\}/, "confirmation explicite");
  assert.match(comp, /const selection = idsEligibles\.filter\(id => coches\.has\(id\)\);/, "seules les lignes éligibles sont envoyées");
  assert.match(comp, /checked=\{elig\.eligible && coches\.has\(l\.id\)\} disabled=\{!elig\.eligible/);
  assert.match(comp, /\{prop\.texte\}/, "proposition affichée, sans rien appliquer");
  assert.ok(!/setFgValeurs|onAttribuer\(\{[^}]*prop/.test(comp), "la proposition n'est jamais appliquée sans clic");
  assert.match(sansCommentaires(lire("src/Renovation/RapprochementFactures.jsx")), /onFraisGenerauxEnregistres=\{loadFacturesFg\}/);
});

test("32. tâche 4 : une seule détection, déblocage « Ce n'est pas un avoir » limité (exemples issus des tests, données fictives)", () => {
  // Une seule règle : l'import groupé ré-exporte celle du module partagé.
  assert.equal(G.detecterAvoir, D.detecterAvoir);
  assert.equal(G.texteBlocageAvoir, D.texteBlocageAvoir);
  assert.equal(G.montantAvoirAffiche, D.montantAvoirAffiche);
  const imp = sansCommentaires(lire("src/Renovation/importFacturesGroupe.mjs"));
  assert.ok(!/const SIGNES_AVOIR|function detecterAvoir/.test(imp), "pas de seconde règle dans l'import groupé");
  // Exemple issu des tests, données fictives : avoir lu en positif, signalé par une remarque.
  const REMARQUE = ["Le document est un AVOIR (n° AV-777), pas une facture. Il annule ou crédite la facture FA-0555. Les montants sont recopiés en positif, mais ils sont à traiter comme un crédit."];
  const ext = { montant_ht: 120.5, montant_ttc: 144.6, incertitudes: REMARQUE };
  const a = D.detecterAvoirSaisie({ valeurs: { montant_ht: "120.50" }, extraction: ext, nomsFichiers: ["scan.pdf"] });
  assert.equal(a.avoir, true); assert.equal(a.debloquable, true); assert.equal(a.numeroOrigine, "FA-0555");
  // Un montant négatif (lu ou saisi) ou un nom de fichier négatif : jamais débloquable.
  assert.equal(D.detecterAvoirSaisie({ valeurs: { montant_ht: "-120.50" }, extraction: ext }).debloquable, false);
  assert.equal(D.detecterAvoirSaisie({ valeurs: { montant_ht: "120.50" }, extraction: { ...ext, montant_ttc: -144.6 } }).debloquable, false);
  assert.equal(D.detecterAvoirSaisie({ valeurs: {}, extraction: ext, nomsFichiers: ["GROSSISTE - AV-777 - -144.60€.pdf"] }).debloquable, false);
  assert.equal(D.detecterAvoirSaisie({ valeurs: { montant_ht: -10 } }).avoir, true, "montant saisi négatif à la main : avoir");
  // Facture ordinaire : rien.
  const f = D.detecterAvoirSaisie({ valeurs: { montant_ht: "98.10" }, extraction: { montant_ht: 98.1, incertitudes: ["Le numéro de facture est repris tel quel."] }, nomsFichiers: ["facture.pdf"] });
  assert.deepEqual(f, { avoir: false, motif: null, numeroOrigine: null, debloquable: false });
  // Garde d'enregistrement : refus, sauf « Ce n'est pas un avoir » sur remarque seule.
  const refus = D.refusEnregistrementAvoir({ valeurs: { montant_ht: "120.50" }, extraction: ext });
  assert.match(refus, /^Avoir : à saisir comme avoir de la facture d'origine n° FA-0555 depuis l'onglet « Factures de chantier », bouton « Créer un avoir fournisseur » \(montant HT en négatif\) ; il ne peut pas être enregistré comme facture\.$/);
  assert.equal(D.refusEnregistrementAvoir({ valeurs: { montant_ht: "120.50" }, extraction: ext, pasUnAvoir: true }), null);
  assert.ok(D.refusEnregistrementAvoir({ valeurs: { montant_ht: "-120.50" }, extraction: ext, pasUnAvoir: true }), "montant négatif : « pas un avoir » ignoré");
  assert.ok(D.refusEnregistrementAvoir({ valeurs: {}, extraction: ext, nomsFichiers: ["x - -144.60€.pdf"], pasUnAvoir: true }));
  assert.equal(D.refusEnregistrementAvoir({ valeurs: { montant_ht: 98.1 }, extraction: {} }), null);
  // Textes de l'encadré.
  assert.equal(D.TITRE_ENCADRE_AVOIR, "Ce document est un avoir (un crédit du fournisseur), pas une facture.");
  assert.match(D.texteMotifAvoir({ motif: "montant lu négatif" }), /négatif/);
  assert.match(D.texteMotifAvoir(a), /recopiés en positif/);
  assert.ok(!/Supprimer/.test(D.texteBlocageAvoir({}, { contexte: "saisie" })), "saisie unitaire : pas de renvoi vers la liste");
});

test("33. tâche 4 : avoir bloqué dans « Nouvelle facture » (chantier, frais généraux), « Scanner un document » et la couche données", () => {
  // Couche données : refus avant toute écriture, pour les deux enregistrements.
  for (const [fic, fn] of [["src/Renovation/factureScanneeDonnees.js", "enregistrerFactureARapprocher"], ["src/Renovation/facturesFraisGenerauxDonnees.js", "enregistrerFactureFraisGeneraux"]]) {
    const d = sansCommentaires(lire(fic));
    const i = d.indexOf(`export async function ${fn}`);
    const corps = d.slice(i, i + 1200);
    assert.match(corps, /const refusAvoir = refusEnregistrementAvoir\(/, fn);
    assert.match(corps, /if \(refusAvoir\) return \{ erreur: refusAvoir, avoir: true \};\s*const refusDevise = refusEnregistrementDevise\([^;]*\);\s*if \(refusDevise\) return \{ erreur: refusDevise, devise: true \};\s*let ligne;/, `${fn} : refus avant l'insertion`);
    assert.match(d, /import \{ refusEnregistrementAvoir \} from "\.\/detectionAvoir\.js";/);
  }
  // Composant partagé : encadré, montant en crédit, renvoi, déblocage limité.
  const enc = sansCommentaires(lire("src/Renovation/EncadreAvoir.jsx"));
  assert.match(enc, /if \(!av\?\.avoir\) return null;/);
  assert.match(enc, /\{TITRE_ENCADRE_AVOIR\}/);
  assert.match(enc, /\{montantAvoirAffiche\(montantHt\)\}/);
  assert.match(enc, /\{texteBlocageAvoir\(av, \{ contexte: "saisie" \}\)\}/);
  assert.match(enc, /\{av\.debloquable && onPasUnAvoir && \(/, "« Ce n'est pas un avoir » seulement sur remarque seule");
  assert.ok(!/quand m[êe]me/i.test(enc), "aucun « enregistrer quand même »");
  // Frais généraux (écran partagé) : boutons désactivés.
  const fg = sansCommentaires(lire("src/Renovation/OngletFacturesFraisGeneraux.jsx"));
  assert.match(fg, /const bloque = saving \|\| !controle\.ok \|\| !pretArchive \|\| avoirBloque \|\| deviseBloque;/);
  assert.match(fg, /<>\s*\{encadreAvoir\}/, "encadré en tête");
  // Rapprochement factures : détection partagée, encadré en tête, trois boutons bloqués.
  const page = sansCommentaires(lire("src/Renovation/RapprochementFactures.jsx"));
  // Écran de revue : texte brut (sansCommentaires prend « image/* » pour un début de commentaire).
  const pageBrut = lire("src/Renovation/RapprochementFactures.jsx");
  assert.match(page, /const avoirSaisie = detecterAvoirSaisie\(\{/);
  assert.match(page, /const pasUnAvoir = !!extraction && pasUnAvoirPour === extraction && avoirSaisie\.debloquable;/, "déblocage lié à cette lecture");
  assert.match(pageBrut, /<Header titre="Rapprocher la facture" onBack=\{retourAccueil\} \/>\s*\{encadreAvoir\}/);
  assert.match(pageBrut, /<RevueFactureFraisGeneraux T=\{T\} acc=\{acc\} encadreAvoir=\{encadreAvoir\} avoirBloque=\{avoirBloque\}/);
  for (const fn of ["const confirmer = async", "const enregistrerFg = async", "const archiverSansRapprocher = async"]) {
    const i = page.indexOf(fn);
    assert.match(page.slice(i, i + 200), /if \(refuserSiAvoir\(\) \|\| refuserSiDevise\(\)\) return;/, fn);
  }
  assert.match(page, /const enregistrementBloque = avoirBloque \|\| deviseBloque;/);
  assert.match(pageBrut, /onClick=\{confirmer\} disabled=\{saving \|\| !fournSel \|\| fichiers\.length !== photos\.length \|\| enregistrementBloque\}/);
  assert.match(pageBrut, /onClick=\{archiverSansRapprocher\} disabled=\{saving \|\| !fournSel \|\| enregistrementBloque\}/);
  assert.match(page, /nomsFichiers: nomsFichiersSaisis, pasUnAvoir,/);
  assert.match(page, /montant: ht != null \? String\(-Math\.abs\(ht\)\) : ""/, "avoir pré-rempli en négatif");
  assert.equal((page.match(/rpc\("creer_avoir_fournisseur"/g) || []).length, 1, "un seul enregistrement d'avoir");
  // Scanner un document : même circuit, même garde.
  const scan = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  assert.match(scan, /const avoirFacture = \(fx\) => \{\s*const av = detecterAvoirSaisie\(/);
  assert.match(scan, /const pasUnAvoir = !!fx\?\.pasUnAvoir && av\.debloquable;/);
  for (const fn of ["const enregistrerFactureFg = async", "const enregistrerFacture = async"]) {
    const i = scan.indexOf(fn);
    assert.match(scan.slice(i, i + 400), /if \(refuserFactureSiAvoir\(\) \|\| refuserFactureSiDevise\(\)\) return;/, fn);
  }
  assert.match(scan, /<Header titre="Vérifier la facture" onBack=\{\(\) => setStep\("setup"\)\} \/>\s*\{encadreAvoirFx\}/);
  assert.match(scan, /encadreAvoir=\{encadreAvoirFx\} avoirBloque=\{avFx\.bloque\}/);
  assert.match(scan, /!fx\.enregistrement && !avFx\.bloque && !devFx\.bloque;/);
});

// ── Tâche 5 : fenêtre « Paiement trouvé » après l'attribution ───────────────
test("34. tâche 5 : bilan groupé — n° de facture créée sur chaque ligne enregistrée, jamais sur une refusée (exemples issus des tests, données fictives)", () => {
  const b = G.bilanAttributionGroupee([
    { ligne: L(), statut: G.RESULTAT_ENREGISTREE, factureId: "fact-1" },
    { ligne: L({ id: "l2", nom_fichier: "B.pdf", numero: "B-1" }), statut: G.RESULTAT_REFUSEE, erreur: "Cette facture existe déjà pour ce fournisseur." },
    { ligne: L({ id: "l3", nom_fichier: "C.pdf", numero: "C-9" }), statut: G.RESULTAT_ENREGISTREE_NON_RETIREE, erreur: "réseau coupé", factureId: "fact-3" },
    { ligne: L({ id: "l4", nom_fichier: "D.pdf", numero: "D-2" }), statut: G.RESULTAT_REFUSEE, erreur: "x", factureId: "ne-doit-pas-sortir" },
  ]);
  assert.deepEqual(b.lignes.map(x => x.factureId), ["fact-1", null, "fact-3", null]);
  assert.equal(b.texte, "2 / 4 factures enregistrées en frais généraux · 1 restée dans la liste · 2 refusées", "bilan inchangé");
  const d = sansCommentaires(lire("src/Renovation/importFacturesGroupeDonnees.js"));
  assert.match(d, /\{ ligne, statut: RESULTAT_ENREGISTREE, erreur: null, factureId: enr\.id \}/);
  assert.match(d, /\{ ligne, statut: RESULTAT_ENREGISTREE_NON_RETIREE, erreur: m\.erreur, factureId: enr\.id \}/);
});

test("35. tâche 5 : attribution une par une — même fenêtre que Scanner un document, seulement après un enregistrement réussi", () => {
  const page = sansCommentaires(lire("src/Renovation/RapprochementFactures.jsx"));
  assert.match(page, /import PropositionPaiementScan from "\.\/PropositionPaiementScan\.jsx";/, "composant existant réutilisé");
  assert.equal((page.match(/<PropositionPaiementScan /g) || []).length, 1, "une seule fenêtre dans la page");
  assert.match(page, /\{estAdmin && paiementAttribution && \(\s*<div data-rappro-attribution-paiement[\s\S]{0,400}<PropositionPaiementScan T=\{T\} acc=\{acc\} estAdmin=\{estAdmin\} piece=\{paiementAttribution\.piece\} \/>/, "administrateurs seulement");
  // Posée uniquement pour une facture venue de « À attribuer » (pas la saisie unitaire « Nouvelle facture »).
  assert.match(page, /const proposerPaiementAttribution = \(factureId\) => \{\s*if \(attribution && factureId\) setPaiementAttribution\(\{ piece: \{ type: "facture", id: factureId \}/);
  assert.equal((page.match(/setPaiementAttribution\(/g) || []).length, 2, "posée à un seul endroit, effacée à un seul endroit");
  assert.match(page, /useEffect\(\(\) => \{ if \(step !== "home"\) setPaiementAttribution\(null\); \}, \[step\]\);/, "effacée en quittant l'accueil");
  // Les trois enregistrements : la fenêtre n'est demandée qu'à la toute fin, après le succès.
  for (const [fn, id] of [["const confirmer = async", "f.id"], ["const enregistrerFg = async", "r.id"], ["const archiverSansRapprocher = async", "archivee?.id"]]) {
    const i = page.indexOf(fn);
    const corps = page.slice(i, page.indexOf("retourAccueil();", i) + 20);
    const j = corps.indexOf(`proposerPaiementAttribution(${id});`);
    assert.ok(j > 0, fn + " : fenêtre demandée");
    assert.match(corps.slice(j), /^proposerPaiementAttribution\([^)]*\);\s*retourAccueil\(\);/, fn + " : juste avant le retour à la liste");
    for (const echec of ["if (r.erreur)", "if (error)", "setSaveErr("]) {
      const k = corps.lastIndexOf(echec);
      if (k >= 0) assert.ok(k < j, fn + " : un échec (doublon refusé compris) sort avant la fenêtre");
    }
  }
  assert.match(page, /if \(r\.erreur\) \{ setSaveErr\(r\.erreur\); setSaving\(false\); return; \}/, "doublon refusé : sortie sans fenêtre");
});

test("36. tâche 5 : attribution groupée — pas de fenêtres enchaînées, « Chercher le paiement » par ligne enregistrée", () => {
  const comp = sansCommentaires(lire("src/Renovation/ImportFacturesGroupe.jsx"));
  assert.match(comp, /import PropositionPaiementScan from "\.\/PropositionPaiementScan\.jsx";/);
  assert.equal((comp.match(/<PropositionPaiementScan /g) || []).length, 1);
  assert.match(comp, /\{estAdmin && b\.factureId && paiementBilan !== b\.factureId && \(\s*<button data-import-groupe-chercher-paiement=\{b\.factureId\} onClick=\{\(\) => setPaiementBilan\(b\.factureId\)\}/);
  assert.match(comp, /Chercher le paiement/);
  assert.match(comp, /\{estAdmin && b\.factureId && paiementBilan === b\.factureId && \(\s*<PropositionPaiementScan T=\{T\} acc=\{acc\} estAdmin=\{estAdmin\} piece=\{\{ type: "facture", id: b\.factureId \}\} \/>/, "une seule fenêtre, sur clic");
  const i = comp.indexOf("const confirmerGroupe = async");
  const corps = comp.slice(i, comp.indexOf("};", i));
  assert.ok(!/PropositionPaiementScan|setPaiementBilan\(b|paiementsPourPieceScannee/.test(corps), "aucune fenêtre ouverte d'office après l'attribution groupée");
  assert.match(comp, /estAdmin = false \}\) \{/, "fermé par défaut");
  const page = sansCommentaires(lire("src/Renovation/RapprochementFactures.jsx"));
  assert.match(page, /onFraisGenerauxEnregistres=\{loadFacturesFg\} estAdmin=\{estAdmin\} \/>/);
  assert.match(page, /const estAdmin = profil\?\.role === "admin";/);
});

test("37. tâche 5 : composant de Scanner un document inchangé (mêmes règles, administrateurs seulement), journal, workflow", () => {
  const c = sansCommentaires(lire("src/Renovation/PropositionPaiementScan.jsx"));
  assert.match(c, /export default function PropositionPaiementScan\(\{ T, acc, estAdmin, piece \}\)/);
  assert.match(c, /if \(!estAdmin \|\| !piece\?\.id\) return null;/, "rien pour un non-administrateur");
  assert.match(c, /paiementsPourPieceScannee\(\{ type: piece\.type, row: p\.row \}, d\)/, "mêmes règles que la Banque");
  for (const t of ["Ce n'est pas ce paiement", "Plus tard", "Lier"]) assert.ok(c.includes(t), t);
  const scan = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  assert.match(scan, /const estAdmin = peutScannerFacture\(profil\);/);
  assert.match(lire("src/Renovation/factureScannee.mjs"), /export const peutScannerFacture = \(profil\) => profil\?\.role === "admin";/, "même restriction que Rapprochement factures (rôle admin)");
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Rapprochement factures : lier au paiement bancaire après l'attribution d'une facture importée"/);
  assert.match(lire(".github/workflows/verify-import-factures-groupe.yml"), /- 'src\/Renovation\/PropositionPaiementScan\.jsx'/);
});

// ── Tâche 6 : facture en devise étrangère (exemples issus des tests, données fictives) ──
test("38. tâche 6 : module pur, façade, une seule règle partagée", () => {
  const pur = sansCommentaires(lire("src/Renovation/detectionDevise.mjs"));
  assert.ok(!/supabase|new Date\(|Date\.now\(|localStorage|fetch\(|crypto\./.test(pur), "ni base, ni horloge, ni effet de bord");
  assert.match(lire("src/Renovation/detectionDevise.js"), /export \* from "\.\/detectionDevise\.mjs";/);
  assert.equal(G.detecterDeviseLigne, V.detecterDeviseLigne, "l'import groupé ré-exporte la règle partagée");
  assert.ok(!/\btaux\b|\*\s*0\.\d|\/\s*1\.\d|convertir\(/i.test(pur.replace(/à convertir/g, "")), "aucune conversion, aucun taux");
});

test("39. tâche 6 : indices reconnus, faux positifs écartés (exemples issus des tests, données fictives)", () => {
  // Nom de fichier : symbole ou code collé à un montant.
  const n = V.detecterDevise({ nomsFichiers: ["LOGICIEL - 06_11 - INV-0042 - 35.00$.pdf"] });
  assert.equal(n.etrangere, true); assert.equal(n.devise, "USD"); assert.equal(n.montantLu, 35);
  assert.match(n.raison, /nom du fichier porte un montant en dollars \(« 35\.00\$ »\)/);
  assert.equal(V.deviseNomFichier("x - $12.50.pdf").devise, "USD");
  assert.equal(V.deviseNomFichier("x - 18,50£.pdf").devise, "GBP");
  assert.equal(V.deviseNomFichier("x - CHF 40.pdf").devise, "CHF");
  assert.equal(V.deviseNomFichier("x - 120 USD.pdf").devise, "USD");
  // Remarques de la lecture (formulations du service de lecture).
  assert.equal(V.deviseRemarque("Montants exprimés en USD et non en EUR. Conversion à prévoir."), "USD");
  assert.equal(V.deviseRemarque("Facture en dollars US ($), pas en euros."), "USD");
  assert.equal(V.deviseRemarque("Prix en livres sterling."), "GBP");
  assert.equal(V.deviseRemarque("Montant total en dollars canadiens."), "CAD");
  // Champ de devise de la lecture, s'il existe.
  assert.equal(V.detecterDevise({ extraction: { devise: "GBP" } }).devise, "GBP");
  assert.equal(V.detecterDevise({ extraction: { devise: "EUR" } }).etrangere, false);
  // Faux positifs écartés : « $ » isolé dans un texte, euros, négation, noms sans montant.
  for (const r of [
    "Aucune TVA facturée : sous-total = montant dû = $35.00.",
    "Facture en euros, pas en dollars.",
    "Le règlement a été fait par CARTE BANCAIRE (EUR), pour 84.51 €.",
    "Le fournisseur est établi hors UE (Australie).",
    "Le numéro de facture est repris tel quel.",
  ]) assert.equal(V.deviseRemarque(r), null, r);
  for (const nom of ["GROSSISTE - 19_11 - 5042 - 17.54€ (1).pdf", "AUDIT-2026.pdf", "usd.pdf", "cadastre 2026.pdf", "facture.pdf"])
    assert.equal(V.deviseNomFichier(nom), null, nom);
  assert.equal(V.detecterDevise({}).etrangere, false);
  // Ligne « À attribuer » : remarques chargées avec la liste + nom du fichier.
  const L1 = { id: "d1", etat_lecture: "lue", nom_fichier: "facture.pdf", montant_ht: 20, montant_ttc: 20, incertitudes: ["Montants exprimés en USD et non en EUR."] };
  assert.equal(V.detecterDeviseLigne(L1).devise, "USD");
  assert.equal(V.detecterDeviseLigne({ ...L1, incertitudes: [] }).etrangere, false);
});

test("40. tâche 6 : textes, montant jamais présenté en euros, case obligatoire (exemples issus des tests, données fictives)", () => {
  const dev = V.detecterDevise({ nomsFichiers: ["LOGICIEL - 35.00$.pdf"], extraction: { montant_ttc: 35 } });
  assert.equal(V.texteEncadreDevise(dev), "Facture en dollars (35,00 $ lus) : les montants doivent être saisis en euros — reprenez le montant débité sur votre relevé bancaire (frais de carte compris ou non selon votre usage).");
  assert.equal(V.montantDeviseAffiche(35, dev), "35,00 (USD, à convertir)");
  assert.ok(!V.montantDeviseAffiche(35, dev).includes("€"), "jamais en euros");
  assert.equal(V.montantDeviseAffiche(null, dev), "illisible (USD)", "pas de 0 inventé");
  assert.equal(V.badgeDevise(dev), "$ USD");
  assert.equal(V.LIBELLE_CASE_EUROS, "J'ai saisi les montants en euros");
  assert.equal(V.raisonDeviseNonGroupable(dev), "Facture en dollars : à attribuer une par une pour saisir le montant en euros");
  // Garde d'enregistrement : refus tant que la case n'est pas cochée ; jamais pour une facture en euros.
  assert.match(V.refusEnregistrementDevise({ nomsFichiers: ["LOGICIEL - 35.00$.pdf"] }), /^Facture en dollars : saisissez les montants en euros .* cochez « J'ai saisi les montants en euros » avant d'enregistrer\.$/);
  assert.equal(V.refusEnregistrementDevise({ nomsFichiers: ["LOGICIEL - 35.00$.pdf"], montantsEnEuros: true }), null);
  assert.equal(V.refusEnregistrementDevise({ nomsFichiers: ["facture - 35.00€.pdf"] }), null);
  // Attribution groupée : jamais cochable, avec sa raison.
  const L2 = { id: "d2", etat_lecture: "lue", fournisseur_id: "f-log", numero: "INV-1", date_facture: "2026-11-06", montant_ht: 35, nom_fichier: "LOGICIEL - 35.00$.pdf", incertitudes: [] };
  const e = G.eligibiliteGroupeFg(L2, { proposition: { type: G.PROPOSITION_FRAIS_GENERAUX, categorie: "logiciel_abonnement" } });
  assert.deepEqual(e, { eligible: false, raison: "Facture en dollars : à attribuer une par une pour saisir le montant en euros." });
  const c = G.construireAttributionGroupeeFg({ lignes: [L2], propositions: { d2: { type: G.PROPOSITION_FRAIS_GENERAUX, categorie: "logiciel_abonnement" } } });
  assert.equal(c.aEnregistrer.length, 0); assert.equal(c.exclues.length, 1);
  // L'attribution une par une reste possible (non bloquant).
  assert.equal(G.attributionPossible(L2), true);
});

test("41. tâche 6 : écrans et couche données (Rapprochement, Scanner, liste, attribution groupée), journal, workflow", () => {
  const enc = sansCommentaires(lire("src/Renovation/EncadreDevise.jsx"));
  assert.match(enc, /if \(!dev\?\.etrangere\) return null;/);
  assert.match(enc, /SEMANTIC\.warning/, "encadré orange");
  assert.match(enc, /\{texteEncadreDevise\(dev\)\}/);
  assert.match(enc, /type="checkbox" checked=\{!!confirme\}/);
  assert.match(enc, /\{LIBELLE_CASE_EUROS\}/);
  // Couche données : TVA / TTC en devise jamais enregistrés comme des euros (circuit chantier).
  const sd = sansCommentaires(lire("src/Renovation/factureScanneeDonnees.js"));
  assert.match(sd, /\.etrangere\) \{\s*ligne = \{ \.\.\.ligne, montant_tva: null, montant_ttc: null \};/);
  assert.match(sd, /montantsEnEuros: !!p\?\.montantsEnEuros/);
  assert.match(sansCommentaires(lire("src/Renovation/facturesFraisGenerauxDonnees.js")), /nomsFichiers = \[\], montantsEnEuros = false \} = \{\}\) \{/);
  // Rapprochement factures : case propre à CETTE facture, encadré en tête, envoyée aux enregistrements.
  const page = sansCommentaires(lire("src/Renovation/RapprochementFactures.jsx"));
  const pageBrut = lire("src/Renovation/RapprochementFactures.jsx");
  assert.match(page, /const deviseSaisie = detecterDevise\(\{ extraction, nomsFichiers: nomsFichiersSaisis \}\);/);
  assert.match(page, /const eurosConfirmes = !!cleFactureDevise && eurosConfirmesPour === cleFactureDevise;/);
  assert.match(page, /const deviseBloque = deviseSaisie\.etrangere && !eurosConfirmes;/);
  assert.match(pageBrut, /\{encadreAvoir\}\s*\{encadreDevise\}/);
  assert.match(pageBrut, /encadreDevise=\{encadreDevise\} deviseBloque=\{deviseBloque\}/);
  assert.equal((page.match(/montantsEnEuros: eurosConfirmes/g) || []).length, 2, "chantier et frais généraux");
  // Scanner un document.
  const scan = sansCommentaires(lire("src/Renovation/CaptureCommandeMobile.jsx"));
  assert.match(scan, /const dev = detecterDevise\(\{ extraction: fx\?\.extraction \|\| null, nomsFichiers: nomsFichiersScan\(\) \}\);/);
  assert.match(scan, /\{encadreAvoirFx\}\s*\{encadreDeviseFx\}/);
  assert.match(scan, /encadreDevise=\{encadreDeviseFx\} deviseBloque=\{devFx\.bloque\}/);
  assert.equal((scan.match(/montantsEnEuros: deviseFacture\(facture\)\.eurosConfirmes/g) || []).length, 2);
  // Liste « À attribuer » : badge, montant « à convertir ».
  const comp = sansCommentaires(lire("src/Renovation/ImportFacturesGroupe.jsx"));
  assert.match(comp, /data-import-groupe-badge-devise[^>]*>\{badgeDevise\(dev\)\}<\/span>/);
  assert.match(comp, /\{montantDeviseAffiche\(l\.montant_ht, dev\)\} HT/);
  // Journal et workflow.
  assert.match(lire("src/Renovation/journalMaj.js"), /titre: "Rapprochement factures et Scanner un document : avertissement pour les factures en dollars \(ou autre devise\)"/);
  const wf = lire(".github/workflows/verify-import-factures-groupe.yml");
  for (const f of ["detectionDevise.mjs", "detectionDevise.js", "EncadreDevise.jsx"]) assert.ok(wf.includes(`- 'src/Renovation/${f}'`), f);
});

let echecs = 0;
for (const [nom, f] of cas) {
  try { await f(); console.log(`  ok  ${nom}`); } catch (e) { echecs++; console.log(`  ECHEC ${nom}\n      ${String(e.message).split("\n")[0]}`); }
}
console.log(`\n${cas.length - echecs}/${cas.length} contrôles conformes`);
process.exit(echecs ? 1 : 0);
