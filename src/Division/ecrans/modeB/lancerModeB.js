// Lance un calcul de l'écran mode B dans un Web Worker (travailleurModeB.mjs)
// → Promise de { ok, resultat, erreur, dureeMs }. La page n'est jamais figée.
// Un worker par demande, arrêté à la fin (même principe que lancerGenerateur.js).
let compteur = 0;

export function lancerModeB(type, args) {
  return new Promise((resoudre) => {
    let worker;
    try {
      worker = new Worker(new URL("./travailleurModeB.mjs", import.meta.url), { type: "module" });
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
    worker.postMessage({ id, type, args });
  });
}
