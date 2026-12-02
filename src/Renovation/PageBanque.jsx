import React, { useState, useEffect, useMemo, useCallback } from "react";
import { FONT, RADIUS, SPACING, SEMANTIC, getBranchAccent } from "../constants";
import { Icon } from "../ui";
import { Landmark, Loader2, RefreshCw, AlertTriangle, Paperclip } from "lucide-react";
import { chargerBanque } from "./banqueDonnees";
import { appelerFonction } from "./ProfilNotifications";
import {
  enteteCompte, filtrerMouvements, totauxSelection, comptesNonCouverts, etatJustificatif, libelleCategorie,
  periodeParDefaut, messageSynchro, dateMouvement, montantCts, euros, dateHeureLisible, jourParis,
  ETATS_SYNCHRO, ETATS_JUSTIFICATIF, MENTION_LIAISON, TAILLE_PAGE,
} from "./banquePage.js";

// « Banque » (projet banque-et-factures, tâche 4) — administrateurs seulement
// (décision de François du 02/12/2026). Comptes Qonto et Crédit Agricole relié
// à Qonto, état de leur synchronisation, mouvements filtrables, état du
// justificatif. Lecture : banqueDonnees.js ; règles : banquePage.mjs (module pur).
// Le bouton « Synchroniser maintenant » appelle la fonction serveur
// qonto-synchro avec la session (elle refuse tout appelant qui n'est pas admin actif).
// Lecture seule : aucun paiement, aucun virement, aucune écriture depuis ici.

const dateFR = (iso) => { const j = jourParis(iso); return j ? `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}` : "date inconnue"; };
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

