// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — lecture des métrés de référence (navigateur) : PDF iMapper
// « pour les devis » (texte des pages par pdf.js, chargé à la demande) ou
// fichier JSON de référence de Profero Plan. Rien n'est envoyé ni enregistré :
// la comparaison est affichée seulement. Calcul : ecranReleve.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { lecturesDepuisJson, lecturesDepuisPages } from "./ecranReleve.js";

const ext = (f) => String(f?.name || "").toLowerCase().split(".").pop();

async function pagesDuPdf(octets) {
  const pdfjs = await import("pdfjs-dist");
  const travailleur = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = travailleur.default;
  const doc = await pdfjs.getDocument({ data: octets }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const contenu = await (await doc.getPage(n)).getTextContent();
    pages.push(contenu.items.filter((i) => i.str && i.str.trim()).map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5] })));
  }
  return pages;
}

/** Fichiers déposés → { lectures: [{ nom, lecture }], illisibles: [nom] }. */
export async function lireMetres(fichiers) {
  const lectures = [];
  const illisibles = [];
  for (const f of [...(fichiers || [])]) {
    try {
      if (ext(f) === "json") lectures.push(...lecturesDepuisJson(f.name, JSON.parse(await f.text())));
      else if (ext(f) === "pdf") {
        const l = lecturesDepuisPages(f.name, await pagesDuPdf(new Uint8Array(await f.arrayBuffer())));
        if (l.length) lectures.push(...l); else illisibles.push(f.name);
      } else illisibles.push(f.name);
    } catch (e) {
      illisibles.push(f.name);
    }
  }
  return { lectures, illisibles };
}
