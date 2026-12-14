// src/Invest/urbanismeSchema.mjs — Schéma d'emplacement des menuiseries,
// dessiné à partir du tableau du bloc 6 de la FDU.
//
// Pourquoi : un schéma fait à la main (ou par une IA à part) peut contredire
// le tableau — une fenêtre oubliée, un numéro inversé, une cote recopiée de
// travers. Généré depuis le tableau, il ne peut pas le contredire : même
// numéro, même façade, même niveau, mêmes cotes. Camille le joint au dépôt.
//
// Module de calcul PUR : aucune base, aucune horloge, aucun effet de bord. Il
// reçoit les lignes du bloc 6 et renvoie une chaîne SVG.
//
// Lecture du dessin :
//   • une vue par façade, les niveaux empilés (sous-sol en bas, toiture en haut) ;
//   • trait plein   = menuiserie neuve, à l'échelle de ses cotes ;
//   • pointillés    = ouverture existante, quand elle est plus grande ;
//   • hachures      = ce qui comble la différence (libellé sous la menuiserie) ;
//   • placement réel quand il est relevé : bas de l'ouverture à la hauteur
//     d'allège au-dessus du plancher, bord gauche à la distance mesurée depuis
//     l'angle gauche de la façade ; sinon de gauche à droite selon « Position »
//     (1 = la plus à gauche), puis dans l'ordre du tableau ;
//   • en-tête de chaque façade : ses mesures relevées (largeur, égout,
//     faîtage), ou « mesures non relevées » — jamais une valeur supposée ;
//   • une menuiserie sans cotes est dessinée en rouge « cotes manquantes » :
//     une impossibilité reste visible, on n'invente pas une taille.

const txt = (v) => String(v ?? "").trim();
const num = (v) => {
  const n = parseFloat(String(v ?? "").replace(",", ".").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) && n > 0 ? n : null;
};
// Comme `num`, mais 0 est une valeur valable (une fenêtre à l'angle, une
// porte sans allège).
const num0 = (v) => {
  if (String(v ?? "").trim() === "") return null;
  const n = parseFloat(String(v).replace(",", ".").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) && n >= 0 ? n : null;
};
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c =>
  ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));

// Rang vertical d'un niveau : plus il est grand, plus le niveau est haut.
// Un libellé inconnu garde son ordre d'apparition, au-dessus du RDC.
export function rangNiveau(niveau) {
  const n = txt(niveau).toLowerCase().replace(/\s+/g, "");
  if (!n) return null;
  if (/^(ss|sous-?sol|cave|r-1)/.test(n)) return -1;
  if (/^(rdc|rdj|rez|r\+?0$)/.test(n)) return 0;
  const m = n.match(/^r\+?(\d+)/);
  if (m) return Number(m[1]);
  if (/^(combles?|toit|toiture|grenier)/.test(n)) return 50;
  return null;
}

const ECHELLE = 0.55;        // px par cm : une fenêtre de 120 cm fait 66 px
const ECART = 34;            // espace entre deux menuiseries
const MARGE = 24;
const H_TITRE = 34;
const H_LEGENDE_BAS = 42;    // numéro + cotes + comblement sous chaque menuiserie
const H_ETIQUETTE_NIVEAU = 70;
const L_DEFAUT = 90, H_DEFAUT = 110;   // taille d'un cadre « cotes manquantes »
const ROUGE = "#c0392b", NOIR = "#1f2937", GRIS = "#6b7280";

