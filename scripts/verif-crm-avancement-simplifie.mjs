#!/usr/bin/env node
// Vérifie la tâche 8 du projet simplification-crm : vue « Avancement » du tableau CRM simplifiée.
//
//   node scripts/verif-crm-avancement-simplifie.mjs
//
// Sans base ni réseau : modules purs exécutés (avancementVue.mjs, crmPresentation.mjs, dossierVue.mjs,
// ficheDossierVue.mjs) sur des données fictives (exemple issu des tests, données fictives) + lecture statique des écrans.
//   - plus de grille à 11 colonnes ni d'en-tête à libellés verticaux ;
//   - une ligne par dossier : barre de progression compacte, étape en cours NOMMÉE, « x/y étapes », qui a la main,
//     prochaine action + échéance, motif d'alerte ; légende réduite à une ligne discrète ;
//   - un clic sur la ligne la déplie sur place (une seule à la fois, second clic = replier) ;
//   - la ligne dépliée montre le chemin de la mission (mêmes fonctions que l'écran mission) et l'étape choisie
//     (par défaut l'étape en cours) ouverte EN LIGNE : plus de panneau latéral ;
//   - « Ouvrir la fiche client » est la seule navigation (tâche 9 : la fiche client d'abord, mission mise en avant) ;
//   - mêmes fonctions de calcul qu'avant (aucun recalcul) ; carte sur téléphone, barre sur une rangée ;
//   - entrée du journal des mises à jour.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { lignesAvancement, attentionRequise } from "../src/Invest/crm/avancementVue.mjs";
import { urgenceLigne, ouEnEstOn } from "../src/Invest/crm/crmPresentation.mjs";
import { ruban } from "../src/Invest/dossiers/dossierVue.mjs";
import { cheminEtapes, basculerDepliee } from "../src/Invest/dossiers/ficheDossierVue.mjs";
import { ETAPES_PARCOURS } from "../src/Invest/dossiers/parcours.mjs";
import { JOURNAL_MAJ } from "../src/Renovation/journalMaj.js";

