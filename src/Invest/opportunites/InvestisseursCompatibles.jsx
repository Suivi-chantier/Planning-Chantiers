// src/Invest/opportunites/InvestisseursCompatibles.jsx — section « Investisseurs
// compatibles » du détail d'une opportunité (tâche 16). Les règles sont dans
// compatibilite.mjs ; ici, l'affichage et les appels à la base. La recherche est
// lancée à la demande (elle lit tous les prospects et clients). « Proposer » crée
// l'intérêt (canal « Autre ») et écrit l'historique CRM, comme « Proposer une
// opportunité » de la fiche prospect ou client.
import React, { useState } from "react";
import { supabase } from "../../supabase";
import { aujourdhui } from "./detailOpportunite.js";
import { nomAffiche, peutProposer, LIBELLES_CRITERES } from "./compatibilite.js";
import { chercherCompatibles } from "./compatiblesSupabase.js";
import { proposerOpportunite } from "./carteCrmSupabase.js";

const ROUGE = "#dc2626", VERT = "#16a34a", ORANGE = "#d97706", GRIS = "#64748b";
const COULEUR_ETAT = { fort: VERT, moyen: ORANGE, faible: ROUGE, non_renseigne: GRIS, non_evaluable: GRIS };
const LIBELLE_ETAT = { fort: "Correspond", moyen: "Plutôt", faible: "Écart", non_renseigne: "Non renseigné", non_evaluable: "Non évaluable" };
const LIBELLE_NIVEAU = { fort: "Compatibilité forte", moyen: "Compatibilité moyenne", faible: "Compatibilité faible", indicatif: "Indicatif (un seul critère comparé)" };
const COULEUR_NIVEAU = { fort: VERT, moyen: ORANGE, faible: ROUGE, indicatif: GRIS };
const PAR_PAGE = 25;

