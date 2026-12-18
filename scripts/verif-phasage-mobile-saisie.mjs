#!/usr/bin/env node
// Projet « Phasage utilisable sur téléphone » — tâche 3 : feuille du bas
// « mise à jour rapide » d'une tâche (src/Renovation/PhasageV2.jsx).
//
//   node scripts/verif-phasage-mobile-saisie.mjs
//
// Contrôles statiques (lecture des fichiers source) :
//   1. la feuille n'existe que sur téléphone : toucher une carte l'ouvre sur
//      téléphone ; sur ordinateur le clic ouvre toujours la fenêtre complète ;
//      le mode « choisir plusieurs » garde son comportement ; la feuille se
//      referme si l'on repasse sur ordinateur ;
//   2. mêmes fonctions d'écriture que le panneau au survol (majAvancementTache,
//      champDateAvancement, updateTache { heures_reelles }, toggleOuvrier,
//      setRapportsModal, setEditingTache) — aucune écriture directe, aucune
//      règle de calcul nouvelle ;
//   3. gros boutons 0 / 25 / 50 / 75 / 100 % + champ libre ;
//   4. tâche suivie en quantités (allumée) : lecture seule, sans boutons % ;
//   5. heures réelles en lecture seule si la tâche a des pointages ;
//   6. .p2-tache-expand absent sur téléphone, intact sur ordinateur (survol) ;
//   7. cibles ≥ 44 px, textes ≥ 15 px, feuille au-dessus de la barre du bas
//      (portail dans document.body, z-index 1000), défilement, bouton fermer
//      collant.
// Node pur, aucune dépendance, aucun accès réseau, aucune base.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");
const sansCommentaires = (src) => src
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split("\n").filter((l) => !l.trimStart().startsWith("//")).join("\n");

const erreurs = [];
const exiger = (cond, message) => { if (!cond) erreurs.push(message); };

const BRUT = lire("src/Renovation/PhasageV2.jsx");
const P = sansCommentaires(BRUT);
const tranche = (texte, debut, fin) => {
  const i = texte.indexOf(debut);
  if (i === -1) return "";
  const j = texte.indexOf(fin, i + debut.length);
  return j === -1 ? "" : texte.slice(i, j);
};

// ─── 1. Téléphone seulement ───────────────────────────────────────────────
exiger(/const isMobile = useIsMobile\(\);/.test(P), "PhasageV2.jsx : const isMobile = useIsMobile();");
exiger(lire("src/hooks.js").includes('const requete = "(max-width: 767px)";'), "src/hooks.js : useIsMobile doit rester à 767 px");
exiger(/const \[saisieMobileTacheId, setSaisieMobileTacheId\] = useState\(null\);/.test(P), "état de la feuille (saisieMobileTacheId) introuvable");
exiger(/useEffect\(\(\) => \{ if \(!isMobile\) setSaisieMobileTacheId\(null\); \}, \[isMobile\]\);/.test(P),
  "la feuille doit se refermer quand on repasse sur ordinateur");
// Projet v2, tâche 1 : sur téléphone la carte devient une ligne dense
// (listeDenseMobile) ; l'ordinateur garde sa bulle (rendreTache).
exiger(/const toucherLigne = \(t\) => \(selectionTaches \? basculerSelection\(t\.id\) : setSaisieMobileTacheId\(t\.id\)\);/.test(P)
  && /onClick: \(\) => toucherLigne\(t\)/.test(P),
  "ligne téléphone : sélection multiple inchangée ; sinon toucher → feuille");
exiger(/onClick=\{\(\) => \(selectionTaches \? basculerSelection\(t\.id\)\s*: setEditingTache\(\{ ouvrageId: selectedOuvrage\.id, tacheId: t\.id \}\)\)\}>/.test(P),
  "ordinateur : sélection multiple inchangée ; clic → fenêtre complète (setEditingTache)");
exiger(/\{isMobile \? listeDenseMobile\(\) : blocTachesParPiece\(taches, rendreTache\)\}/.test(P),
  "téléphone : ligne dense ; ordinateur : bulle d'origine");

const feuille = tranche(P, "const feuilleSaisieMobile = () => {", "document.body");
exiger(feuille.length > 0, "feuille « mise à jour rapide » (feuilleSaisieMobile) introuvable");
exiger(/if \(!isMobile \|\| saisieMobileTacheId == null\) return null;/.test(feuille), "feuille : rendue sur téléphone seulement");
exiger(/\{feuilleSaisieMobile\(\)\}/.test(P), "feuille : appelée dans la colonne Tâches");
exiger(/const t = \(o\.taches \|\| \[\]\)\.find\(x => String\(x\.id\) === String\(saisieMobileTacheId\)\);/.test(feuille),
  "feuille : la tâche est relue dans l'ouvrage à chaque rendu (valeur écrite affichée)");