export default function PageBanque({ T, branch = "renovation" }) {
  const acc = getBranchAccent(branch);
  const [loading, setLoading] = useState(true);
  const [donnees, setDonnees] = useState(null);
  const [erreur, setErreur] = useState(null);
  const [essai, setEssai] = useState(0);
  const [maintenant, setMaintenant] = useState(() => new Date().toISOString());
  const aujourdhui = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  const defaut = periodeParDefaut(aujourdhui);
  const [filtres, setFiltres] = useState({ du: defaut.du, au: defaut.au, compteId: "all", sens: "all", texte: "", montantMin: "", montantMax: "" });
  const [nbVisibles, setNbVisibles] = useState(TAILLE_PAGE);
  const [synchro, setSynchro] = useState({ enCours: false, message: null, ok: true });

  const charger = useCallback(async () => {
    setLoading(true); setErreur(null);
    let d;
    try { d = await chargerBanque(); } catch (e) { d = { erreur: e?.message || String(e) }; }
    if (d?.erreur) { setDonnees(null); setErreur(d.erreur); } else setDonnees(d);
    setMaintenant(new Date().toISOString());
    setLoading(false);
  }, []);

  useEffect(() => { charger(); }, [charger, essai]);
  // L'état « à jour (il y a X min) » vieillit : on rafraîchit l'heure chaque minute.
  useEffect(() => {
    const t = setInterval(() => setMaintenant(new Date().toISOString()), 60_000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { setNbVisibles(TAILLE_PAGE); }, [filtres]);

  const comptes = useMemo(() => (donnees ? donnees.comptes.map((c) => enteteCompte(c, maintenant)) : []), [donnees, maintenant]);
  const nomCompte = useMemo(() => Object.fromEntries((donnees?.comptes || []).map((c) => [c.id, c.nom])), [donnees]);
  const selection = useMemo(() => (donnees ? filtrerMouvements(donnees.mouvements, filtres) : []), [donnees, filtres]);
  const totaux = useMemo(() => totauxSelection(selection), [selection]);
  const nonCouverts = useMemo(() => (donnees ? comptesNonCouverts(donnees.comptes, filtres, maintenant) : []), [donnees, filtres, maintenant]);

  const synchroniser = async () => {
    setSynchro({ enCours: true, message: null, ok: true });
    let msg;
    try {
      const rep = await appelerFonction("qonto-synchro", { body: { action: "synchroniser" } });
      msg = messageSynchro(rep);
    } catch (e) {
      msg = { ok: false, texte: `Synchronisation impossible : ${e?.message || "erreur inconnue"}.` };
    }
    setSynchro({ enCours: false, message: msg.texte, ok: msg.ok });
    await charger();
  };

  const page = {
    flex: 1, minHeight: 0, overflowY: "auto", background: T.bg, color: T.text,
    fontFamily: "inherit", padding: SPACING.lg, paddingBottom: 96, maxWidth: 1100, margin: "0 auto", boxSizing: "border-box",
  };
  const card = { background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.lg, marginBottom: SPACING.sm };
  const labelStyle = { display: "block", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub, marginBottom: 6 };
  const inputStyle = { width: "100%", boxSizing: "border-box", padding: "9px 10px", background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, color: T.text, fontSize: 14, fontFamily: "inherit", outline: "none" };
  const bouton = {
    display: "inline-flex", alignItems: "center", gap: 6, background: "transparent", border: `1px solid ${T.border}`, borderRadius: RADIUS.md,
    padding: "8px 14px", color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer",
  };
  const mono = { fontFamily: "'DM Mono', monospace", whiteSpace: "nowrap" };
  const danger = SEMANTIC.danger, success = SEMANTIC.success, warning = SEMANTIC.warning;
  const setF = (k) => (e) => setFiltres((f) => ({ ...f, [k]: e.target.value }));

  const entete = (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: SPACING.lg, flexWrap: "wrap" }}>
      <div style={{ width: 36, height: 36, borderRadius: RADIUS.md, background: acc.bg10, color: acc.accent, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Icon as={Landmark} size={20} strokeWidth={2} />
      </div>
      <div style={{ flex: 1, minWidth: 200 }}>
        <h1 style={{ margin: 0, fontSize: FONT.xl.size, fontWeight: 800, color: T.text }}>Banque</h1>
        <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted }}>
          Mouvements des comptes Qonto et du Crédit Agricole relié à Qonto, mis à jour toutes les 15 minutes. Lecture seule : aucun paiement ni virement possible.
        </div>
      </div>
      <button data-banque-synchroniser onClick={synchroniser} disabled={synchro.enCours} style={{ ...bouton, opacity: synchro.enCours ? 0.6 : 1, cursor: synchro.enCours ? "wait" : "pointer" }}>
        <Icon as={RefreshCw} size={14} className={synchro.enCours ? "spin" : undefined} />
        {synchro.enCours ? "Synchronisation…" : "Synchroniser maintenant"}
      </button>
    </div>
  );
  const styleSpin = <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>;
  const bandeauSynchro = synchro.message && (
    <div role="status" data-banque-synchro-message style={{ ...card, padding: "10px 14px", fontSize: FONT.sm.size, color: synchro.ok ? T.text : danger.color, borderColor: synchro.ok ? T.border : danger.border }}>
      {synchro.message}
    </div>
  );

  if (!loading && erreur) {
    return (
      <div style={page}>
        {entete}
        {bandeauSynchro}
        <div role="alert" data-banque-erreur style={{ ...card, padding: "18px 20px", borderColor: danger.border }}>
          <div style={{ fontWeight: 800, color: danger.color, marginBottom: 6 }}>Les comptes et mouvements bancaires n'ont pas pu être lus.</div>
          <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginBottom: 12 }}>
            Rien n'est affiché tant que la lecture n'a pas réussi, pour ne pas laisser croire qu'il n'y a eu aucun mouvement. Détail : {erreur}
          </div>
          <button onClick={() => setEssai((n) => n + 1)} style={bouton}>Réessayer</button>
        </div>
        {styleSpin}
      </div>
    );
  }

  if (loading && !donnees) {
    return (
      <div style={page}>
        {entete}
        <div style={{ textAlign: "center", padding: 40, color: T.textSub }}><Icon as={Loader2} size={24} className="spin" /> Chargement…</div>
        {styleSpin}
      </div>
    );
  }

  const couleurSynchro = (s) => (s.etat === ETATS_SYNCHRO.A_JOUR ? success : danger);
  const visibles = selection.slice(0, nbVisibles);

  return (
    <div style={page}>
      {entete}
      {bandeauSynchro}

      {/* ── Comptes ───────────────────────────────────────────────────────── */}
      {comptes.length === 0 ? (
        <div role="alert" data-banque-aucun-compte style={{ ...card, padding: "16px 18px", borderColor: warning.border }}>
          <div style={{ fontWeight: 800, color: warning.color, marginBottom: 4 }}>Aucun compte bancaire lisible.</div>
          <div style={{ fontSize: FONT.sm.size, color: T.textSub }}>
            Soit la synchronisation n'a encore rien importé, soit votre compte utilisateur n'a pas le droit de lire la banque (administrateurs actifs seulement). Ce n'est pas une absence de mouvement.
          </div>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: SPACING.sm, marginBottom: SPACING.md }}>
          {comptes.map((c) => {
            const col = couleurSynchro(c.synchro);
            return (
              <div key={c.id} data-banque-compte data-etat-synchro={c.synchro.etat} style={{ ...card, marginBottom: 0, padding: "12px 14px", borderColor: c.synchro.etat === ETATS_SYNCHRO.A_JOUR ? T.border : danger.border }}>
                <div style={{ fontSize: FONT.md.size, fontWeight: 800, color: T.text, overflowWrap: "anywhere" }}>{c.nom}</div>
                <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub }}>
                  {c.banque} · <span style={mono}>{c.iban}</span>{c.cloture ? " · compte clôturé" : ""}
                </div>
                <div style={{ marginTop: 6, fontSize: FONT.lg.size, fontWeight: 800, ...mono, color: c.solde == null ? warning.color : T.text }}>
                  {c.solde == null ? "solde non fourni" : euros(Math.round(c.solde * 100))}
                </div>
                <div style={{ fontSize: FONT.xs.size, color: T.textMuted }}>{c.solde == null ? "" : `solde au ${dateHeureLisible(c.soldeLe)}`}</div>
                <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, fontWeight: 700, color: col.color, display: "flex", gap: 4, alignItems: "flex-start" }}>
                  {c.synchro.etat !== ETATS_SYNCHRO.A_JOUR && <Icon as={AlertTriangle} size={13} style={{ flexShrink: 0, marginTop: 1 }} />}
                  <span>{c.synchro.texte}</span>
                </div>
                {c.synchro.raison && <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 2 }}>{c.synchro.raison}</div>}
              </div>
            );
          })}
        </div>
      )}

      {/* ── Filtres ───────────────────────────────────────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: SPACING.sm, marginBottom: SPACING.sm }}>
        <div><label style={labelStyle}>Du</label><input type="date" value={filtres.du} onChange={setF("du")} style={inputStyle} /></div>
        <div><label style={labelStyle}>Au</label><input type="date" value={filtres.au} onChange={setF("au")} style={inputStyle} /></div>
        <div>
          <label style={labelStyle}>Compte</label>
          <select value={filtres.compteId} onChange={setF("compteId")} style={inputStyle}>
            <option value="all">Tous les comptes</option>
            {comptes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
        </div>
        <div>
          <label style={labelStyle}>Sens</label>
          <select value={filtres.sens} onChange={setF("sens")} style={inputStyle}>
            <option value="all">Débits et crédits</option>
            <option value="debit">Débits</option>
            <option value="credit">Crédits</option>
          </select>
        </div>
        <div><label style={labelStyle}>Montant min. (€)</label><input inputMode="decimal" value={filtres.montantMin} onChange={setF("montantMin")} placeholder="ex. 100" style={inputStyle} /></div>
        <div><label style={labelStyle}>Montant max. (€)</label><input inputMode="decimal" value={filtres.montantMax} onChange={setF("montantMax")} placeholder="ex. 5000" style={inputStyle} /></div>
      </div>
      <div style={{ display: "flex", gap: SPACING.sm, marginBottom: SPACING.md, flexWrap: "wrap", alignItems: "flex-end" }}>
        <div style={{ flex: "1 1 260px" }}>
          <label style={labelStyle}>Recherche</label>
          <input value={filtres.texte} onChange={setF("texte")} placeholder="Contrepartie, libellé, référence, catégorie…" style={inputStyle} />
        </div>
        <button onClick={() => setFiltres({ du: defaut.du, au: defaut.au, compteId: "all", sens: "all", texte: "", montantMin: "", montantMax: "" })} style={bouton}>Mois en cours</button>
        <button onClick={() => setFiltres((f) => ({ ...f, du: "", au: "" }))} style={bouton}>Toute la période</button>
      </div>

      {/* ── Totaux de la sélection ────────────────────────────────────────── */}
      <div data-banque-totaux style={{ display: "flex", gap: SPACING.sm, marginBottom: SPACING.md, flexWrap: "wrap" }}>
        <div style={{ ...card, flex: 1, minWidth: 150, marginBottom: 0, padding: "10px 14px" }}>
          <div style={labelStyle}>Débits</div>
          <div style={{ fontSize: FONT.lg.size, fontWeight: 800, ...mono, color: danger.color }}>− {euros(totaux.debitsCts)}</div>
          <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>{pluriel(totaux.nbDebits, "mouvement")}, dont {totaux.nbAJustifier} à justifier</div>
        </div>
        <div style={{ ...card, flex: 1, minWidth: 150, marginBottom: 0, padding: "10px 14px" }}>
          <div style={labelStyle}>Crédits</div>
          <div style={{ fontSize: FONT.lg.size, fontWeight: 800, ...mono, color: success.color }}>+ {euros(totaux.creditsCts)}</div>
          <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>{pluriel(totaux.nbCredits, "mouvement")}</div>
        </div>
        <div style={{ ...card, flex: 1, minWidth: 150, marginBottom: 0, padding: "10px 14px" }}>
          <div style={labelStyle}>Solde de la sélection</div>
          <div style={{ fontSize: FONT.lg.size, fontWeight: 800, ...mono, color: T.text }}>{totaux.soldeCts < 0 ? "− " : ""}{euros(Math.abs(totaux.soldeCts))}</div>
          <div style={{ fontSize: FONT.xs.size, color: T.textSub }}>crédits − débits</div>
        </div>
      </div>

      {nonCouverts.length > 0 && (
        <div role="alert" data-banque-non-couverts style={{ ...card, padding: "10px 14px", borderColor: danger.border, fontSize: FONT.sm.size }}>
          <div style={{ fontWeight: 800, color: danger.color, marginBottom: 4 }}>
            <Icon as={AlertTriangle} size={13} style={{ marginRight: 4, verticalAlign: -2 }} />
            Des mouvements peuvent manquer sur cette période :
          </div>
          {nonCouverts.map((c) => (
            <div key={c.id} style={{ color: T.textSub }}>{c.nom} — {c.texte}. {c.raison}</div>
          ))}
        </div>
      )}

      <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted, marginBottom: SPACING.sm }}>
        Justificatifs : « à justifier » pour chaque débit, « — » pour les crédits. {MENTION_LIAISON}
      </div>

      {/* ── Mouvements ────────────────────────────────────────────────────── */}
      {selection.length === 0 ? (
        <div data-banque-selection-vide style={{ ...card, textAlign: "center", color: T.textSub, padding: 30 }}>
          {donnees.mouvements.length === 0
            ? "Aucun mouvement importé pour l'instant (voir l'état de chaque compte ci-dessus)."
            : "Aucun mouvement ne correspond à ces filtres."}
        </div>
      ) : (
        <div style={{ ...card, padding: 0, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: FONT.sm.size }}>
            <thead>
              <tr style={{ textAlign: "left", color: T.textSub }}>
                {["Date", "Compte", "Contrepartie / libellé", "Catégorie Qonto", "Justificatif", "Montant"].map((h, i) => (
                  <th key={h} style={{ padding: "10px 12px", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", borderBottom: `1px solid ${T.border}`, textAlign: i === 5 ? "right" : "left", whiteSpace: "nowrap" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibles.map((m) => {
                const j = etatJustificatif(m);
                const cts = montantCts(m);
                const libelleDifferent = m.libelle && m.libelle !== m.contrepartie;
                return (
                  <tr key={m.id} data-banque-mouvement style={{ borderBottom: `1px solid ${T.border}` }}>
                    <td style={{ padding: "8px 12px", whiteSpace: "nowrap", color: T.text }}>{dateFR(dateMouvement(m))}</td>
                    <td style={{ padding: "8px 12px", color: T.textSub, maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nomCompte[m.compte_id] || "compte inconnu"}</td>
                    <td style={{ padding: "8px 12px", color: T.text, minWidth: 200 }}>
                      <div style={{ fontWeight: 700 }}>{m.contrepartie || m.libelle || "sans libellé"}</div>
                      {(libelleDifferent || m.reference) && (
                        <div style={{ fontSize: FONT.xs.size, color: T.textMuted }}>{[libelleDifferent ? m.libelle : null, m.reference].filter(Boolean).join(" · ")}</div>
                      )}
                    </td>
                    <td style={{ padding: "8px 12px", color: T.textSub, whiteSpace: "nowrap" }}>{libelleCategorie(m.categorie_qonto)}</td>
                    <td data-etat-justificatif={j.etat} style={{ padding: "8px 12px", whiteSpace: "nowrap", color: j.etat === ETATS_JUSTIFICATIF.A_JUSTIFIER ? warning.color : T.textSub, fontWeight: j.etat === ETATS_JUSTIFICATIF.A_JUSTIFIER ? 700 : 500 }}>
                      {j.etat === ETATS_JUSTIFICATIF.DANS_QONTO && <Icon as={Paperclip} size={12} style={{ marginRight: 4, verticalAlign: -1 }} />}
                      {j.texte}
                    </td>
                    <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 800, ...mono, color: m.sens === "debit" ? danger.color : success.color }}>
                      {m.sens === "debit" ? "− " : "+ "}{euros(Math.abs(cts))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div style={{ padding: "10px 12px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: FONT.xs.size + 1, color: T.textSub }}>
            <span>{visibles.length} affiché{visibles.length > 1 ? "s" : ""} sur {pluriel(selection.length, "mouvement")}</span>
            {visibles.length < selection.length && (
              <button onClick={() => setNbVisibles((n) => n + TAILLE_PAGE)} style={bouton}>Afficher les {Math.min(TAILLE_PAGE, selection.length - visibles.length)} suivants</button>
            )}
          </div>
        </div>
      )}
      {styleSpin}
    </div>
  );
}