// Regroupe les lignes : façade → niveau → menuiseries. Le numéro est celui de
// la ligne dans le tableau saisi (lignes vides comprises), comme à l'impression.
export function organiserSchema(lignesTableau = []) {
  const facades = [];
  const parNom = new Map();
  lignesTableau.forEach((l, i) => {
    const rempli = txt(l?.facade) || txt(l?.niveau) || txt(l?.largeur) || txt(l?.hauteur)
      || txt(l?.ouv_largeur) || txt(l?.ouv_hauteur) || txt(l?.projete);
    if (!rempli) return;
    const nomFacade = txt(l.facade) || "Façade non renseignée";
    const cle = nomFacade.toLowerCase();
    if (!parNom.has(cle)) {
      const f = { nom:nomFacade, manquante:!txt(l.facade), niveaux:[], _parNiveau:new Map() };
      parNom.set(cle, f); facades.push(f);
    }
    const f = parNom.get(cle);
    const nomNiveau = txt(l.niveau) || "Niveau non renseigné";
    const cleN = nomNiveau.toLowerCase();
    if (!f._parNiveau.has(cleN)) {
      const n = { nom:nomNiveau, manquant:!txt(l.niveau), rang:rangNiveau(l.niveau), ordre:f.niveaux.length, menuiseries:[] };
      f._parNiveau.set(cleN, n); f.niveaux.push(n);
    }
    const L = num(l.largeur), H = num(l.hauteur);
    const oL = num(l.ouv_largeur), oH = num(l.ouv_hauteur);
    f._parNiveau.get(cleN).menuiseries.push({
      numero:i + 1, piece:txt(l.piece), type:txt(l.type_ouverture), modele:txt(l.modele),
      largeur:L, hauteur:H, ouvLargeur:oL, ouvHauteur:oH,
      cotesManquantes:!(L && H),
      plusGrande:Boolean(L && H && oL && oH && (oL > L || oH > H)),
      comblement:txt(l.comblement),
      position:num(l.position),
      allege:num0(l.allege),
      distance:num0(l.distance_angle),
      ordre:i,
    });
  });
  for (const f of facades) {
    delete f._parNiveau;
    for (const n of f.niveaux) {
      n.menuiseries.sort((a, b) =>
        (a.distance ?? Infinity) - (b.distance ?? Infinity)
        || (a.position ?? Infinity) - (b.position ?? Infinity) || a.ordre - b.ordre);
    }
    // Du plus haut au plus bas : c'est l'ordre de dessin, de haut en bas.
    // Niveau non reconnu : au-dessus du RDC, dans l'ordre d'apparition.
    f.niveaux.sort((a, b) => {
      const ra = a.rang ?? 10 + a.ordre / 100, rb = b.rang ?? 10 + b.ordre / 100;
      return rb - ra;
    });
  }
  return facades;
}

const dims = (m) => {
  const L = Math.max(m.largeur ?? L_DEFAUT / ECHELLE, m.ouvLargeur ?? 0);
  const H = Math.max(m.hauteur ?? H_DEFAUT / ECHELLE, m.ouvHauteur ?? 0);
  return { w:Math.max(28, L * ECHELLE), h:Math.max(28, H * ECHELLE) };
};

// Dessin d'une menuiserie dont le cadre englobant commence en (x, yBas - h).
function dessinerMenuiserie(m, x, yBas, idHachure) {
  const out = [];
  const cadre = dims(m);
  const cx = x + cadre.w / 2;
  if (m.cotesManquantes) {
    const w = cadre.w, h = cadre.h;
    out.push(`<rect x="${x}" y="${yBas - h}" width="${w}" height="${h}" fill="#fdecea" stroke="${ROUGE}" stroke-width="1.5" stroke-dasharray="4 3"/>`);
    out.push(`<text x="${cx}" y="${yBas - h / 2 - 4}" text-anchor="middle" font-size="10" fill="${ROUGE}" font-weight="700">cotes</text>`);
    out.push(`<text x="${cx}" y="${yBas - h / 2 + 9}" text-anchor="middle" font-size="10" fill="${ROUGE}" font-weight="700">manquantes</text>`);
  } else {
    const w = m.largeur * ECHELLE, h = m.hauteur * ECHELLE;
    // Ouverture existante plus grande : pointillés autour, hachures entre les deux.
    if (m.plusGrande) {
      const ow = Math.max(w, m.ouvLargeur * ECHELLE), oh = Math.max(h, m.ouvHauteur * ECHELLE);
      const ox = cx - ow / 2;
      out.push(`<rect x="${ox}" y="${yBas - oh}" width="${ow}" height="${oh}" fill="url(#${idHachure})" stroke="${GRIS}" stroke-width="1.2" stroke-dasharray="5 3"/>`);
    }
    const mx = cx - w / 2;
    out.push(`<rect x="${mx}" y="${yBas - h}" width="${w}" height="${h}" fill="#e8f1fb" stroke="${NOIR}" stroke-width="1.8"/>`);
    // Le type n'est écrit que s'il tient dans le cadre : sinon il déborderait
    // sur la menuiserie voisine. Il reste dans le tableau.
    if (m.type && m.type.length * 5.3 + 6 <= w) {
      out.push(`<text x="${cx}" y="${yBas - h / 2 + 4}" text-anchor="middle" font-size="9.5" fill="${NOIR}">${esc(m.type)}</text>`);
    }
  }
  // Pastille du numéro, au-dessus du cadre.
  const yPast = yBas - cadre.h - 13;
  out.push(`<circle cx="${cx}" cy="${yPast}" r="10" fill="${NOIR}"/>`);
  out.push(`<text x="${cx}" y="${yPast + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">${m.numero}</text>`);
  // Sous le cadre : cotes neuve (et existante), puis pièce / comblement.
  const cotes = m.cotesManquantes ? "L × H ?" : `${m.largeur} × ${m.hauteur}`
    + (m.plusGrande ? ` (ouv. ${m.ouvLargeur} × ${m.ouvHauteur})` : "");
  out.push(`<text x="${cx}" y="${yBas + 14}" text-anchor="middle" font-size="10" font-weight="700" fill="${m.cotesManquantes ? ROUGE : NOIR}">${esc(cotes)}</text>`);
  const sous = m.plusGrande
    ? (m.comblement ? "comblé : " + m.comblement : "comblement à préciser")
    : m.piece;
  if (sous) {
    out.push(`<text x="${cx}" y="${yBas + 27}" text-anchor="middle" font-size="9" fill="${m.plusGrande && !m.comblement ? ROUGE : GRIS}">${esc(sous.length > 34 ? sous.slice(0, 33) + "…" : sous)}</text>`);
  }
  return out.join("");
}