// ─── 2. Mêmes fonctions d'écriture que le panneau au survol ────────────────
const panneau = tranche(P, '<div className="p2-tache-expand" onClick={e => e.stopPropagation()}>', "const feuilleSaisieMobile");
exiger(panneau.length > 0, "panneau au survol (.p2-tache-expand) introuvable");
exiger(/majAvancementTache\(selectedOuvrage\.id, t, n\)/.test(panneau) && /majAvancementTache\(o\.id, t, /.test(feuille),
  "avancement : même fonction (majAvancementTache) dans le panneau et la feuille");
exiger(/champDateAvancement\(t\)/.test(panneau) && /champDateAvancement\(t, /.test(feuille), "date « réalisé le » : même champ (champDateAvancement)");
exiger(/updateTache\(selectedOuvrage\.id, t\.id, \{ heures_reelles: n \}\)/.test(panneau)
  && /onValeur=\{v => \{ if \(pointee\) return; updateTache\(o\.id, t\.id, \{ heures_reelles: v \}\); \}\}/.test(feuille),
  "heures réelles : même écriture (updateTache { heures_reelles }), bloquée si pointages");
exiger(/const pointee = tachePointages\(t\)\.length > 0;/.test(feuille) && /readOnly=\{pointee\}/.test(feuille),
  "heures réelles : lecture seule si la tâche a des pointages (comme le panneau)");
exiger(/readOnly=\{tachePointages\(t\)\.length > 0\}/.test(panneau), "panneau : heures réelles en lecture seule si pointages (inchangé)");
exiger(/toggleOuvrier\(selectedOuvrage\.id, t\.id, nom\)/.test(panneau) && /onClick=\{\(\) => toggleOuvrier\(o\.id, t\.id, nom\)\}/.test(feuille),
  "ouvriers : même fonction (toggleOuvrier)");
exiger(/\{ouvriers\.map\(nom => \{/.test(feuille) && /ouvriers\.map\(nom => \{/.test(panneau), "ouvriers : même liste (ouvriers)");
exiger(/setRapportsModal\(\{ tacheNom: nomTache\(t\), tacheId: t\.id, rapports: crs \}\)/.test(feuille) && /const crs = rapportsPourTache\(t\);/.test(feuille),
  "comptes rendus : même fenêtre et mêmes comptes rendus que le bouton de l'ordinateur");
exiger(/Comptes rendus \(\{n\}\)/.test(feuille) && /\{n > 0 && \(/.test(feuille), "comptes rendus : bouton « Comptes rendus (N) » seulement s'il y en a");
exiger(/setEditingTache\(\{ ouvrageId: o\.id, tacheId: t\.id \}\)/.test(feuille) && /Modifier tout/.test(feuille),
  "« Modifier tout » ouvre la fenêtre complète existante");
// Aucune écriture directe ni nouvelle règle de calcul dans la feuille.
exiger(!/updateOuvrages\(|supabase|enregistrer\(|avancement:/.test(feuille), "feuille : aucune écriture directe (updateOuvrages, supabase, champ avancement)");
const ecrituresFeuille = [...feuille.matchAll(/\b(updateTache|majAvancementTache|toggleOuvrier|updateTacheQte|corrigerAvancementQte|choisirDateAvancement)\(/g)].map(m => m[1]);
exiger(ecrituresFeuille.every(f => ["updateTache", "majAvancementTache", "toggleOuvrier"].includes(f)),
  `feuille : seules les écritures du panneau sont permises (trouvé ${[...new Set(ecrituresFeuille)].join(", ")})`);
exiger(/const av = Math\.max\(0, Math\.min\(100, parseInt\(t\.avancement\) \|\| 0\)\);/.test(feuille), "avancement affiché : même lecture que la ligne (avancementLigne) et l'ordinateur");

// ─── 3. Boutons 0 / 25 / 50 / 75 / 100 % + champ libre ────────────────────
exiger(/\{\[0, 25, 50, 75, 100\]\.map\(p => \(/.test(feuille), "boutons d'avancement 0 / 25 / 50 / 75 / 100 %");
exiger(/onClick=\{\(\) => majAvancementTache\(o\.id, t, p\)\}/.test(feuille), "boutons d'avancement : majAvancementTache");
exiger(/<InputNombre min="0" max="100" valeur=\{t\.avancement \?\? ""\}[\s\S]*?entier onValeur=\{v => majAvancementTache\(o\.id, t, v\)\} vide=\{0\}/.test(feuille),
  "champ libre : même saisie que le panneau (entier, vide = 0, majAvancementTache)");

// ─── 4. Suivi en quantités : lecture seule, sans boutons % ────────────────
exiger(/const sq = suiviQte\(t, o\);/.test(feuille) && /const enQuantite = sq\.mode === MODE_QUANTITE && sq\.allumee;/.test(feuille),
  "quantités : même condition que le panneau (MODE_QUANTITE et allumée)");
const brancheQte = tranche(feuille, "{enQuantite ? (", ") : (<>");
exiger(brancheQte.length > 0, "quantités : branche lecture seule introuvable");
exiger(/libelleQuantite\(sq\.cumul, sq\.quantite, sq\.unite\)\} · \{sq\.avancement\} %/.test(brancheQte), "quantités : affichage « cumul / prévu · N % » comme le panneau");
exiger(!/majAvancementTache|InputNombre|\[0, 25/.test(brancheQte), "quantités : aucun bouton ni champ d'avancement");

// ─── 6. Panneau au survol : ordinateur seulement, intact ──────────────────
exiger(/\{!isMobile && \(\s*<div className="p2-tache-expand" onClick=\{e => e\.stopPropagation\(\)\}>/.test(P),
  ".p2-tache-expand : rendu sur ordinateur seulement (remplacé par la feuille sur téléphone)");
exiger(/\.p2-bubble:hover \.p2-tache-expand \{\s*max-height: 220px;/.test(BRUT), ".p2-tache-expand : ouverture au survol inchangée");
exiger(/\.p2-tache-expand \{\s*max-height: 0;\s*opacity: 0;/.test(BRUT), ".p2-tache-expand : replié par défaut (inchangé)");

// ─── 7. Cibles, textes, empilement, défilement ────────────────────────────
exiger(/return createPortal\(/.test(feuille), "feuille : rendue dans document.body (au-dessus de la barre du bas et de la bulle)");
exiger(/position: "fixed", inset: 0, zIndex: 1000/.test(feuille), "feuille : fond fixe, z-index 1000 (comme le menu « ⋯ »)");
exiger(/maxHeight: "88dvh", overflowY: "auto"/.test(feuille), "feuille : défile si elle dépasse l'écran");
exiger(/position: "sticky", top: 0/.test(feuille) && /aria-label="Fermer"[\s\S]{0,120}width: 44, height: 44/.test(feuille),
  "feuille : en-tête collant avec bouton Fermer 44 × 44 px toujours visible");
exiger(/role="dialog" aria-modal="true"/.test(feuille), "feuille : role=dialog");
// (minWidth: 0 = autoriser un élément à rétrécir, ce n'est pas une cible.)
const hauteurs = [...feuille.matchAll(/\b(?:minHeight|height|minWidth|width): (\d+)\b/g)].map(m => Number(m[1])).filter(h => h > 0);
exiger(hauteurs.length > 0 && hauteurs.every(h => h >= 44), `feuille : cibles d'au moins 44 px (trouvé ${hauteurs.join(", ")})`);
exiger(/minHeight: 48, minWidth: 48/.test(feuille), "feuille : gros boutons de 48 px");
const polices = [...feuille.matchAll(/fontSize: (\d+)/g)].map(m => Number(m[1]));
exiger(polices.length > 0 && polices.every(f => f >= 15), `feuille : textes d'au moins 15 px (trouvé ${polices.join(", ")})`);
exiger(/ligneHeuresMobile\(t, 15\)/.test(feuille), "feuille : ligne des heures de la carte, en 15 px");
exiger(!/FONT\./.test(feuille), "feuille : pas de taille FONT.* (trop petite au doigt)");

// ─── Résultat ─────────────────────────────────────────────────────────────
if (erreurs.length) {
  console.error(`ÉCHEC — ${erreurs.length} problème(s) sur la feuille « mise à jour rapide » du Phasage :`);
  for (const e of erreurs) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("OK — feuille « mise à jour rapide » du Phasage : téléphone seulement, mêmes écritures que le panneau, boutons 0-100 %, quantités en lecture, cibles ≥ 44 px, ordinateur inchangé.");