export default function InvestisseursCompatibles({ T, opp, version, bien, profil, rafraichir, surProposition }) {
  const [etat, setEtat] = useState(null); // null = pas lancé
  const [occupe, setOccupe] = useState(false);
  const [propose, setPropose] = useState(null); // clé de la personne en cours de proposition
  const [info, setInfo] = useState("");
  const [erreur, setErreur] = useState("");
  const [ouverts, setOuverts] = useState(new Set());
  const [nb, setNb] = useState(PAR_PAGE);
  const auteur = profil?.email || profil?.nom || "Profero";

  const lancer = async () => {
    setOccupe(true); setErreur("");
    const r = await chercherCompatibles(supabase, { opportunite: opp, version, bien });
    setOccupe(false);
    if (!r.ok) { setErreur(`La recherche a échoué (${r.erreur}) : ce n'est pas « aucun investisseur compatible ».`); return; }
    setEtat(r); setNb(PAR_PAGE);
  };

  const proposer = async (r) => {
    const p = r.personne;
    setPropose(`${p.type}-${p.id}`); setErreur(""); setInfo("");
    const res = await proposerOpportunite(supabase, { opportunite: opp, personne: { type: p.type, id: p.id }, utilisateur: { id: profil?.id, nom: profil?.nom }, auteur, aujourdhui: aujourdhui() });
    setPropose(null);
    if (!res.ok) { setErreur(res.erreur); return; }
    setInfo(res.avertissement || `Opportunité proposée à ${nomAffiche(p)} (canal « Autre »).`);
    // La personne devient « déjà intéressée » : elle sort de la liste.
    setEtat((e) => (e ? { ...e, resultats: e.resultats.filter((x) => !(x.personne.type === p.type && x.personne.id === p.id)), dejaInteresses: e.dejaInteresses + 1 } : e));
    surProposition?.(); rafraichir?.();
  };

  const bascule = (cle) => setOuverts((s) => { const n = new Set(s); if (n.has(cle)) n.delete(cle); else n.add(cle); return n; });
  const cible = etat?.cible;
  const proposable = peutProposer(opp);
  return (
    <div data-section="compatibles" style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "14px 16px", marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <div style={{ fontSize: 14, fontWeight: 900, color: T.text }}>Investisseurs compatibles{etat ? ` · ${etat.resultats.length}` : ""}</div>
        <button className="inv-btn inv-btn-gold inv-btn-sm" disabled={occupe} onClick={lancer}>{occupe ? "Recherche…" : etat ? "Relancer la recherche" : "Chercher les investisseurs compatibles"}</button>
      </div>
      {!etat && !erreur && <div style={{ fontSize: 12.5, color: T.textMuted }}>Compare le budget, le financement, la zone, la stratégie et le type de bien des prospects et des clients actifs avec cette opportunité. Une information absente n'est jamais notée : elle est signalée « non renseigné ».</div>}
      {erreur && <div role="alert" style={{ fontSize: 12.5, color: ROUGE, marginBottom: 8 }}>{erreur}</div>}
      {info && <div role="status" style={{ fontSize: 12.5, color: VERT, marginBottom: 8 }}>{info}</div>}

      {etat && (
        <>
          <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 8 }}>
            {etat.lus.prospects} prospect{etat.lus.prospects > 1 ? "s" : ""} et {etat.lus.clients} client{etat.lus.clients > 1 ? "s" : ""} examinés ; {etat.ecartes} écarté{etat.ecartes > 1 ? "s" : ""} (supprimés, perdus, convertis, clients inactifs ou terminés) ; {etat.dejaInteresses} déjà intéressé{etat.dejaInteresses > 1 ? "s" : ""}, non listé{etat.dejaInteresses > 1 ? "s" : ""}.
            {cible && !cible.investissement && <b style={{ color: ORANGE }}> Investissement global à confirmer (version non validée) : budget et financement ne sont pas comparés.</b>}
          </div>
          {!proposable && <div style={{ fontSize: 12, color: ORANGE, marginBottom: 6 }}>« Proposer » est disponible une fois l'opportunité validée.</div>}
          {etat.resultats.length === 0 && <div style={{ fontSize: 13, color: T.textMuted }}>Aucun investisseur à proposer.</div>}
          {etat.resultats.slice(0, nb).map((r) => {
            const p = r.personne, cle = `${p.type}-${p.id}`, ouvert = ouverts.has(cle);
            return (
              <div key={cle} style={{ padding: "8px 0", borderBottom: `1px solid ${T.border}`, fontSize: 12.5 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                  <span style={{ color: T.text }}>
                    <b>{nomAffiche(p)}</b> · {p.type === "client" ? "client" : "prospect"}
                    {r.score === null
                      ? <span style={{ color: GRIS, fontWeight: 700 }}> · score impossible : aucune donnée comparable</span>
                      : <span style={{ color: COULEUR_NIVEAU[r.niveau], fontWeight: 800 }}> · {r.score} / 100 · {LIBELLE_NIVEAU[r.niveau]} <span style={{ fontWeight: 500, color: T.textMuted }}>({r.compares} critère{r.compares > 1 ? "s" : ""} sur {r.total} comparé{r.compares > 1 ? "s" : ""})</span></span>}
                  </span>
                  <span style={{ display: "flex", gap: 6 }}>
                    <button className="inv-btn inv-btn-out inv-btn-sm" type="button" aria-expanded={ouvert} onClick={() => bascule(cle)}>{ouvert ? "Masquer les raisons" : "Raisons"}</button>
                    <button className="inv-btn inv-btn-gold inv-btn-sm" type="button" disabled={propose !== null || !proposable} title={proposable ? "" : "Une opportunité se propose une fois validée"} onClick={() => proposer(r)}>{propose === cle ? "…" : "Proposer"}</button>
                  </span>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                  {r.criteres.map((c) => (
                    <span key={c.cle} title={c.texte} style={{ fontSize: 11, fontWeight: 700, color: COULEUR_ETAT[c.etat], border: `1px solid ${COULEUR_ETAT[c.etat]}55`, borderRadius: 999, padding: "1px 8px" }}>
                      {LIBELLES_CRITERES[c.cle]} : {LIBELLE_ETAT[c.etat]}
                    </span>
                  ))}
                </div>
                {ouvert && (
                  <ul style={{ margin: "6px 0 0", paddingLeft: 18, color: T.textSub }}>
                    {r.criteres.map((c) => <li key={c.cle}><b style={{ color: COULEUR_ETAT[c.etat] }}>{LIBELLES_CRITERES[c.cle]}</b> : {c.texte}</li>)}
                  </ul>
                )}
              </div>
            );
          })}
          {etat.resultats.length > nb && <button className="inv-btn inv-btn-out inv-btn-sm" style={{ marginTop: 8 }} onClick={() => setNb((n) => n + PAR_PAGE)}>Afficher la suite ({etat.resultats.length - nb} restants)</button>}
        </>
      )}
    </div>
  );
}
