// ─────────────────────────────────────────────────────────────────────────────
// coutReelDonnees — lecture de la finance des chantiers d'UNE opération pour
// les Passerelles Invest ↔ Rénovation (lot 4) : coût réel (fiche du bien,
// Finance Invest) et vendu des autres chantiers (encart du chiffrage).
//
// Aucun chargement propre : chargerDonneesFinanceOperations (le chargement de
// la page Opérations, limité aux chantiers donnés) puis financeParChantier (les
// mêmes entrées de computeChantierFinance que la page Opérations, réglages des
// marges compris, lus par chargerReglagesMarges comme la page).
// LECTURE SEULE. `actif` faux → AUCUNE requête.
// ─────────────────────────────────────────────────────────────────────────────
import { useEffect, useState } from "react";
import { chargerDonneesFinanceOperations } from "../Renovation/financeOperationsDonnees.js";
import { financeParChantier } from "../Renovation/financeOperations.js";
import { chargerReglagesMarges } from "../Renovation/reglagesMarges";

/**
 * → { finParChantier: { chantierId: { finance } }, erreur }
 * Une lecture échouée n'est jamais présentée comme un chiffre : `erreur` est rempli.
 */
export async function chargerFinanceChantiers(chantiers = []) {
  const liste = (chantiers || []).filter((c) => c?.id);
  const [donnees, reglagesMarges] = await Promise.all([
    chargerDonneesFinanceOperations({ chantierIds: liste.map((c) => c.id) }),
    chargerReglagesMarges(),
  ]);
  if (donnees.erreurs.length) return { finParChantier: null, erreur: donnees.erreurs.join(" ; ") };
  const fin = financeParChantier({ donnees, chantiers: liste, aujourdhui: new Date().toISOString().slice(0, 10), reglagesMarges });
  const finParChantier = {};
  Object.entries(fin).forEach(([id, finance]) => { finParChantier[id] = { finance }; });
  return { finParChantier, erreur: null };
}

/**
 * Hook : finance de ces chantiers. `actif` faux → rien n'est lu.
 * → { charge, finParChantier|null, erreur }
 */
export function useFinanceChantiers(chantiers, actif) {
  const liste = (chantiers || []).filter((c) => c?.id);
  const cle = actif ? liste.map((c) => `${c.id}:${c.statut || ""}:${c.operation_id || ""}`).sort().join("|") || "aucun" : "";
  const [etat, setEtat] = useState({ cle: "", finParChantier: null, erreur: null });
  useEffect(() => {
    if (!cle) { setEtat({ cle: "", finParChantier: null, erreur: null }); return undefined; }
    let vivant = true;
    chargerFinanceChantiers(liste).then(
      (r) => { if (vivant) setEtat({ cle, ...r }); },
      (e) => { if (vivant) setEtat({ cle, finParChantier: null, erreur: e?.message || String(e) }); },
    );
    return () => { vivant = false; };
  }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps
  const pret = !!cle && etat.cle === cle;
  return { charge: pret, finParChantier: pret ? etat.finParChantier : null, erreur: pret ? etat.erreur : null };
}
