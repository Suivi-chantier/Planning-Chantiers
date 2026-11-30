// src/Invest/opportunites/supports/imageDiffusion.mjs — image de diffusion
// 1080 × 1350 px, variante A « Prestige » (tâche 10 : rendu HTML ; tâche 12 :
// filigrane « BROUILLON » si non diffusable ; la conversion en PNG est dans
// `imagePng.js`, côté navigateur).
//
// Module PUR. Reçoit l'objet de `construireDonneesPubliques` et renvoie du
// HTML. Photo principale plein cadre fondue dans le bleu nuit, titre, ville,
// 4 à 6 indicateurs en cartes or sur bleu nuit, mention prévisionnelle
// obligatoire (toujours présente), coordonnées commerciales.

import {
  CHARTE_FICHE as C, LOGO_FICHE_DEFAUT, esc, urlSure, documentHtml, IMAGE_LARGEUR, IMAGE_HAUTEUR, texteValidite, htmlCoordonnees, htmlFiligrane, cssFiligrane,
} from "./commun.mjs";

const R = ".pf-image";

export const cssImage = () => `
${R}{position:relative;width:${IMAGE_LARGEUR}px;height:${IMAGE_HAUTEUR}px;background:${C.marine900};color:#fff;font:400 22px/1.35 Inter,Arial,sans-serif;overflow:hidden}
${R} *{box-sizing:border-box;min-width:0}
${R} .fond{position:absolute;left:0;top:0;width:100%;height:820px;object-fit:cover}
${R} .voile{position:absolute;inset:0;background:linear-gradient(180deg,rgba(7,20,38,.35) 0%,rgba(7,20,38,.15) 20%,rgba(7,20,38,.82) 52%,${C.marine900} 66%)}
${R} .haut{position:absolute;left:56px;right:56px;top:48px;display:flex;justify-content:space-between;align-items:flex-start}
${R} .logo{background:#fff;border-radius:14px;padding:12px 22px}
${R} .logo img{height:54px;width:auto;display:block}
${R} .ville{font:600 22px Inter,Arial,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:${C.or500};background:rgba(7,20,38,.78);border:2px solid rgba(214,168,76,.6);border-radius:99px;padding:12px 28px}
${R} .titre{position:absolute;left:56px;right:56px;top:500px}
${R} .kick{font:600 22px Inter,Arial,sans-serif;color:${C.or500};letter-spacing:.14em;text-transform:uppercase}
${R} h1{margin:12px 0 14px;font:700 92px/0.98 "Barlow Condensed",Arial,sans-serif;color:#fff}
${R} .acc{font-size:28px;color:#e5eaf3;max-width:900px}
${R} .or{width:150px;height:5px;background:${C.or500};margin:22px 0 0}
${R} .cartes{position:absolute;left:56px;right:56px;top:830px;display:grid;grid-template-columns:repeat(var(--cols,3),1fr);gap:18px}
${R} .k{border:2px solid rgba(214,168,76,.4);background:rgba(19,52,119,.28);border-radius:16px;padding:16px 22px 14px}
${R} .k b{display:block;font:700 54px/1 "Barlow Condensed",Arial,sans-serif;color:${C.or500};white-space:nowrap}
${R} .k i{display:block;font-style:normal;font-size:20px;color:#d3dbe9;margin-top:8px;line-height:1.25}
${R} .k small{display:block;font-size:15px;color:#8e9bb3;margin-top:3px}
${R} .bas{position:absolute;left:56px;right:56px;bottom:34px}
${R} .mo{margin:0 0 6px;font-size:15.5px;line-height:1.3;color:#c9d2e2}
${R} .mc{margin:0 0 4px;font-size:14.5px;line-height:1.3;color:#9aa6bd}
${R} .pied{display:flex;justify-content:space-between;gap:20px;border-top:2px solid ${C.or500};margin-top:10px;padding-top:12px;font-size:19px;color:#e5eaf3}
${R} .pied b{color:#fff}
${cssFiligrane(R)}${R} .fil span{font-size:72px;border-width:6px;padding:10px 34px;border-radius:16px;color:rgba(230,60,60,.42);border-color:rgba(230,60,60,.42)}
`;

/** Corps et feuille de style (portée `.pf-image`). Option `filigrane` : texte posé sur toute l'image. */
export function construireImage(pub, { logoUrl = LOGO_FICHE_DEFAUT, filigrane = null } = {}) {
  const logo = urlSure(logoUrl) || LOGO_FICHE_DEFAUT;
  const photo = urlSure(pub.photos[0]?.url);
  const lieu = pub.localisation?.ville || pub.ville || pub.secteur;
  const cartes = pub.indicateurs.map((i) => `<div class="k"><b>${esc(i.texte)}</b><i>${esc(i.libelle)}</i>${i.nature ? `<small>${esc(i.nature)}</small>` : ""}</div>`).join("");
  const mentions = pub.mentions.map((m, i) => `<p class="${i === 0 ? "mo" : "mc"}">${esc(m)}</p>`).join("");
  const corps = `<div class="pf-image" style="width:${IMAGE_LARGEUR}px;height:${IMAGE_HAUTEUR}px">
 ${photo ? `<img class="fond" src="${esc(photo)}" alt="">` : ""}<div class="voile"></div>
 <div class="haut"><div class="logo"><img src="${esc(logo)}" alt="Profero Invest"></div>${lieu ? `<div class="ville">${esc(lieu)}</div>` : ""}</div>
 <div class="titre"><div class="kick">${esc(pub.strategie)} · Opportunité investisseur</div><h1>${esc(pub.titre || "Opportunité d'investissement")}</h1>${pub.accroche ? `<div class="acc">${esc(pub.accroche)}</div>` : ""}<div class="or"></div></div>
 <div class="cartes" style="--cols:${pub.indicateurs.length === 4 ? 2 : 3}">${cartes}</div>
 <div class="bas">${mentions}<div class="pied"><span>${htmlCoordonnees(pub) || "<b>Profero Invest</b>"}</span><span>${esc(texteValidite(pub.validite))}</span></div></div>
 ${htmlFiligrane(filigrane)}</div>`;
  return { css: cssImage(), corps, classe: "pf-image", largeur: IMAGE_LARGEUR, hauteur: IMAGE_HAUTEUR };
}

/** Document HTML complet de l'image (1080 × 1350). */
export function construireHtmlImageDiffusion(pub, opts = {}) {
  const { css, corps } = construireImage(pub, opts);
  return documentHtml({ titre: `Image — ${pub?.titre || "Opportunité"}`, css: `${css}body{background:#0a0f1a}`, corps });
}
