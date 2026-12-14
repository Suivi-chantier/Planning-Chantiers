// src/Invest/urbanismeDossierIAPdf.mjs — Mise en page PDF du « Dossier pour l'IA ».
//
// Pourquoi jsPDF en écriture directe, et pas html2pdf comme les autres PDF de
// l'application : html2pdf photographie la page. Le texte devient une image,
// qu'une IA lit par reconnaissance de caractères — c'est là qu'un « 215 »
// devient « 2,15 ». Ici chaque mot est du vrai texte, que Claude ou ChatGPT
// lisent tel quel ; seules les photos et plans sont des images.
//
// Pas d'accès réseau ni d'horloge : la classe jsPDF et les images déjà
// chargées arrivent en paramètre. C'est ce qui permet de vérifier le PDF hors
// navigateur (scripts/verif-urbanisme-dossier-ia.mjs).

import { texteWinAnsi } from "./urbanismeDossierIA.mjs";

const A4 = { l:210, h:297 };
const MARGE = 15;
const LARGEUR = A4.l - 2 * MARGE;
const INTERLIGNE = 4.6;   // mm, corps 10

// images : Map(clé → [{ dataUrl, largeur, hauteur, format }]). Clé "schema"
// pour le schéma, sinon le chemin du fichier. Une image absente est signalée
// en toutes lettres dans le PDF, jamais passée sous silence.
export function rendreDossierIAPdf(JsPDF, blocs, images = new Map()) {
  const doc = new JsPDF({ unit:"mm", format:"a4", orientation:"portrait", compress:true });
  let y = MARGE;
  const T = (s) => texteWinAnsi(s);

  const place = (h) => {
    if (y + h > A4.h - MARGE) { doc.addPage(); y = MARGE; }
  };
  const ecrire = (s, { taille = 10, gras = false, couleur = [31, 41, 55], x = MARGE, largeur = LARGEUR } = {}) => {
    doc.setFont("helvetica", gras ? "bold" : "normal");
    doc.setFontSize(taille);
    doc.setTextColor(...couleur);
    const lignes = doc.splitTextToSize(T(s), largeur);
    const h = taille * 0.46;
    for (const l of lignes) { place(h); doc.text(l, x, y + h * 0.8); y += h; }
  };

  const tableau = (entetes, rangs, proportions) => {
    const n = entetes.length;
    const p = proportions || entetes.map(() => 1);
    const total = p.reduce((a, b) => a + b, 0);
    const larg = p.map(v => (v / total) * LARGEUR);
    const ligne = (cells, gras) => {
      doc.setFont("helvetica", gras ? "bold" : "normal");
      doc.setFontSize(8.5);
      const decoupes = cells.map((c, i) => doc.splitTextToSize(T(c), larg[i] - 2));
      const h = Math.max(...decoupes.map(d => d.length)) * 3.9 + 2;
      place(h);
      if (gras) { doc.setFillColor(243, 244, 246); doc.rect(MARGE, y, LARGEUR, h, "F"); }
      let x = MARGE;
      decoupes.forEach((d, i) => {
        doc.setTextColor(...(String(cells[i]).includes("NON RELEV") || String(cells[i]).includes("NON FOURNI") ? [192, 57, 43] : [31, 41, 55]));
        d.forEach((l, k) => doc.text(l, x + 1, y + 3.6 + k * 3.9));
        x += larg[i];
      });
      doc.setDrawColor(229, 231, 235);
      doc.line(MARGE, y + h, MARGE + LARGEUR, y + h);
      y += h;
    };
    ligne(entetes, true);
    for (const r of rangs) ligne(Array.from({ length:n }, (_, i) => r[i] ?? ""), false);
    y += 3;
  };

  for (const b of blocs) {
    if (b.t === "h1") { ecrire(b.s, { taille:16, gras:true }); y += 2; }
    else if (b.t === "h2") { y += 4; place(12); ecrire(b.s, { taille:12.5, gras:true, couleur:[17, 24, 39] }); y += 1.5; }
    else if (b.t === "p") { ecrire(b.s); y += 1.2; }
    else if (b.t === "ul") { for (const i of b.items) { ecrire("- " + i, { x:MARGE + 2, largeur:LARGEUR - 2 }); } y += 1.5; }
    else if (b.t === "kv") {
      if (b.titre) { y += 1.5; ecrire(b.titre, { taille:10.5, gras:true }); }
      tableau(["Information", "Valeur"], b.rows, [1, 2]);
    }
    else if (b.t === "table") { tableau(b.head, b.rows, b.head.length === 3 ? [1.2, 1, 2.6] : null); }
    else if (b.t === "saut") { doc.addPage(); y = MARGE; }
    else if (b.t === "image") {
      const cle = b.ref?.type === "schema" ? "schema" : b.ref?.path;
      const liste = images.get(cle) || [];
      if (!liste.length) {
        ecrire(`[Image non incluse : ${b.legende} — ${b.ref?.nom || "fichier"} illisible ou introuvable]`, { couleur:[192, 57, 43] });
        y += 2;
        continue;
      }
      liste.forEach((img, k) => {
        // Une image par page : un plan coupé en deux ne sert à rien.
        doc.addPage(); y = MARGE;
        ecrire(b.legende + (liste.length > 1 ? ` (page ${k + 1}/${liste.length})` : ""), { gras:true });
        if (b.ref?.nom) ecrire("Fichier : " + b.ref.nom, { taille:8.5, couleur:[107, 114, 128] });
        y += 2;
        const maxL = LARGEUR, maxH = A4.h - MARGE - y;
        const r = Math.min(maxL / (img.largeur || 1), maxH / (img.hauteur || 1));
        const w = (img.largeur || 1) * r, h = (img.hauteur || 1) * r;
        doc.addImage(img.dataUrl, img.format || "JPEG", MARGE + (maxL - w) / 2, y, w, h, undefined, "FAST");
        y += h + 4;
      });
    }
  }

  // Pied de page : numéro, pour que l'IA puisse citer « page 3 ».
  const nb = doc.getNumberOfPages();
  for (let i = 1; i <= nb; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(156, 163, 175);
    doc.text(T(`Dossier pour l'IA — Profero — page ${i}/${nb}`), A4.l / 2, A4.h - 7, { align:"center" });
  }
  return doc;
}
