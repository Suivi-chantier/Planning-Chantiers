import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FONT, SEMANTIC } from "../constants";
import { Icon } from "../ui";
import { Landmark } from "lucide-react";
import { chargerLiens, chargerPieces, chargerMouvementsDesLiens } from "./banqueLiaisonDonnees";
import { chargerDebutSuivi } from "./banqueDonnees";
import { piecesDepuisDonnees, indexerLiens, clePiece } from "./banqueLiaison.js";
import { statutPaiementPiece, STATUTS_PAIEMENT, EXPLICATION_STATUT_PAIEMENT } from "./facturesPayees.js";

// Paiement bancaire d'une pièce (projet banque-et-factures, tâche 8) : la
// mention « Payée le 03/12/2026 (Compte courant) » ou « Non liée à un paiement
// bancaire », affichée dans les onglets Factures de chantier, Frais généraux
// et Tickets de caisse de « Rapprochement factures ».
// Lecture seule. Lecture ratée (droits, réseau) : « paiement bancaire
// illisible », jamais « non liée » — une impossibilité reste visible.
// Même module de calcul que la page Banque et l'encours fournisseurs :
// facturesPayees.mjs (tâche 11 — statut payée / partiellement payée / non
// payée / payée sans montant de référence, calculé à partir des liens).

/** Charge liens, pièces et mouvements liés. Rend { charge, erreur, mention(type, id) }. */
export function usePaiementsBanque() {
  const [etat, setEtat] = useState({ charge: false, erreur: null, liens: [], pieces: [], mouvements: [], comptes: [], debutSuivi: { erreur: "non lue" } });
  const charger = useCallback(async () => {
    try {
      const l = await chargerLiens();
      if (l.erreur) { setEtat((e) => ({ ...e, charge: true, erreur: l.erreur })); return; }
      // Date de début du suivi bancaire : même lecture et même paramètre que la
      // page Banque (tâche 11b). Lecture ratée : « statut de paiement
      // indisponible » sur les pièces sans lien, jamais « non payée ».
      const [p, m, ds] = await Promise.all([
        chargerPieces(), chargerMouvementsDesLiens(l.liens.map((x) => x.qonto_transaction_id)),
        chargerDebutSuivi().catch((e) => ({ valeur: null, erreur: e?.message || String(e) })),
      ]);
      const erreur = p.erreur || m.erreur || null;
      const debutSuivi = ds.erreur ? { erreur: ds.erreur } : ds.valeur;
      setEtat({ charge: true, erreur, liens: l.liens, pieces: piecesDepuisDonnees(p), mouvements: m.mouvements, comptes: m.comptes, debutSuivi });
    } catch (e) {
      setEtat((x) => ({ ...x, charge: true, erreur: e?.message || String(e) }));
    }
  }, []);
  useEffect(() => { charger(); }, [charger]);

  const index = useMemo(() => {
    const { parPiece } = indexerLiens(etat.liens);
    return {
      parPiece,
      pieces: new Map(etat.pieces.map((p) => [p.cle, p])),
      mouvements: new Map(etat.mouvements.map((m) => [m.qonto_transaction_id, m])),
      noms: Object.fromEntries(etat.comptes.map((c) => [c.id, c.nom])),
    };
  }, [etat]);

  const mention = useCallback((type, id) => {
    if (!etat.charge || etat.erreur || !id) return null;
    const cle = clePiece(type, id);
    const piece = index.pieces.get(cle) || { cle, ttcCts: null };
    return statutPaiementPiece(piece, index.parPiece.get(cle) || [], index.mouvements, index.noms, { debutSuivi: etat.debutSuivi });
  }, [etat, index]);

  return { charge: etat.charge, erreur: etat.erreur, mention, recharger: charger };
}

/** Ligne « paiement bancaire » d'une pièce. `paiements` : résultat de usePaiementsBanque. */
export function MentionPaiement({ T, paiements, type, id }) {
  if (!paiements || !paiements.charge) return null;
  if (paiements.erreur) {
    return (
      <div data-paiement-banque="illisible" title={paiements.erreur} style={{ fontSize: FONT.xs.size, color: SEMANTIC.warning.color, marginTop: 2 }}>
        <Icon as={Landmark} size={11} style={{ marginRight: 4, verticalAlign: -1 }} />Paiement bancaire illisible
      </div>
    );
  }
  const m = paiements.mention(type, id);
  if (!m) return null;
  const couleur = m.statut === STATUTS_PAIEMENT.PAYEE ? SEMANTIC.success.color
    : (m.statut === STATUTS_PAIEMENT.NON_PAYEE || m.statut === STATUTS_PAIEMENT.AVANT_SUIVI) ? T.textMuted : SEMANTIC.warning.color;
  return (
    <div data-paiement-banque={m.statut} title={EXPLICATION_STATUT_PAIEMENT} style={{ fontSize: FONT.xs.size, color: couleur, marginTop: 2, lineHeight: 1.35 }}>
      <Icon as={Landmark} size={11} style={{ marginRight: 4, verticalAlign: -1 }} />{m.texte}
    </div>
  );
}
