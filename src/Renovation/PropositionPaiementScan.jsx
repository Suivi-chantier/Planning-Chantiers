// Scanner un document — proposition de LIER la pièce qu'on vient
// d'enregistrer au paiement bancaire correspondant (demande de François du
// 05/12/2026). Administrateurs seulement (comme la page Banque).
//
// Après l'enregistrement : la pièce est relue, puis les débits bancaires sont
// cherchés avec les MÊMES règles que la page Banque (banquePropositions.mjs :
// paiementsPourPieceScannee → proposerPourPiece → evaluerCouple, la règle de
// score partagée par les deux sens). La fenêtre s'ouvre pour tout débit de
// montant égal au centime ET à date proche (pourFenetreScan) : « sûre »,
// « probable », et — demande du 05/12/2026 — même montant + date proche quand
// le fournisseur n'est pas retrouvé dans le libellé (niveau « possible »),
// affiché comme tel (« … : vérifiez »). Tri : sûre, probable, puis ces cas.
//
// PROPOSER, JAMAIS IMPOSER : rien n'est lié sans un clic sur « Lier ». « Lier »
// relit les liens, prépare les lignes par lignesPourProposition (controlerLien,
// montant = montant de la pièce plafonné au reste à justifier) et les écrit par
// ajouterLien — le circuit du bouton « Lier » de la page Banque.
// « Ce n'est pas ce paiement » = proposition ignorée (banque_propositions_ignorees,
// même écriture que « Ignorer » sur la page Banque).
// Lecture ratée : « Recherche de paiement bancaire impossible (…) », jamais
// « aucun paiement ».
import React, { useEffect, useState } from "react";
import { FONT, RADIUS, SPACING, SEMANTIC } from "../constants";
import { Icon } from "../ui";
import { CARD_SHADOW } from "../mobileUI";
import { Landmark, Link2, Loader2, AlertTriangle, CheckCircle2, X } from "lucide-react";
import {
  paiementsPourPieceScannee, lignesPourProposition, refusPourProposition, messageLienScan,
  RECHERCHE_SCAN, NIVEAUX, libelleFenetreScan,
} from "./banquePropositions.js";
import { indexerLiens, jourMouvement, jourLisible, montantMouvementCts, eurosCts } from "./banqueLiaison.js";
import { chargerPiece, chargerLiens, ajouterLien } from "./banqueLiaisonDonnees";
import { chargerDonneesPaiementScan, ignorerProposition } from "./banquePropositionsDonnees";

const message = (e) => e?.message || String(e);

/**
 * @param {{ T, acc, estAdmin: boolean, piece: { type: "facture" | "commande", id } | null }} props
 */
