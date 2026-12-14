// scripts/verif-urbanisme-schema.mjs — Schéma d'emplacement des menuiseries
// généré depuis le tableau du bloc 6 de la FDU (src/Invest/urbanismeSchema.mjs).
//
// Ce qui doit tenir :
//   • une menuiserie du tableau = une menuiserie dessinée, avec SON numéro de ligne ;
//   • niveaux empilés dans le bon ordre (sous-sol en bas, R+1 au-dessus du RDC) ;
//   • ordre gauche → droite selon « Position », sinon ordre du tableau ;
//   • cotes manquantes = cadre rouge « cotes manquantes », jamais une taille inventée ;
//   • ouverture plus grande sans comblement = alerte ; avec = libellé « comblé : … » ;
//   • textes saisis échappés (aucune balise injectée dans le SVG) ;
//   • tableau vide = message « schéma impossible », pas un dessin vide.
//
// Toutes les données sont fictives (exemple issu des tests).
// Usage : node scripts/verif-urbanisme-schema.mjs

import { schemaMenuiseriesSVG, organiserSchema, rangNiveau } from "../src/Invest/urbanismeSchema.mjs";

let passes = 0, echecs = 0;
function verifie(nom, ok, detail = "") {
  if (ok) { passes++; console.log(`  ✓ ${nom}`); }
  else { echecs++; console.log(`  ✗ ${nom}${detail ? `\n      ${detail}` : ""}`); }
}

const L = [
  { facade:"Principale", niveau:"RDC", piece:"Séjour", type_ouverture:"Porte",
    ouv_largeur:"100", ouv_hauteur:"215", largeur:"90", hauteur:"215", comblement:"Enduit (teinte façade)" },
  { facade:"Principale", niveau:"R+1", piece:"Chambre", largeur:"100", hauteur:"120", ouv_largeur:"100", ouv_hauteur:"120", position:"2" },
  { facade:"Principale", niveau:"R+1", piece:"Bureau", largeur:"", hauteur:"", position:"1" },
  {},                                              // ligne vide : ignorée, mais compte dans la numérotation
  { facade:"Arrière", niveau:"Sous-sol", largeur:"60", hauteur:"40" },
  { facade:"arrière", niveau:"RDC", largeur:"240", hauteur:"215", ouv_largeur:"260", ouv_hauteur:"215" },
  { facade:"Pignon <b>", niveau:"R+1", piece:"<script>x</script>", largeur:"80", hauteur:"100" },
];

const r = schemaMenuiseriesSVG(L, { titre:"Test" });
verifie("6 menuiseries dessinées (la ligne vide est ignorée)", r.nbMenuiseries === 6, String(r.nbMenuiseries));
for (const n of [1, 2, 3, 5, 6, 7]) {
  verifie(`la pastille n°${n} est présente (numéro de ligne du tableau)`, r.svg.includes(`>${n}</text>`));
}
verifie("pas de pastille n°4 (ligne vide)", !r.svg.includes(">4</text>"));

const f = organiserSchema(L);
verifie("façades regroupées sans tenir compte des majuscules (Arrière / arrière)", f.length === 3 && f[1].niveaux.length === 2);
verifie("Arrière : RDC dessiné au-dessus du sous-sol", f[1].niveaux[0].nom === "RDC" && f[1].niveaux[1].nom === "Sous-sol");
verifie("Principale : R+1 au-dessus du RDC", f[0].niveaux[0].nom === "R+1");
verifie("R+1 : la position 1 (Bureau) passe avant la position 2 (Chambre)",
  f[0].niveaux[0].menuiseries.map(m => m.piece).join(",") === "Bureau,Chambre");
verifie("rangs de niveau", rangNiveau("SS") === -1 && rangNiveau("rdc") === 0 && rangNiveau("R+2") === 2
  && rangNiveau("Combles") === 50 && rangNiveau("mezzanine") === null);

verifie("cotes manquantes : cadre « cotes manquantes » + alerte n°3",
  r.svg.includes("manquantes") && r.alertes.some(a => a.includes("n°3") && a.includes("cotes")));
verifie("ouverture plus grande avec comblement : libellé « comblé : Enduit »", r.svg.includes("comblé : Enduit (teinte façade)"));
verifie("ouverture plus grande sans comblement : alerte n°6",
  r.alertes.some(a => a.includes("n°6") && a.includes("comblement")));
verifie("ouverture existante dessinée en pointillés hachurés", r.svg.includes('fill="url(#hachure)"'));
verifie("aucune balise saisie n'est injectée",
  !r.svg.includes("<script>") && !r.svg.includes("<b>") && r.svg.includes("&lt;b&gt;"));
verifie("SVG bien formé (une seule racine, fermé)", r.svg.startsWith("<svg ") && r.svg.endsWith("</svg>"));

// ── Placement réel (allège, distance à l'angle) et mesures de façade ──────
{
  const P = [
    { facade:"Façade principale", niveau:"RDC", largeur:"100", hauteur:"100", allege:"100", distance_angle:"400" },
    { facade:"Façade principale", niveau:"RDC", largeur:"100", hauteur:"100", allege:"0", distance_angle:"50" },
  ];
  const o = organiserSchema(P);
  verifie("placement : tri par distance à l'angle (50 cm avant 400 cm)",
    o[0].niveaux[0].menuiseries.map(m => m.numero).join(",") === "2,1");
  verifie("allège à 0 conservée (porte), pas confondue avec « non relevée »",
    o[0].niveaux[0].menuiseries[0].allege === 0);
  const s = schemaMenuiseriesSVG(P, { vues:{ "façade principale":{ largeur:"9,5", hauteur_egout:"6,2", hauteur_faitage:"9,1" } } }).svg;
  const ys = [...s.matchAll(/<rect x="[\d.]+" y="([\d.]+)" width="55" height="55" fill="#e8f1fb"/g)].map(m => Number(m[1]));
  verifie("allège 100 cm : la menuiserie n°1 est dessinée plus haut que la n°2 (allège 0)",
    ys.length === 2 && ys[1] < ys[0], JSON.stringify(ys));
  const xs = [...s.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="55" height="55" fill="#e8f1fb"/g)].map(m => Number(m[1]));
  verifie("distance 400 cm : la menuiserie n°1 est nettement à droite de la n°2",
    xs.length === 2 && xs[1] - xs[0] > 150, JSON.stringify(xs));
  verifie("en-tête de façade : mesures relevées (largeur, égout, faîtage en m)",
    s.includes("largeur 9,5 m") && s.includes("égout 6,2 m") && s.includes("faîtage 9,1 m"));
  const s2 = schemaMenuiseriesSVG(P, { vues:{ "façade principale":{} } }).svg;
  verifie("mesures absentes : « mesures de façade non relevées », jamais une valeur supposée",
    s2.includes("mesures de façade non relevées"));
}

const vide = schemaMenuiseriesSVG([{}], {});
verifie("tableau vide : message « schéma impossible », aucune menuiserie",
  vide.nbMenuiseries === 0 && vide.svg.includes("schéma impossible"));

console.log(`\n${passes} vérification(s) réussie(s), ${echecs} échec(s).`);
process.exit(echecs ? 1 : 0);
