import React, { useMemo, useState } from "react";
import { FONT, RADIUS, SPACING, SEMANTIC } from "../constants";
import { Icon, Badge } from "../ui";
import { X, Link2, Unlink, Search, Check, Loader2, CircleAlert, Receipt, HardHat, Building2, Paperclip, ExternalLink, Eye, EyeOff } from "lucide-react";
import {
  rechercherPieces, resumeMouvement, montantPropose, controlerLien, controlerEcartApresCoup, clePieceDuLien,
  eurosCts, jourLisible, jourMouvement, montantMouvementCts, centimes,
  LIBELLES_SORTES, SORTES_PIECE, ETATS_LIAISON, ETATS_PIECE, NB_RESULTATS,
} from "./banqueLiaison.js";
import { statutPaiementPiece, STATUTS_PAIEMENT, EXPLICATION_STATUT_PAIEMENT } from "./facturesPayees.js";
// « Voir le document » : même règle et même ouverture que Scanner un document
// (PDF archivé = lien signé du bucket privé, ticket de chantier = sa photo).
import { aUnDocument, libelleBoutonDocument, LIBELLE_AUCUN_DOCUMENT } from "./documentPiece.js";
import { ouvrirDocumentPiece } from "./documentPieceDonnees";

// Panneau « Lier une facture / un ticket » de la page Banque (projet
// banque-et-factures, tâche 8). Liaison MANUELLE : les pièces sont triées par
// pertinence simple (montant, date, fournisseur reconnu dans le libellé),
// jamais liées toutes seules (les propositions automatiques viendront à la
// tâche 9). Calculs et contrôles : banqueLiaison.mjs ; écritures : la page,
// via banqueLiaisonDonnees.js.

const ICONE_SORTE = {
  [SORTES_PIECE.FACTURE_CHANTIER]: Receipt,
  [SORTES_PIECE.FACTURE_FG]: Building2,
  [SORTES_PIECE.TICKET_FG]: Building2,
  [SORTES_PIECE.TICKET_CHANTIER]: HardHat,
};
const enSaisie = (cts) => (cts / 100).toFixed(2).replace(".", ",");

