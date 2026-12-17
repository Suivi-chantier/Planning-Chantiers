// Profero Plan — lecture d'un PDF iMapper « pour les devis » dans le navigateur
// (projet plan-decoupe-premiers-retours, tâche 2). UNE seule lecture dans
// l'application : celle de la page Plans de Rénovation (pdf.js, découpage par
// pièce, photos de chaque page), chargée à la demande pour ne pas alourdir
// l'ouverture de Profero Plan. → [{ nom, lecture, images }] (une entrée par pièce).
export async function lireFichierPdfImapper(fichier) {
  const { lirePdfImapperFichier } = await import("../../../Renovation/releveImapperImport.js");
  return lirePdfImapperFichier(fichier);
}