// Largeur occupée par une menuiserie, libellés compris (le texte sous le cadre
// est souvent plus large que la fenêtre elle-même).
const largeurPlace = (m) => {
  const cotes = m.cotesManquantes ? 8 : (`${m.largeur} × ${m.hauteur}` + (m.plusGrande ? ` (ouv. ${m.ouvLargeur} × ${m.ouvHauteur})` : "")).length;
  return Math.max(dims(m).w, cotes * 5.6, 40);
};

// Renvoie { svg, largeur, hauteur, nbMenuiseries, alertes }.
// `titre` : en-tête facultatif (adresse du bien).
// Mesures d'une façade, à partir de son nom dans le tableau (« Façade
// principale », « Pignon 1 »…). Façade en mètres.
const fmtM = (v) => String(v ?? "").trim().replace(".", ",");
function enteteMesures(nomFacade, vues) {
  const v = vues?.[String(nomFacade || "").trim().toLowerCase()];
  if (!v) return { texte:"", manquant:false };
  if (v.sans_objet) return { texte:"sans objet" + (String(v.motif || "").trim() ? " — " + v.motif : ""), manquant:false };
  const parts = [];
  if (String(v.largeur ?? "").trim()) parts.push(`largeur ${fmtM(v.largeur)} m`);
  if (String(v.hauteur_egout ?? "").trim()) parts.push(`égout ${fmtM(v.hauteur_egout)} m`);
  if (String(v.hauteur_faitage ?? "").trim()) parts.push(`faîtage ${fmtM(v.hauteur_faitage)} m`);
  return parts.length ? { texte:parts.join(" · "), manquant:false } : { texte:"mesures de façade non relevées", manquant:true };
}

