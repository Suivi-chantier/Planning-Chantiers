// Lance l'import d'un DXF dans un Web Worker (importDxf.worker.js) → Promise
// du résultat de executerImport ({ ok, import, etat, erreur }). Un worker par
// import, arrêté à la fin : rien ne reste en mémoire après coup.
export function lancerImportDxf(octets, options) {
  return new Promise((resoudre) => {
    let worker;
    try {
      worker = new Worker(new URL("./importDxf.worker.js", import.meta.url), { type: "module" });
    } catch (e) {
      resoudre({ ok: false, import: null, etat: null, erreur: { code: "IMPORT_WORKER_UNAVAILABLE", message: `Le navigateur refuse le calcul en arrière-plan : ${e?.message || e}` } });
      return;
    }
    const fin = (resultat) => { worker.terminate(); resoudre(resultat); };
    worker.onmessage = (e) => fin(e.data?.resultat);
    worker.onerror = (e) => {
      e.preventDefault?.();
      fin({ ok: false, import: null, etat: null, erreur: { code: "IMPORT_INTERNAL_ERROR", message: `Le calcul de l'import s'est arrêté : ${e?.message || "erreur inconnue"}` } });
    };
    // Copie des octets : le fichier d'origine reste disponible pour un nouvel essai (unité, plan).
    worker.postMessage({ id: 1, octets: octets.slice(0), options });
  });
}
