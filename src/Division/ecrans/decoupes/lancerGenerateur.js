// Lance le générateur de découpes (mode A) dans un Web Worker
// (src/Division/generateur/travailleur.mjs) → Promise de { ok, resultat,
// erreur, dureeMs }. Le calcul ne fige pas la page. Un worker par demande,
// arrêté à la fin : rien ne reste en mémoire après coup.
// type : « preparation » (rapport seul) ou « generer ».
let compteur = 0;

export function lancerGenerateur(type, args) {
  return new Promise((resoudre) => {
    let worker;
    try {
      worker = new Worker(new URL("../../generateur/travailleur.mjs", import.meta.url), { type: "module" });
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