// `vues` : { "<nom de façade en minuscules>": { largeur, hauteur_egout, … } }.
export function schemaMenuiseriesSVG(lignesTableau = [], { titre = "", vues = null } = {}) {
  const facades = organiserSchema(lignesTableau);
  const alertes = [];
  let nb = 0;
  const blocs = [];
  let y = MARGE + (titre ? 22 : 0);
  let largeurMax = 520;

  facades.forEach((f, iF) => {
    if (f.manquante) alertes.push("Une ou plusieurs menuiseries n'ont pas de façade renseignée.");
    const yDebut = y;
    const parts = [];
    let yCourant = y + H_TITRE;
    let largeurFacade = 0;
    for (const n of f.niveaux) {
      // Hauteur de la bande : menuiserie la plus haute, allège comprise.
      const hMax = Math.max(...n.menuiseries.map(m => dims(m).h + (m.allege ?? 0) * ECHELLE));
      const hBande = hMax + 30 + H_LEGENDE_BAS;
      const yBas = yCourant + 30 + hMax;
      const x0 = MARGE + H_ETIQUETTE_NIVEAU;
      let x = x0;
      const dessins = [];
      for (const m of n.menuiseries) {
        nb++;
        if (m.cotesManquantes) alertes.push(`Menuiserie n°${m.numero} : cotes de la menuiserie neuve manquantes.`);
        if (m.plusGrande && !m.comblement) alertes.push(`Menuiserie n°${m.numero} : ouverture plus grande, comblement à préciser.`);
        const place = largeurPlace(m);
        // Distance à l'angle relevée : la menuiserie est posée à sa place
        // réelle (sans jamais chevaucher la précédente, si les relevés se
        // contredisent). Sinon, à la suite.
        const xCadre = m.distance != null ? Math.max(x0 + m.distance * ECHELLE, x + (place - dims(m).w) / 2) : x + (place - dims(m).w) / 2;
        const yMenuiserie = yBas - (m.allege ?? 0) * ECHELLE;
        dessins.push(dessinerMenuiserie(m, xCadre, yMenuiserie, "hachure"));
        x = Math.max(x + place, xCadre + dims(m).w + (place - dims(m).w) / 2) + ECART;
      }
      largeurFacade = Math.max(largeurFacade, x - ECART + MARGE);
      parts.push(`<line x1="${MARGE}" y1="${yBas}" x2="__LARGEUR__" y2="${yBas}" stroke="#cbd5e1" stroke-width="1"/>`);
      parts.push(`<text x="${MARGE}" y="${yBas - 6}" font-size="11" font-weight="700" fill="${n.manquant ? ROUGE : GRIS}">${esc(n.nom)}</text>`);
      parts.push(...dessins);
      yCourant += hBande;
    }
    largeurMax = Math.max(largeurMax, largeurFacade);
    const ent = enteteMesures(f.nom, vues);
    blocs.push({
      yDebut, hauteur:yCourant - yDebut,
      corps:`<text x="${MARGE}" y="${yDebut + 20}" font-size="14" font-weight="800" fill="${f.manquante ? ROUGE : NOIR}">${esc((iF + 1) + ". " + f.nom)}`
        + (ent.texte ? `<tspan font-size="11" font-weight="600" fill="${ent.manquant ? ROUGE : GRIS}">  —  ${esc(ent.texte)}</tspan>` : "")
        + `</text>` + parts.join(""),
    });
    y = yCourant + 16;
  });

  const legendeY = y + 6;
  const hauteur = facades.length ? legendeY + 30 : 120;
  const largeur = Math.ceil(largeurMax);
  const corps = blocs.map(b =>
    `<rect x="${MARGE / 2}" y="${b.yDebut}" width="${largeur - MARGE}" height="${b.hauteur}" fill="none" stroke="#e5e7eb" rx="6"/>`
    + b.corps.replaceAll("__LARGEUR__", String(largeur - MARGE))).join("");

  const legende = facades.length ? (
    `<g font-size="10" fill="${GRIS}">`
    + `<rect x="${MARGE}" y="${legendeY}" width="16" height="11" fill="#e8f1fb" stroke="${NOIR}" stroke-width="1.5"/>`
    + `<text x="${MARGE + 22}" y="${legendeY + 9}">menuiserie neuve (cotes en cm, L × H)</text>`
    + `<rect x="${MARGE + 230}" y="${legendeY}" width="16" height="11" fill="url(#hachure)" stroke="${GRIS}" stroke-dasharray="4 2"/>`
    + `<text x="${MARGE + 252}" y="${legendeY + 9}">ouverture existante plus grande + comblement</text>`
    + `</g>`
  ) : `<text x="${MARGE}" y="60" font-size="12" fill="${ROUGE}" font-weight="700">Aucune menuiserie dans le tableau du bloc 6 : schéma impossible à générer.</text>`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${largeur}" height="${hauteur}" viewBox="0 0 ${largeur} ${hauteur}" font-family="Arial, Helvetica, sans-serif">`
    + `<defs><pattern id="hachure" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#f3f4f6"/><line x1="0" y1="0" x2="0" y2="6" stroke="#9ca3af" stroke-width="1.5"/></pattern></defs>`
    + `<rect width="100%" height="100%" fill="#fff"/>`
    + (titre ? `<text x="${MARGE}" y="${MARGE + 8}" font-size="15" font-weight="800" fill="${NOIR}">${esc(titre)}</text>` : "")
    + corps + legende + `</svg>`;

  // Coordonnées arrondies au dixième : 100 × 0,55 donne 55.00000000000001,
  // ce qui alourdit le fichier sans rien apporter au dessin. On ne touche
  // qu'aux attributs numériques, jamais aux textes saisis.
  const propre = svg.replace(/="(-?\d+\.\d{2,})"/g, (_, n) => `="${Math.round(Number(n) * 10) / 10}"`);
  return { svg:propre, largeur, hauteur, nbMenuiseries:nb, alertes:[...new Set(alertes)] };
}