export default function PropositionPaiementScan({ T, acc, estAdmin, piece }) {
  const [etat, setEtat] = useState({ phase: "recherche" }); // recherche | resultat
  const [res, setRes] = useState(null);           // résultat de paiementsPourPieceScannee
  const [donnees, setDonnees] = useState(null);   // comptes (noms) pour la fenêtre
  const [ouverte, setOuverte] = useState(false);
  const [enCours, setEnCours] = useState(null);   // id du mouvement en cours d'écriture
  const [erreur, setErreur] = useState("");
  const [lie, setLie] = useState("");             // message après « Lier »

  const cle = piece ? `${piece.type}:${piece.id}` : "";
  useEffect(() => {
    if (!estAdmin || !piece?.id) return undefined;
    let annule = false;
    (async () => {
      setEtat({ phase: "recherche" }); setRes(null); setLie(""); setErreur(""); setOuverte(false);
      let r;
      try {
        const [p, d] = await Promise.all([chargerPiece(piece.type, piece.id), chargerDonneesPaiementScan()]);
        r = p.erreur ? paiementsPourPieceScannee(null, { erreur: `pièce illisible : ${p.erreur}` })
          : paiementsPourPieceScannee({ type: piece.type, row: p.row }, d);
        if (!annule) setDonnees(d);
      } catch (e) {
        r = paiementsPourPieceScannee(null, { erreur: message(e) });
      }
      if (annule) return;
      setRes(r);
      setEtat({ phase: "resultat" });
      if (r.etat === RECHERCHE_SCAN.TROUVE) setOuverte(true);
    })();
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle, estAdmin]);

  if (!estAdmin || !piece?.id) return null;

  const nomCompte = (id) => (donnees?.comptes || []).find((c) => c.id === id)?.nom || "compte inconnu";
  const candidats = res?.candidats || [];

  // « Lier » : liens relus juste avant (un autre lien a pu être posé entre-temps),
  // mêmes lignes et mêmes contrôles que le bouton « Lier » de la page Banque.
  const lier = async (c) => {
    if (enCours) return;
    setEnCours(c.mouvement.id); setErreur("");
    try {
      const l = await chargerLiens();
      if (l.erreur) throw new Error(`liens bancaires illisibles : ${l.erreur}`);
      const idx = indexerLiens(l.liens);
      const liensM = idx.parMouvement.get(c.mouvement.qonto_transaction_id) || [];
      const prep = lignesPourProposition(c.proposition, c.mouvement, liensM, idx.parPiece);
      if (!prep.ok) throw new Error(prep.raison);
      for (const ligne of prep.lignes) await ajouterLien(ligne);
      setLie(messageLienScan(c.mouvement, liensM, prep.lignes));
      setOuverte(false);
    } catch (e) {
      setErreur(`Liaison impossible : ${message(e)}. La pièce reste enregistrée ; elle peut être liée depuis la page Banque.`);
    }
    setEnCours(null);
  };

  // « Ce n'est pas ce paiement » : proposition ignorée pour ce débit (page Banque comprise).
  const pasCeluiLa = async (c) => {
    if (enCours) return;
    setEnCours(c.mouvement.id); setErreur("");
    try {
      await ignorerProposition(refusPourProposition(c.proposition));
      const reste = candidats.filter((x) => x !== c);
      setRes((r) => ({ ...r, candidats: reste, etat: reste.length ? RECHERCHE_SCAN.TROUVE : RECHERCHE_SCAN.AUCUN, ecartes: (r?.ecartes || 0) + 1 }));
      if (!reste.length) setOuverte(false);
    } catch (e) {
      setErreur(`Enregistrement impossible : ${message(e)}.`);
    }
    setEnCours(null);
  };

  // ── Ligne discrète sur l'écran de confirmation ──
  const ligne = (icone, couleur, texte, extra = null, attrs = {}) => (
    <div {...attrs} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: FONT.sm.size, color: T.textSub, margin: `${SPACING.sm}px 0 ${SPACING.md}px` }}>
      <Icon as={icone} size={15} color={couleur} className={icone === Loader2 ? "spin" : undefined} style={{ flexShrink: 0 }} />
      <span style={{ flex: 1, minWidth: 180 }}>{texte}</span>
      {extra}
    </div>
  );
  let discret = null;
  if (lie) {
    discret = ligne(CheckCircle2, SEMANTIC.success.color, <span style={{ color: SEMANTIC.success.color, fontWeight: 700 }}>{lie}</span>, null, { "data-scan-paiement-lie": true });
  } else if (etat.phase === "recherche") {
    discret = ligne(Loader2, T.textSub, "Recherche d'un paiement bancaire correspondant…", null, { "data-scan-paiement-recherche": true });
  } else if (res?.etat === RECHERCHE_SCAN.IMPOSSIBLE) {
    discret = ligne(AlertTriangle, SEMANTIC.warning.color, `Recherche de paiement bancaire impossible (${res.raison || "raison inconnue"}).`, null, { "data-scan-paiement-impossible": true });
  } else if (res?.etat === RECHERCHE_SCAN.SANS_TTC) {
    discret = ligne(AlertTriangle, SEMANTIC.warning.color, "Pas de recherche de paiement bancaire : montant TTC non renseigné.", null, { "data-scan-paiement-sans-ttc": true });
  } else if (res?.etat === RECHERCHE_SCAN.AUCUN) {
    discret = ligne(Landmark, T.textSub, res.ecartes ? "Aucun autre paiement bancaire correspondant pour l'instant." : "Aucun paiement bancaire correspondant pour l'instant.", null, { "data-scan-paiement-aucun": true });
  } else if (res?.etat === RECHERCHE_SCAN.TROUVE && !ouverte) {
    discret = ligne(Landmark, acc.accent, `${candidats.length > 1 ? `${candidats.length} paiements bancaires possibles` : "Paiement bancaire trouvé"} : pas encore lié.`,
      <button onClick={() => { setErreur(""); setOuverte(true); }} style={{ background: "none", border: `1px solid ${T.border}`, borderRadius: RADIUS.md, padding: "5px 10px", color: T.text, fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 700, cursor: "pointer" }}>Voir</button>,
      { "data-scan-paiement-plus-tard": true });
  }

  const bouton = (principal, desactive) => ({
    padding: "10px 14px", borderRadius: RADIUS.md, fontFamily: "inherit", fontWeight: 800, fontSize: 14,
    cursor: desactive ? "wait" : "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
    border: principal ? "none" : `1px solid ${T.border}`, background: principal ? acc.accent : T.surface, color: principal ? acc.onAccent : T.text,
    opacity: desactive ? 0.6 : 1,
  });

  return (
    <>
      {discret}
      {!ouverte && erreur && <div role="alert" style={{ fontSize: FONT.sm.size, color: SEMANTIC.danger.color, marginBottom: SPACING.md }}>{erreur}</div>}
      {ouverte && candidats.length > 0 && (
        <>
          <div onClick={() => !enCours && setOuverte(false)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 1000 }} />
          <div className="fenetre-mobile-fond" style={{ position: "fixed", inset: 0, zIndex: 1001, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, pointerEvents: "none" }}>
            <div role="dialog" aria-modal="true" aria-label="Paiement trouvé" data-scan-paiement-fenetre className="fenetre-mobile" style={{
              pointerEvents: "auto", background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: CARD_SHADOW,
              width: "100%", maxWidth: 440, maxHeight: "85vh", overflowY: "auto", padding: SPACING.lg, boxSizing: "border-box",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: SPACING.md }}>
                <div style={{ width: 34, height: 34, borderRadius: 10, background: acc.bg10 || T.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <Icon as={Landmark} size={18} color={acc.accent} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: FONT.lg.size, fontWeight: 800, color: T.text }}>{candidats.length > 1 ? `${candidats.length} paiements possibles` : "Paiement trouvé"}</div>
                  <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub }}>
                    {candidats.length > 1 ? "Choisis le paiement de cette pièce." : "Lier cette pièce à ce paiement ?"} Rien n'est lié sans ton accord.
                  </div>
                </div>
                <button onClick={() => setOuverte(false)} disabled={!!enCours} aria-label="Fermer" style={{ background: "none", border: "none", color: T.textSub, cursor: "pointer", padding: 4 }}>
                  <Icon as={X} size={18} />
                </button>
              </div>

              {candidats.map((c) => {
                const m = c.mouvement;
                const ecrit = enCours === m.id;
                return (
                  <div key={m.id} data-scan-paiement-candidat data-niveau={c.niveau} style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "10px 12px", marginBottom: SPACING.sm, background: T.bg }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                      <div style={{ flex: 1, minWidth: 0, fontWeight: 800, color: T.text, fontSize: FONT.sm.size + 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {m.contrepartie || m.libelle || "Libellé inconnu"}
                      </div>
                      <div style={{ fontWeight: 800, color: T.text, fontSize: FONT.sm.size + 1, whiteSpace: "nowrap" }}>−{eurosCts(montantMouvementCts(m))}</div>
                    </div>
                    <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, marginTop: 2 }}>
                      {jourLisible(jourMouvement(m))} · {nomCompte(m.compte_id)}
                      {c.resteMouvementCts !== montantMouvementCts(m) ? ` · reste ${eurosCts(c.resteMouvementCts)} à justifier` : ""}
                    </div>
                    {(() => {
                      const sem = c.niveau === NIVEAUX.SUR ? SEMANTIC.success : c.niveau === NIVEAUX.PROBABLE ? SEMANTIC.info : SEMANTIC.warning;
                      const detail = c.niveau === NIVEAUX.POSSIBLE ? "" : ` · ${c.proposition.confiance.replace(/^[^:]*: /, "")}`;
                      return (
                        <div data-scan-paiement-niveau style={{ marginTop: 6, display: "inline-block", fontSize: FONT.xs.size, fontWeight: 700, padding: "2px 8px", borderRadius: RADIUS.pill,
                          color: sem.color, background: sem.bg, border: `1px solid ${sem.border}` }}>
                          {libelleFenetreScan(c)}{detail}
                        </div>
                      );
                    })()}
                    <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                      <button data-scan-paiement-lier onClick={() => lier(c)} disabled={!!enCours} style={{ ...bouton(true, !!enCours), flex: "1 1 120px" }}>
                        <Icon as={ecrit ? Loader2 : Link2} size={15} className={ecrit ? "spin" : undefined} /> Lier
                      </button>
                      <button data-scan-paiement-pas-celui-la onClick={() => pasCeluiLa(c)} disabled={!!enCours} style={{ ...bouton(false, !!enCours), flex: "1 1 160px", fontWeight: 600 }}>
                        Ce n'est pas ce paiement
                      </button>
                    </div>
                  </div>
                );
              })}

              {erreur && <div role="alert" style={{ fontSize: FONT.sm.size, color: SEMANTIC.danger.color, margin: `${SPACING.sm}px 0` }}>{erreur}</div>}
              <button data-scan-paiement-plus-tard-bouton onClick={() => setOuverte(false)} disabled={!!enCours} style={{ ...bouton(false, !!enCours), width: "100%", marginTop: SPACING.xs }}>
                Plus tard
              </button>
            </div>
          </div>
          <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>
        </>
      )}
    </>
  );
}
