// src/Invest/opportunites/supports/impression.mjs — impression d'un support en
// PDF (tâche 11). Module PUR : transforme un document HTML complet en document
// imprimable (barre d'actions + lancement de l'impression).
//
// Même méthode que la fiche client (tâche 4c) : le HTML est écrit dans une
// fenêtre (`window.open`), l'impression se lance quand les polices et les
// images sont chargées (`document.fonts.ready`, puis `window.print`). La barre
// (Télécharger en PDF / Fermer) n'apparaît ni à l'impression ni dans le PDF.
// Façade front : `impression.js`.

const BARRE_CSS = `.barre-impression{position:fixed;right:14px;top:14px;display:flex;gap:8px;z-index:100}.barre-impression button{border:0;border-radius:6px;background:#133477;color:#fff;padding:9px 16px;font:600 13px Inter,Arial,sans-serif;cursor:pointer}.barre-impression button.sec{background:#fff;color:#133477;border:1px solid #c9d2e2}.barre-impression button:disabled{opacity:.6;cursor:wait}@media print{.barre-impression{display:none!important}}`;

const SCRIPT = `(function(){var b=document.getElementById("btn-pdf"),lance=false;
function pret(){b.disabled=false;b.textContent="Télécharger en PDF";}
function imprimer(){if(lance)return;lance=true;pret();try{window.focus();window.print();}catch(e){}}
function apres(){var f=document.fonts&&document.fonts.ready?document.fonts.ready:Promise.resolve();f.then(imprimer,imprimer);}
b.addEventListener("click",function(){window.print();});
setTimeout(imprimer,6000);
if(document.readyState==="complete"){apres();}else{window.addEventListener("load",apres);}
})();`;

/** Document complet → même document avec la barre d'impression et le lancement automatique. */
export function rendreImprimable(html) {
  const barre = `<div class="barre-impression"><button type="button" class="sec" onclick="window.close()">Fermer</button><button type="button" id="btn-pdf" disabled>Préparation…</button></div><script>${SCRIPT}</script>`;
  return String(html).replace("</style>", `${BARRE_CSS}</style>`).replace("</body>", `${barre}</body>`);
}

/** Nom de fichier conseillé (titre de la fenêtre = nom du PDF proposé par le navigateur). */
export const titreImpression = (type, reference) => `${type}${reference ? ` ${reference}` : ""}`.replace(/[^\p{L}\p{N} ._-]/gu, "").trim();
