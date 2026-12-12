#!/usr/bin/env node
// Vérification « Bilan de semaine sur téléphone » (projet appli mobile bureau,
// tâche 8).
//
//   node scripts/verif-mobile-bilan-semaine.mjs
//
// Contrôles statiques (lecture des fichiers source) : échoue si les
// adaptations téléphone de la page « Bilan de semaine » (id bilan-semaine)
// disparaissent :
//   - la page porte son propre défilement (flex 1, minHeight 0, overflowY auto,
//     défilement inertiel), y compris l'onglet « Détail des comptes rendus » ;
//   - sur téléphone, la carte de chaque chantier montre TOUTES les colonnes du
//     tableau ordinateur (et les 4 marges détaillées), avec la même raison
//     quand la marge devis n'est pas calculable ; la case « Détail des marges »
//     n'est plus cachée ;
//   - « relevé pas encore disponible » reste écrit (une impossibilité reste
//     visible) ;
//   - les tableaux larges (tendances par lot, bilan de clôture) ont une vue
//     en cartes sur téléphone ; le tableau des lots défile dans son cadre ;
//   - cibles tactiles ≥ 40 px sous le point de rupture ;
//   - fenêtres « Mail » et « Word » qui tiennent dans l'écran ;
//   - l'entrée du Journal des MAJ existe (cherchée par son titre).
//
// Node pur, aucune dépendance, aucun accès réseau ni base.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RACINE = join(dirname(fileURLToPath(import.meta.url)), "..");
const lire = (f) => readFileSync(join(RACINE, f), "utf8");

let n = 0;
const echecs = [];
function ok(cond, message) {
  n += 1;
  if (cond) console.log(`  ok  ${message}`);
  else { console.error(`  ÉCHEC  ${message}`); echecs.push(message); }
}

const periode = lire("src/Renovation/BilanPeriode.jsx");
const semaine = lire("src/Renovation/BilanSemaine.jsx");
const journal = lire("src/Renovation/journalMaj.js");

console.log("Bilan de période (onglet « Bilan de la période »)");
ok(/import \{ useIsMobile \} from "\.\.\/hooks";/.test(periode) && /const isMobile = useIsMobile\(\);/.test(periode),
  "point de rupture commun de l'application (useIsMobile)");
