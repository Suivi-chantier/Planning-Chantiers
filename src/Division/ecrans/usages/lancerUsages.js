// Lance le générateur d'affectations d'usages dans un Web Worker (src/Division/usages/travailleur.mjs)
// → Promise de { ok, resultat, erreur, dureeMs }. La page n'est jamais figée ; un worker par demande,
// arrêté à la fin.
let compteur = 0;

export function lancerUsages(args) {
  return new Promise((resoudre) => {
    let worker;
    try {
      worker = new Worker(new URL("../../usages/travailleur.mjs", import.meta.url), { type: "module" });
    } catch (e) {
      resoudre({ ok: false, resultat: null, erreur: `Le navigateur refuse le calcul en arrière-plan : ${e?.message || e}`, dureeMs: 0 });
      return;
    }
    const id = ++compteur;
    const debut = performance.now();
    const fin = (r) => { worker.terminate(); resoudre({ ...r, dureeMs: performance.now() - debut }); };
    worker.onmessage = (e) => {
      if (e.data?.id !== id) return;
      fin(e.data.ok ? { ok: true, resultat: e.data.resultat, erreur: null } : { ok: false, resultat: null, erreur: e.data.erreur });
    };
    worker.onerror = (e) => {
      e.preventDefault?.();
      fin({ ok: false, resultat: null, erreur: `Le calcul s'est arrêté : ${e?.message || "erreur inconnue"}` });
    };
    worker.postMessage({ id, args });
  });
}