const racine = fileURLToPath(new URL("..", import.meta.url));
const lire = (rel) => readFileSync(join(racine, rel), "utf8");
const sansCommentaires = (s) => s.replace(/^\s*\/\/.*$/gm, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*\*[\s\S]*?\*\//g, "");
const AV = sansCommentaires(lire("src/Invest/crm/CrmAvancement.jsx"));
const V2 = sansCommentaires(lire("src/Invest/crm/CrmV2.jsx"));
const PA = sansCommentaires(lire("src/Invest/crm/CrmEtapePanneau.jsx"));
// Tâche 9 : le chemin + l'étape en ligne sont extraits dans MissionSurPlace, partagé avec la carte de mission de la fiche client.
const SP = sansCommentaires(lire("src/Invest/crm/MissionSurPlace.jsx"));
const WF = lire(".github/workflows/verifications.yml");

let echecs = 0;
const test = (nom, f) => {
  try { f(); console.log(`OK  ${nom}`); } catch (e) { echecs++; console.error(`KO  ${nom}\n    ${e.message}`); }
};
const depuis = (src, debut) => { const i = src.indexOf(debut); assert.ok(i >= 0, `introuvable : ${debut}`); return src.slice(i); };

// ── Données fictives (exemple issu des tests, données fictives) ──────────────
const AUJ = "2026-12-16";
const utilisateurs = [{ id: "u1", nom: "Conseiller Fictif", email: "conseiller@exemple.test", actif: true }];
const clients = [{ id: "c1", nom: "FICTIF", prenom: "Client" }, { id: "c2", nom: "EXEMPLE", prenom: "Autre" }];
const dossiers = [
  { id: "d1", client_id: "c1", reference: "INV-TEST-0001", libelle: "Mission fictive", statut: "actif", type_mission: "accompagnement_acquisition", conseiller_id: "u1" },
  { id: "d2", client_id: "c2", reference: "INV-TEST-0002", libelle: "Autre mission fictive", statut: "actif", type_mission: "accompagnement_acquisition", conseiller_id: "u1" },
];
const etape = (dossier, cle, statut, extra = {}) => ({ id: `${dossier}-${cle}`, dossier_id: dossier, operation_id: null, etape: cle, statut, ...extra });
const etapes = [
  // d1 : 2 étapes terminées, Documents en cours chez le client avec une échéance dépassée, « Suivi » absente (dossier historique).
  etape("d1", "signature", "terminee"), etape("d1", "collecte", "terminee"),
  etape("d1", "documents", "en_cours", { balle: "client", prochaine_action: "Relancer pour les avis d'imposition", echeance: "2026-12-10" }),
  ...["analyse", "strategie", "recherche", "opportunites", "financement", "structuration", "acquisition"].map((c) => etape("d1", c, "a_venir")),
  // d2 : Analyse bloquée.
  etape("d2", "signature", "terminee"),
  etape("d2", "analyse", "bloquee", { balle: "profero", balle_utilisateur_id: "u1", blocage_motif: "Pièce manquante" }),
];
const lignes = lignesAvancement({ dossiers, clients, etapes, taches: [], utilisateurs, aujourdhui: AUJ });
const L = (id) => lignes.find((l) => l.dossierId === id);

test("1. plus de grille à 11 colonnes ni d'en-tête à libellés verticaux", () => {
  assert.ok(!/NB_ETAPES_VISIBLES|writingMode|repeat\(\$\{|MARQUE\.marine800|crm-av-ent|ETAPES_PARCOURS/.test(AV), "CrmAvancement : grille / en-tête vertical retirés");
  assert.ok(!/crm-av-ent|crm-av-num|crm-av-date|max-width:1280px/.test(V2), "CrmV2 : styles de l'ancienne grille retirés");
});

test("2. une ligne lisible : client, référence · offre · conseiller, barre compacte, étape en cours nommée, x/y étapes", () => {
  assert.match(AV, /data-barre-avancement="oui"/);
  assert.match(AV, /\{ligne\.cellules\.map\(\(c\) => \(/, "un segment par étape, lu des cellules déjà calculées");
  assert.match(AV, /data-etape-en-cours="oui"[\s\S]{0,200}\{oe\.etape\}<\/b>/, "étape en cours nommée (ouEnEstOn)");
  assert.match(AV, /`\$\{l\.terminees\}\/\$\{l\.applicables\} étapes`/);
  assert.match(AV, /\[l\.reference, offre \? offre\.court \|\| offre\.libelle : null, l\.conseiller \|\| "conseiller non renseigné"\]/);
  assert.match(AV, /offreDe\(typeMission\.get\(l\.dossierId\)\)/, "offre lue par la fonction des offres, pas recalculée");
  for (const lib of ["Terminée", "En cours", "En attente d'un tiers", "Bloquée", "À venir"]) assert.ok(AV.includes(`"${lib}"`), lib);
  assert.match(AV, /data-legende-avancement="oui" style=\{\{ display: "flex"[^}]*fontSize: 11,/, "légende sur une ligne discrète");
  // Exemple issu des tests, données fictives : Documents est l'étape en cours de d1, 2 étapes sur 10 renseignées sont faites.
  const d1 = L("d1");
  assert.equal(ouEnEstOn(d1, AUJ).etape, "3. Documents");
  assert.equal(ouEnEstOn(d1, AUJ).main, "Client");
  assert.equal(`${d1.terminees}/${d1.applicables}`, "2/10");
  assert.equal(d1.cellules.find((c) => c.actuelle).etat.ton, "bleu");
  assert.equal(L("d2").cellules.find((c) => c.actuelle).etat.ton, "rouge", "étape bloquée en rouge");
});

test("3. à droite : qui a la main, prochaine action, échéance colorée, motif d'alerte ; trait d'urgence à gauche", () => {
  const droite = depuis(AV, 'data-ou-en-est-on="oui"');
  assert.match(droite, /la main : \$\{oe\.main \|\| "non renseignée"\}/);
  assert.match(droite, /oe\.action \|\| "Aucune action prévue"/);
  assert.match(droite, /oe\.echeance\.vide \? "Échéance : sans date" : `Échéance : \$\{oe\.echeance\.texte\}`/, "« sans date » dit explicitement");
  assert.match(droite, /TON_TEXTE\[oe\.echeance\.ton\]/);
  assert.match(droite, /motifs\.map\(\(m\) => <Motif /);
  assert.match(AV, /borderLeft: `4px solid \$\{urgence === "normal" \? "transparent" : trait\}`/);
  // Exemple issu des tests, données fictives.
  const d1 = L("d1");
  assert.equal(urgenceLigne(d1, AUJ), "retard");
  assert.equal(ouEnEstOn(d1, AUJ).echeance.ton, "rouge");
  assert.ok(attentionRequise(L("d2").signaux).some((m) => m.code === "bloquee"), "motif « Étape bloquée »");
});

test("4. clic sur la ligne : elle se déplie sur place, une seule à la fois, second clic = replier", () => {
  assert.match(AV, /const \[ouverte, setOuverte\] = useState\(null\);/);
  assert.equal((AV.match(/useState\(/g) || []).length, 2, "un seul dossier déplié + l'étape ouverte : aucun autre état");
  assert.match(AV, /const suivante = basculerDepliee\(ouverte, l\.dossierId\);/);
  assert.match(AV, /setEtapeOuverte\(suivante \? l\.etapeActuelle\?\.cle \?\? null : null\);/, "par défaut, l'étape en cours est ouverte");
  assert.match(AV, /role="button" tabIndex=\{0\} aria-expanded=\{estOuverte\}/);
  assert.match(AV, /onClick=\{\(\) => basculer\(l\)\}/);
  assert.match(AV, /\{estOuverte && \(\s*<Depliee /);
  assert.equal(basculerDepliee(null, "d1"), "d1");
  assert.equal(basculerDepliee("d1", "d1"), null);
  assert.equal(basculerDepliee("d1", "d2"), "d2", "ouvrir une autre ligne referme la première");
});

test("5. ligne dépliée : chemin de la mission (mêmes fonctions) et étape ouverte en ligne, plus de panneau latéral", () => {
  const dep = depuis(AV, "function Depliee(");
  // La ligne dépliée délègue à MissionSurPlace (même composant que la carte de mission de la fiche client).
  assert.match(dep, /<MissionSurPlace T=\{T\} dossier=\{\{ id: ligne\.dossierId, reference: ligne\.reference, enCours: ligne\.enCours \}\} etapes=\{donnees\?\.etapes \|\| \[\]\}/);
  assert.match(dep, /etape=\{etape\} onEtape=\{onEtape\} onChange=\{onChange\}/);
  // Même chemin que l'écran mission : ruban des lignes du dossier + cheminEtapes, étape en cours = etapeCourante (= ligne.etapeActuelle).
  assert.match(SP, /etapes\.filter\(\(e\) => e\.dossier_id === dossier\.id && !e\.operation_id\)/);
  assert.match(SP, /etapeCourante\(siennes\)\?\.etape \?\? null/);
  assert.match(SP, /ruban\(siennes, utilisateurs\)/);
  assert.match(SP, /cheminEtapes\(parcours, courante\)/);
  assert.match(SP, /<CheminEtapes T=\{T\} pastilles=/);
  assert.match(SP, /onClic=\{\(x\) => onEtape\(x\.cle\)\} ouverte=\{etape\}/);
  assert.match(SP, /<EtapeDepliee T=\{T\} cle=\{ch\.cle\}/);
  assert.match(SP, /<CrmEtapePanneau key=\{ligneEtape\.id\} T=\{T\} ligne=\{ligne\} cellule=\{\{ id: ligneEtape\.id, etape: ch\.cle \}\}/);
  assert.match(SP, /Étape absente : elle n'est pas enregistrée pour ce dossier/);
  assert.ok(!/supabase|\.(update|insert|delete|upsert)\(/.test(SP), "MissionSurPlace ne lit ni n'écrit rien lui-même");
  assert.match(AV, /onEtape=\{\(cle\) => setEtapeOuverte\(\(c\) => basculerDepliee\(c, cle\)\)\}/);
  // Le contenu de l'étape : PanneauEtape en ligne (comme l'étape dépliée de la mission), sans enveloppe latérale.
  assert.match(PA, /<PanneauEtape T=\{T\} cle=\{cellule\.etape\} enLigne /);
  assert.ok(!/position: "fixed"|inv-fenetre|role="dialog"/.test(PA), "CrmEtapePanneau : plus de fenêtre ni de voile");
  assert.match(PA, /Chargement de l'étape…/, "chargement dit, jamais un vide");
  assert.match(PA, /data-etape-illisible="oui"/, "lecture impossible affichée sur place");
  assert.ok(!/etapeOuverte|<CrmEtapePanneau |onCellule|import CrmEtapePanneau/.test(V2), "CrmV2 n'ouvre plus de panneau latéral");
  assert.ok(!/onCellule/.test(AV));
  assert.match(V2, /onChange=\{\(texte\) => \{ setMessage\(texte\); charger\(\); \}\}/, "après une modification, tout est relu");
  // Exemple issu des tests, données fictives : chemin et barre lisent les mêmes lignes d'étapes.
  for (const id of ["d1", "d2"]) {
    const l = L(id);
    const chemin = cheminEtapes(ruban(etapes.filter((e) => e.dossier_id === id), utilisateurs), l.etapeActuelle?.cle ?? null);
    assert.deepEqual(chemin.map((x) => x.cle), l.cellules.map((c) => c.etape), "même ordre d'étapes");
    assert.deepEqual(chemin.filter((x) => x.courante).map((x) => x.cle), l.cellules.filter((c) => c.actuelle).map((c) => c.etape), "même étape en cours");
    chemin.forEach((x, k) => {
      const c = l.cellules[k];
      assert.equal(x.etat === "fait", c.etat.cle === "terminee", `${id}/${x.cle} : fait`);
      assert.equal(x.etat === "bloque", c.etat.cle === "bloquee", `${id}/${x.cle} : bloquée`);
      assert.equal(x.cliquable, !!c.id, `${id}/${x.cle} : présente`);
    });
  }
  const suivi = cheminEtapes(ruban(etapes.filter((e) => e.dossier_id === "d1"), utilisateurs), "documents").find((x) => x.cle === "suivi");
  assert.equal(suivi.statutLibelle, "Étape absente", "étape absente jamais montrée comme faite");
  assert.equal(L("d1").cellules.find((c) => c.etape === "suivi").etat.cle, "absente");
});

test("6. « Ouvrir la fiche client » : seule navigation, explicite (tâche 9 : la fiche client d'abord)", () => {
  assert.match(AV, /data-ouvrir-fiche-client="oui" onClick=\{onOuvrirFiche\}/);
  assert.match(AV, />Ouvrir la fiche client →</);
  assert.ok(!/Ouvrir la mission/.test(AV), "plus d'accès direct à la mission depuis le tableau");
  assert.match(AV, /onOuvrirFiche=\{\(\) => onClient\(l\.clientId, l\.dossierId\)\}/);
  assert.equal((AV.match(/onClient\(/g) || []).length, 1, "aucun autre clic ne quitte le tableau");
  assert.match(V2, /<CrmAvancement [\s\S]*?onClient=\{ouvrirFicheMission\}/);
});

test("7. mêmes fonctions de calcul qu'avant, aucun recalcul ni écriture dans le tableau", () => {
  for (const f of ["urgenceLigne(", "ouEnEstOn(", "attentionRequise("]) assert.ok(AV.includes(f), f);
  assert.match(V2, /lignesAvancement\(/);
  assert.match(V2, /filtrerAvancement\(/);
  assert.ok(!/supabase/.test(AV), "CrmAvancement ne lit rien lui-même : il reçoit les lignes déjà calculées");
  assert.ok(!/\.(update|insert|delete|upsert)\(/.test(AV + V2), "tableau en lecture seule");
  assert.ok(!/from "\.\.\/dossiers\/offre2Vue"|friseMission/.test(AV), "pas de frise Offre 2 recalculée dans le tableau");
  assert.equal(ETAPES_PARCOURS.length, L("d1").cellules.length);
});

test("8. téléphone : la ligne devient une carte, la barre reste sur une rangée", () => {
  assert.match(V2, /@media \(max-width:1100px\)\{\.crm-av-bloc\{[^}]*border-radius:12px[^}]*\}\.crm-av-lig\{grid-template-columns:1fr;/);
  const barre = depuis(AV, "function Barre(");
  assert.match(barre, /style=\{\{ display: "flex", gap: 3, alignItems: "center", height: 14, minWidth: 0 \}\}/);
  assert.ok(!/flexWrap/.test(barre.slice(0, barre.indexOf("\n}\n"))), "la barre ne passe jamais à la ligne");
});

test("9. filtres, tuiles, compteurs et tri inchangés", () => {
  assert.match(V2, /KPI_SYNTHESE\.map/);
  assert.match(V2, /<CrmBarreOutils /);
  assert.match(V2, /const visiblesAvancement = useMemo\(\(\) => \{/);
  assert.match(V2, /lignes=\{visiblesAvancement\}/);
});

test("10. journal des mises à jour et étape de vérification", () => {
  const e = JOURNAL_MAJ.find((x) => x.titre === "CRM Clients : la vue Avancement se lit d'un coup d'œil, chaque dossier s'ouvre sur place");
  assert.ok(e, "entrée présente");
  assert.equal(e.date, "2026-12-16");
  assert.equal(e.type, "amelioration");
  assert.deepEqual(e.pages, [{ id: "crm", label: "CRM Clients" }]);
  assert.match(e.comment, /Ouvrir la mission/);
  assert.match(WF, /run: node scripts\/verif-crm-avancement-simplifie\.mjs/);
});

console.log(echecs ? `\n${echecs} vérification(s) en échec` : "\nToutes les vérifications réussies (exemple issu des tests, données fictives)");
process.exit(echecs ? 1 : 0);