ok(/const page = \{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch"/.test(periode),
  "la page porte son propre défilement (minHeight 0, défilement au doigt)");
ok(/data-bilan-detail-onglet style=\{\{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 \}\}/.test(periode),
  "onglet « Détail des comptes rendus » : cadre flex qui laisse défiler la page");

const tel = periode.slice(periode.indexOf("const syntheseTelephone ="), periode.indexOf("// ── Blocs repliés par défaut ──"));
ok(tel.length > 0, "vue téléphone de la synthèse présente");
for (const libelle of ["Avancement", "Vendu HT", "Marge devis", "Marge probable", "Écart / devis", "Sur la période", "€ produits / h",
  "Production", "Marge période", "Marge à l'avancement", "Marge à terminaison"]) {
  ok(tel.includes(`valeurMobile("${libelle}"`), `carte chantier : « ${libelle} » (même information que l'ordinateur)`);
}
ok(/s\.raisonMargeDevis \? "—" : fmtEurSigne\(s\.margeDevis\)/.test(tel) && /s\.raisonMargeDevis \|\| \(s\.margeDevisSansMateriaux/.test(tel),
  "carte chantier : marge devis non calculable → « — » et sa raison, jamais un chiffre");
ok(/\{detailMarges && \(<>/.test(tel), "carte chantier : marges détaillées quand la case est cochée");
ok(tel.includes("relevé pas encore disponible"), "carte chantier : « relevé pas encore disponible » reste visible");
ok(/isMobile \? syntheseTelephone : syntheseOrdinateur/.test(periode), "téléphone : cartes ; ordinateur : tableau inchangé");
ok(/<label data-bilan-detail-marges/.test(periode) && !/\{!isMobile && \(\s*<label[^>]*>\s*<input type="checkbox" checked=\{detailMarges\}/.test(periode),
  "case « Détail des marges » accessible aussi sur téléphone");
ok(/data-bilan-tendances-cartes/.test(periode) && /calcul\.tendances\.lignes\.length === 0 \? <div style=\{vide\}>Pas assez de données\.<\/div> : isMobile \?/.test(periode),
  "tendances par lot : cartes sur téléphone, « Pas assez de données » conservé");
ok(/function PanneauCloture\(\{ chantierId, releveFin, T, isMobile = false \}\)/.test(periode) && /data-bilan-cloture-cartes/.test(periode)
  && /T=\{T\} isMobile=\{isMobile\}\/>/.test(periode), "bilan de clôture : cartes par lot sur téléphone");
ok(/minHeight: isMobile \? 40 : 34/.test(periode), "boutons en pastille : 40 px sur téléphone");
ok(/gap: 6, minHeight: isMobile \? 40 : 36/.test(periode) && /width: isMobile \? 44 : 36/.test(periode),
  "sélecteur de période : boutons et flèches ≥ 40 px sur téléphone");
ok(/const champDate = \{ height: isMobile \? 40 : 36/.test(periode), "dates libres : champs de 40 px");
ok(/fontSize: isMobile \? 12 : 10\.5/.test(periode) && /fontSize: isMobile \? 12 : 11, color: T\.textMuted, marginTop: 10/.test(periode),
  "textes ≥ 12 px sur téléphone (mentions, légende)");

console.log("Détail des comptes rendus (ancien Bilan semaine)");
ok(/className="page-padding bilan-page" style=\{\{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch"/.test(semaine),
  "la page porte son propre défilement");
const media = semaine.slice(semaine.indexOf("@media(max-width:767px){"), semaine.indexOf("`}</style>", semaine.indexOf("@media(max-width:767px){")));
ok(media.length > 0, "règles téléphone (même point de rupture 767 px que useIsMobile)");
ok(/\.bilan-tactile\{min-height:40px!important\}/.test(media), "cibles tactiles ≥ 40 px");
ok(/\.bilan-icone\{width:40px!important;height:40px!important\}/.test(media), "boutons corbeille 40 × 40");
ok(/\.bilan-nav-semaine\{width:40px!important;height:40px!important\}/.test(media), "flèches de semaine 40 × 40");
ok(/\.bilan-case\{width:22px!important;height:22px!important\}/.test(media), "cases à cocher agrandies");
ok(/\.bilan-modale\{max-height:calc\(100dvh - 24px\)!important;overflow-y:auto!important\}/.test(media), "fenêtres qui tiennent dans l'écran");
ok(/font-size: 11px"\]/.test(media) && /\{font-size:12px!important\}/.test(media), "textes ≥ 12 px sur téléphone");
ok((semaine.match(/className="bilan-modale"/g) || []).length === 2, "fenêtres « Mail » et « Word » concernées");
ok((semaine.match(/className="bilan-icone"/g) || []).length === 2, "deux boutons corbeille agrandis");
ok((semaine.match(/className="bilan-nav-semaine"/g) || []).length === 2, "deux flèches de semaine agrandies");
ok(/className="bilan-cadre-defilant" style=\{\{ overflowX:"auto"/.test(semaine), "tableau des lots : défile dans son propre cadre");
ok(/className="bilan-corps"/.test(semaine) && /className="bilan-fiche-corps"/.test(semaine), "marges réduites sur téléphone");

console.log("Journal des mises à jour");
const i = journal.indexOf('titre: "Bilan de semaine sur téléphone : tous les chiffres de chaque chantier en carte, boutons au doigt"');
ok(i >= 0, "entrée présente (cherchée par son titre)");
const entree = i >= 0 ? journal.slice(journal.lastIndexOf("{", i), journal.indexOf("\n  },", i)) : "";
ok(/type: "amelioration"/.test(entree) && /\{ id: "bilan-semaine", label: "Bilan de semaine" \}/.test(entree), "type et page concernée");

if (echecs.length) {
  console.error(`\n${echecs.length} échec(s) sur ${n} vérifications « Bilan de semaine sur téléphone ».`);
  process.exit(1);
}
console.log(`\n${n} vérifications « Bilan de semaine sur téléphone » réussies.`);