export default function PanneauLiaisonBanque({
  T, acc, mouvement: m, nomCompte, liensMouvement = [], pieces = [], piecesErreur = null, liensParPiece,
  occupe = false, onFermer, onLier, onSupprimer, onAccepterEcart, nbPiecesQonto = 0,
  debutSuivi = null, // { date, erreur } de la page Banque (tâche 11b) : statut des pièces sans lien
}) {
  const ctxPaiement = { debutSuivi: debutSuivi || { erreur: "non lue" } };
  const [filtres, setFiltres] = useState({ texte: "", montant: "", sorte: "", inclurePayees: false });
  const [choix, setChoix] = useState(null); // pièce choisie
  const [saisie, setSaisie] = useState({ montant: "", ecart: false, motif: "" });
  const [ecartApres, setEcartApres] = useState({ ouvert: false, motif: "" });
  const [erreur, setErreur] = useState("");
  const [ouvertureDoc, setOuvertureDoc] = useState(null); // « cle#page » en cours d'ouverture

  const voirDocument = async (p, i = 0) => {
    const k = `${p.cle}#${i}`;
    setOuvertureDoc(k);
    const r = await ouvrirDocumentPiece(p.document, i);
    setOuvertureDoc((x) => (x === k ? null : x));
    if (r.erreur) setErreur(`Document non ouvert (${libellePiece(p)}) : ${r.erreur}`);
  };

  const piecesParCle = useMemo(() => new Map(pieces.map((p) => [p.cle, p])), [pieces]);
  const resume = resumeMouvement(m, liensMouvement);
  const montantCts = montantMouvementCts(m);
  const resteCts = resume ? resume.resteCts : montantCts;
  const resultats = useMemo(
    () => rechercherPieces(pieces, filtres, { mouvement: m, liensMouvement, liensParPiece }),
    [pieces, filtres, m, liensMouvement, liensParPiece],
  );
  const visibles = resultats.slice(0, NB_RESULTATS);

  const choisir = (p) => {
    setErreur("");
    setChoix(p);
    const propose = montantPropose(m, p, liensMouvement, liensParPiece?.get(p.cle) || []);
    setSaisie({ montant: propose > 0 ? enSaisie(propose) : "", ecart: false, motif: "" });
  };
  const lier = () => {
    const prep = controlerLien({
      mouvement: m, piece: choix, montant: saisie.montant, liensMouvement,
      liensPiece: liensParPiece?.get(choix.cle) || [], accepterEcart: saisie.ecart, motifEcart: saisie.motif,
    });
    if (!prep.ok) { setErreur(prep.raison); return; }
    setErreur("");
    onLier(prep.ligne, () => { setChoix(null); setSaisie({ montant: "", ecart: false, motif: "" }); });
  };
  const accepterEcart = () => {
    const prep = controlerEcartApresCoup(m, liensMouvement, ecartApres.motif);
    if (!prep.ok) { setErreur(prep.raison); return; }
    // L'écart est porté par le dernier lien du mouvement.
    const dernier = [...liensMouvement].sort((a, b) => String(b.lie_le || "").localeCompare(String(a.lie_le || "")))[0];
    setErreur("");
    onAccepterEcart(dernier, prep.champs, () => setEcartApres({ ouvert: false, motif: "" }));
  };

  // Aperçu du reste après le lien en cours de saisie.
  const apercu = (() => {
    if (!choix) return null;
    const cts = centimes(saisie.montant);
    if (cts == null || cts <= 0) return null;
    const resteM = resteCts - cts;
    const pp = liensParPiece?.get(choix.cle) || [];
    const resteP = choix.ttcCts == null ? null : choix.ttcCts - pp.reduce((s, l) => s + (centimes(l.montant_affecte) || 0), 0) - cts;
    return { resteM, resteP };
  })();
  const ecartPossible = apercu && (apercu.resteM > 0 || (apercu.resteP != null && apercu.resteP > 0));

  const s = {
    card: { background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.lg, padding: "12px 14px", marginBottom: SPACING.sm },
    label: { display: "block", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub, marginBottom: 6 },
    input: { width: "100%", boxSizing: "border-box", padding: "8px 10px", background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, color: T.text, fontSize: 14, fontFamily: "inherit", outline: "none" },
    bouton: { display: "inline-flex", alignItems: "center", gap: 6, background: "transparent", border: `1px solid ${T.border}`, borderRadius: RADIUS.md, padding: "8px 14px", color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" },
    mono: { fontFamily: "'DM Mono', monospace", whiteSpace: "nowrap" },
  };
  const principal = { ...s.bouton, background: acc.accent, borderColor: acc.accent, color: acc.onAccent || "#fff" };
  const libellePiece = (p) => p
    ? `${p.fournisseur || "Fournisseur ?"}${p.numero ? ` · n° ${p.numero}` : ""} · ${jourLisible(p.date)}`
    : "pièce introuvable (supprimée ou illisible)";

  return (
    <div data-banque-panneau-liaison className="fenetre-mobile-fond" onClick={onFermer} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1000, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Lier le débit à ses pièces" className="fenetre-mobile"
        style={{ background: T.bg, width: "100%", maxWidth: 760, maxHeight: "92vh", overflowY: "auto", borderRadius: `${RADIUS.lg}px ${RADIUS.lg}px 0 0`, padding: SPACING.lg, boxSizing: "border-box" }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: SPACING.md }}>
          <div style={{ width: 36, height: 36, borderRadius: RADIUS.md, background: acc.bg10, color: acc.accent, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <Icon as={Link2} size={18} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: FONT.lg?.size || 18, fontWeight: 800, color: T.text, overflowWrap: "anywhere" }}>{m.contrepartie || m.libelle || "Débit sans libellé"}</div>
            <div style={{ fontSize: FONT.sm.size, color: T.textSub }}>
              {jourLisible(jourMouvement(m))} · {nomCompte || "compte inconnu"} · <span style={{ ...s.mono, fontWeight: 800, color: SEMANTIC.danger.color }}>− {eurosCts(montantCts)}</span>
            </div>
          </div>
          <button onClick={onFermer} aria-label="Fermer" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center", color: T.text, cursor: "pointer" }}><Icon as={X} size={18} /></button>
        </div>

        {/* ── Justificatif déjà dans Qonto (tâche 10) : simple signalement ── */}
        {nbPiecesQonto > 0 && (
          <div data-banque-liaison-deja-qonto style={{ ...s.card, display: "flex", alignItems: "center", gap: 8, fontSize: FONT.sm.size, color: T.textSub }}>
            <Icon as={Paperclip} size={14} color={SEMANTIC.success.color} />
            <span>Ce mouvement a déjà {nbPiecesQonto > 1 ? `${nbPiecesQonto} justificatifs déposés` : "un justificatif déposé"} dans Qonto (visible avec « Voir le justificatif (Qonto) » sur la ligne). Lier une pièce reste possible.</span>
          </div>
        )}

        {/* ── Pièces déjà liées ─────────────────────────────────────────── */}
        <div style={s.card} data-banque-liens-mouvement>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: liensMouvement.length ? 8 : 0 }}>
            <div style={{ flex: 1, fontWeight: 800, color: T.text }}>Pièces liées</div>
            {resume
              ? <Badge variant={resume.etat === ETATS_LIAISON.JUSTIFIE ? "success" : "warning"}>{resume.etat === ETATS_LIAISON.JUSTIFIE ? "justifié" : "partiellement justifié"}</Badge>
              : <Badge variant="neutral">aucune</Badge>}
          </div>
          {liensMouvement.map((l) => {
            const p = piecesParCle.get(clePieceDuLien(l));
            // Statut de paiement de la pièce, tous débits confondus (tâche 11 : même module que Rapprochement factures et l'encours).
            const sp = p ? statutPaiementPiece(p, liensParPiece?.get(p.cle) || [], null, {}, ctxPaiement) : null;
            return (
              <div key={l.id} data-banque-lien style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderTop: `1px dashed ${T.border}`, flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 260px", minWidth: 0 }}>
                  <div style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T.text }}>{libellePiece(p)}</div>
                  <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>
                    {p ? LIBELLES_SORTES[p.sorte] : ""}{p ? (p.ttcCts != null ? ` · ${eurosCts(p.ttcCts)} TTC` : " · TTC inconnu") : ""}
                    {l.ecart_accepte ? ` · écart accepté : ${l.motif_ecart}` : ""}
                  </div>
                  {sp && (
                    <div data-paiement-banque={sp.statut} title={EXPLICATION_STATUT_PAIEMENT} style={{ fontSize: FONT.xs.size, fontWeight: 700, color: sp.statut === STATUTS_PAIEMENT.PAYEE ? SEMANTIC.success.color : SEMANTIC.warning.color }}>
                      {sp.statut === STATUTS_PAIEMENT.PARTIELLE && sp.resteCts > 0 ? `${sp.libelle} — reste dû ${eurosCts(sp.resteCts)}` : sp.statut === STATUTS_PAIEMENT.PARTIELLE && sp.aVerifier ? `${sp.libelle} — à vérifier` : sp.libelle}
                    </div>
                  )}
                </div>
                <span style={{ ...s.mono, fontWeight: 800 }}>{eurosCts(centimes(l.montant_affecte) || 0)}</span>
                {p && (aUnDocument(p.document)
                  ? p.document.pages.map((_, i) => {
                      const enCours = ouvertureDoc === `${p.cle}#${i}`;
                      return (
                        <button key={i} type="button" disabled={enCours} onClick={() => voirDocument(p, i)} data-banque-voir-document
                          style={{ ...s.bouton, padding: "4px 9px", fontSize: FONT.xs.size, color: acc.accent, borderColor: acc.border, background: acc.bg10 }}>
                          <Icon as={enCours ? Loader2 : ExternalLink} size={12} className={enCours ? "spin" : undefined} /> {libelleBoutonDocument(p.document, i)}
                        </button>
                      );
                    })
                  : (
                    <button type="button" disabled data-banque-aucun-document title="Aucun PDF ni photo enregistré pour cette pièce"
                      style={{ ...s.bouton, padding: "4px 9px", fontSize: FONT.xs.size, color: T.textMuted, cursor: "not-allowed", opacity: 0.7 }}>
                      <Icon as={EyeOff} size={12} /> {LIBELLE_AUCUN_DOCUMENT.toLowerCase()}
                    </button>
                  ))}
                <button disabled={occupe} onClick={() => onSupprimer(l)} data-banque-delier style={{ ...s.bouton, padding: "4px 9px", fontSize: FONT.xs.size, color: T.textSub }}>
                  <Icon as={Unlink} size={12} /> Délier
                </button>
              </div>
            );
          })}
          {resume && <div style={{ fontSize: FONT.sm.size, color: resume.etat === ETATS_LIAISON.JUSTIFIE ? SEMANTIC.success.color : SEMANTIC.warning.color, marginTop: 6 }}>{resume.texte}</div>}
          {resume && resume.etat === ETATS_LIAISON.PARTIEL && resume.resteCts > 0 && (
            ecartApres.ouvert ? (
              <form onSubmit={(e) => { e.preventDefault(); accepterEcart(); }} style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                <input autoFocus value={ecartApres.motif} maxLength={300} onChange={(e) => setEcartApres({ ouvert: true, motif: e.target.value })}
                  placeholder={`Motif de l'écart de ${eurosCts(resume.resteCts)} (escompte, frais…)`} style={{ ...s.input, flex: "1 1 220px", width: "auto" }} />
                <button type="submit" disabled={occupe} style={{ ...s.bouton, color: SEMANTIC.success.color, borderColor: SEMANTIC.success.border, background: SEMANTIC.success.bg }}><Icon as={Check} size={14} /> Accepter l'écart</button>
                <button type="button" onClick={() => setEcartApres({ ouvert: false, motif: "" })} style={s.bouton}>Annuler</button>
              </form>
            ) : (
              <button onClick={() => setEcartApres({ ouvert: true, motif: "" })} style={{ ...s.bouton, marginTop: 8, padding: "4px 9px", fontSize: FONT.xs.size }}>
                Accepter l'écart restant de {eurosCts(resume.resteCts)}…
              </button>
            )
          )}
        </div>

        {erreur && <div role="alert" style={{ ...s.card, background: SEMANTIC.danger.bg, borderColor: SEMANTIC.danger.border, color: SEMANTIC.danger.color, fontSize: FONT.sm.size }}>{erreur}</div>}

        {/* ── Pièce choisie : montant affecté ──────────────────────────── */}
        {choix && (
          <div style={{ ...s.card, borderColor: acc.border }} data-banque-piece-choisie>
            <div style={{ fontWeight: 800, color: T.text, marginBottom: 4 }}>{libellePiece(choix)}</div>
            <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, marginBottom: 10 }}>
              {LIBELLES_SORTES[choix.sorte]} · {choix.ttcCts != null ? `${eurosCts(choix.ttcCts)} TTC` : <span style={{ color: SEMANTIC.warning.color, fontWeight: 700 }}>TTC inconnu</span>}
              {choix.htCts != null ? ` · ${eurosCts(choix.htCts)} HT` : ""}
            </div>
            {choix.ttcCts == null && (
              <div style={{ fontSize: FONT.xs.size + 1, color: SEMANTIC.warning.color, marginBottom: 8 }}>
                Le TTC de cette pièce n'est pas enregistré : indiquez le montant réellement payé. Le solde de la pièce ne pourra pas être vérifié.
              </div>
            )}
            <form onSubmit={(e) => { e.preventDefault(); lier(); }} style={{ display: "flex", gap: SPACING.sm, flexWrap: "wrap", alignItems: "flex-end" }}>
              <div style={{ flex: "0 1 180px" }}>
                <label style={s.label}>Montant payé (€)</label>
                <input autoFocus inputMode="decimal" value={saisie.montant} onChange={(e) => setSaisie((x) => ({ ...x, montant: e.target.value }))} style={s.input} data-banque-montant-affecte />
              </div>
              <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, flex: "1 1 200px", paddingBottom: 8 }}>
                {apercu ? (
                  <>
                    Reste sur le débit après ce lien : <strong style={s.mono}>{eurosCts(Math.max(0, apercu.resteM))}</strong>
                    {apercu.resteP != null ? <> · reste à payer sur la pièce : <strong style={s.mono}>{eurosCts(Math.max(0, apercu.resteP))}</strong></> : " · solde de la pièce inconnu (TTC inconnu)"}
                  </>
                ) : `Reste à justifier sur le débit : ${eurosCts(resteCts)}`}
              </div>
              <button type="submit" disabled={occupe} style={{ ...principal, opacity: occupe ? 0.6 : 1 }} data-banque-lier-confirmer>
                {occupe ? <Icon as={Loader2} size={14} className="spin" /> : <Icon as={Link2} size={14} />} Lier
              </button>
              <button type="button" onClick={() => { setChoix(null); setErreur(""); }} style={s.bouton}>Changer de pièce</button>
            </form>
            {ecartPossible && (
              <div style={{ marginTop: 10, fontSize: FONT.sm.size }}>
                <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", color: T.text }}>
                  <input type="checkbox" checked={saisie.ecart} onChange={(e) => setSaisie((x) => ({ ...x, ecart: e.target.checked }))} data-banque-ecart />
                  Accepter l'écart restant (escompte, frais…) : le {apercu.resteM > 0 ? "débit" : "paiement de la pièce"} sera considéré comme complet
                </label>
                {saisie.ecart && (
                  <input value={saisie.motif} maxLength={300} onChange={(e) => setSaisie((x) => ({ ...x, motif: e.target.value }))}
                    placeholder="Motif de l'écart (obligatoire)" style={{ ...s.input, marginTop: 6 }} />
                )}
              </div>
            )}
          </div>
        )}

        {/* ── Recherche ────────────────────────────────────────────────── */}
        <div style={s.card}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 10, fontWeight: 800, color: T.text }}>
            <Icon as={Search} size={15} /> Chercher une facture ou un ticket
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: SPACING.sm }}>
            <div style={{ gridColumn: "span 2" }}>
              <label style={s.label}>Fournisseur, commerçant, n°</label>
              <input value={filtres.texte} onChange={(e) => setFiltres((f) => ({ ...f, texte: e.target.value }))} placeholder="ex. Point P, F2026-114" style={s.input} />
            </div>
            <div>
              <label style={s.label}>Montant (€)</label>
              <input inputMode="decimal" value={filtres.montant} onChange={(e) => setFiltres((f) => ({ ...f, montant: e.target.value }))} placeholder={enSaisie(resteCts)} style={s.input} />
            </div>
            <div>
              <label style={s.label}>Type de pièce</label>
              <select value={filtres.sorte} onChange={(e) => setFiltres((f) => ({ ...f, sorte: e.target.value }))} style={s.input}>
                <option value="">Toutes</option>
                {Object.values(SORTES_PIECE).map((v) => <option key={v} value={v}>{LIBELLES_SORTES[v]}</option>)}
              </select>
            </div>
          </div>
          <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, fontSize: FONT.xs.size + 1, color: T.textSub, cursor: "pointer" }}>
            <input type="checkbox" checked={filtres.inclurePayees} onChange={(e) => setFiltres((f) => ({ ...f, inclurePayees: e.target.checked }))} />
            Afficher aussi les pièces déjà entièrement payées
          </label>
          <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 6 }}>
            Tri : montant proche du reste à justifier, date proche du débit, fournisseur retrouvé dans le libellé bancaire. Rien n'est lié sans votre choix.
          </div>
        </div>

        {piecesErreur ? (
          <div role="alert" style={{ ...s.card, background: SEMANTIC.danger.bg, borderColor: SEMANTIC.danger.border, color: SEMANTIC.danger.color, fontSize: FONT.sm.size }}>
            Factures et tickets illisibles : aucune pièce ne peut être proposée. Détail : {piecesErreur}
          </div>
        ) : visibles.length === 0 ? (
          <div style={{ ...s.card, textAlign: "center", color: T.textSub, fontSize: FONT.sm.size }}>
            {pieces.length === 0 ? "Aucune facture ni aucun ticket enregistré pour l'instant." : "Aucune pièce ne correspond à cette recherche."}
          </div>
        ) : (
          <div data-banque-resultats-pieces>
            {visibles.map(({ piece: p, raisons, resume: rp, dejaLiee }) => (
              <div key={p.cle} style={{ ...s.card, padding: 0, display: "flex", alignItems: "stretch", borderColor: choix?.cle === p.cle ? acc.border : T.border }}>
              <button type="button" onClick={() => choisir(p)} data-banque-piece
                style={{ flex: 1, minWidth: 0, background: "transparent", border: "none", borderRadius: RADIUS.lg, padding: "12px 14px", color: "inherit", textAlign: "left", fontFamily: "inherit", cursor: "pointer", display: "flex", gap: 10, alignItems: "center" }}>
                <div style={{ width: 30, height: 30, borderRadius: RADIUS.md, background: T.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <Icon as={ICONE_SORTE[p.sorte] || Receipt} size={15} color={T.textSub} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.fournisseur || "Fournisseur ?"}{p.numero ? ` · n° ${p.numero}` : ""}</div>
                  <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>
                    {LIBELLES_SORTES[p.sorte]} · {jourLisible(p.date)}
                    {` · ${statutPaiementPiece(p, liensParPiece?.get(p.cle) || [], null, {}, ctxPaiement).texte}`}
                    {raisons.length ? ` · ${raisons.join(", ")}` : ""}
                  </div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  {p.ttcCts != null
                    ? <div style={{ ...s.mono, fontWeight: 800, color: T.text }}>{eurosCts(p.ttcCts)}</div>
                    : <div style={{ fontSize: FONT.xs.size + 1, fontWeight: 700, color: SEMANTIC.warning.color }}><Icon as={CircleAlert} size={12} /> TTC inconnu</div>}
                  {rp.etat === ETATS_PIECE.PAYEE && <Badge variant="success">déjà payée</Badge>}
                </div>
              </button>
              {aUnDocument(p.document) ? (
                <button type="button" onClick={() => voirDocument(p, 0)} disabled={ouvertureDoc === `${p.cle}#0`} data-banque-apercu-document
                  aria-label={`Voir le document : ${libellePiece(p)}`} title={p.document.pages.length > 1 ? `Voir le document (page 1 sur ${p.document.pages.length})` : "Voir le document avant de lier"}
                  style={{ width: 44, flexShrink: 0, background: "transparent", border: "none", borderLeft: `1px solid ${T.border}`, color: acc.accent, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Icon as={ouvertureDoc === `${p.cle}#0` ? Loader2 : Eye} size={16} className={ouvertureDoc === `${p.cle}#0` ? "spin" : undefined} />
                </button>
              ) : (
                <span data-banque-apercu-aucun title={LIBELLE_AUCUN_DOCUMENT} aria-label={LIBELLE_AUCUN_DOCUMENT}
                  style={{ width: 44, flexShrink: 0, borderLeft: `1px solid ${T.border}`, color: T.textMuted, display: "flex", alignItems: "center", justifyContent: "center", opacity: 0.6 }}>
                  <Icon as={EyeOff} size={16} />
                </span>
              )}
              </div>
            ))}
            {resultats.length > visibles.length && (
              <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, padding: "4px 2px" }}>
                {resultats.length - visibles.length} autres pièces : précisez la recherche.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
