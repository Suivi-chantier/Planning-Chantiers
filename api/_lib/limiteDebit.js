// api/_lib/limiteDebit.js — limitation de débit simple, par IP, en mémoire.
//
// Dossier api/_lib/ : préfixé « _ », donc NON déployé en fonction Vercel.
//
// Limite connue, dite franchement : la mémoire est celle d'UNE instance de la
// fonction. Plusieurs instances = plusieurs compteurs, et un redémarrage les
// remet à zéro. C'est un frein contre l'énumération et les rafales, pas une
// protection absolue ; le jeton (192 bits) reste la vraie barrière.

function creerLimiteur({ max = 60, fenetreMs = 60_000, maintenant = () => Date.now(), tailleMax = 5000 } = {}) {
  const compteurs = new Map();
  return {
    /** Vrai si la requête est autorisée, faux si la limite est dépassée. */
    autoriser(cle) {
      const t = maintenant();
      if (compteurs.size > tailleMax) {
        for (const [k, v] of compteurs) if (t - v.debut >= fenetreMs) compteurs.delete(k);
        if (compteurs.size > tailleMax) compteurs.clear();
      }
      const c = compteurs.get(cle);
      if (!c || t - c.debut >= fenetreMs) { compteurs.set(cle, { debut: t, n: 1 }); return true; }
      c.n += 1;
      return c.n <= max;
    },
  };
}

/** IP de l'appelant : en-têtes posés par Vercel (non modifiables par le client), sinon « inconnue ». */
function ipDe(req) {
  const h = (req && req.headers) || {};
  const brut = h["x-real-ip"] || h["x-vercel-forwarded-for"] || String(h["x-forwarded-for"] || "").split(",")[0] || "";
  return String(brut).trim() || "inconnue";
}

module.exports = { creerLimiteur, ipDe };
