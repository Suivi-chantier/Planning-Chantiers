// src/Invest/opportunites/CarteOpportunitesCrm.jsx — carte « Opportunités » des
// fiches prospect et client (tâche 15) : les intérêts de la personne (référence,
// ville, stratégie, statut commercial, prochaine action), modification du statut
// et de la prochaine action (même logique et même historique que la section
// « Investisseurs intéressés » de l'opportunité), « Proposer une opportunité »,
// lien vers l'opportunité. Règles dans carteCrm.mjs et interets.mjs.
import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../../supabase";
import { aujourdhui } from "./detailOpportunite.js";
import DetailOpportunite from "./DetailOpportunite";
import { LigneInteret } from "./InteressesOpportunite.jsx";
import { modifierInteret } from "./interetsSupabase.js";
import { chargerCarte, chargerProposables, proposerOpportunite, rattacherInteretsAuClient } from "./carteCrmSupabase.js";
import { messageRattachement } from "./carteCrm.js";

const ROUGE = "#dc2626", VERT = "#16a34a";

/**
 * `personne` = { type: "prospect" | "client", id }. `clientConvertiId` : pour un
 * prospect déjà converti, l'identifiant de son client (permet de rattacher des
 * intérêts restés sur la fiche prospect). `onChange` : à appeler quand
 * l'historique CRM de la personne a changé (la fiche le relit).
 */
export default function CarteOpportunitesCrm({ T, personne, profil, clientConvertiId = null, onChange }) {
  const [etat, setEtat] = useState(null); // null = chargement
  const [utilisateurs, setUtilisateurs] = useState(new Map());
  const [ouvert, setOuvert] = useState(false);
  const [proposables, setProposables] = useState(null);
  const [choix, setChoix] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [raisons, setRaisons] = useState([]);
  const [info, setInfo] = useState("");
  const [detail, setDetail] = useState(null);
  const auteur = profil?.email || profil?.nom || "Profero";

  const charger = useCallback(async () => {
    const [c, u] = await Promise.all([chargerCarte(supabase, personne), supabase.from("utilisateurs").select("id,nom,email")]);
    setEtat(c); setUtilisateurs(new Map((u.data || []).map((x) => [x.id, x.nom || x.email || ""])));
  }, [personne.type, personne.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setEtat(null); setOuvert(false); setInfo(""); setRaisons([]); charger(); }, [charger]);

  const champ = { width: "100%", padding: "8px 10px", borderRadius: 8, border: `1px solid ${T.border}`, background: T.input, color: T.text, fontSize: 13, boxSizing: "border-box" };
  const nomDe = (id) => utilisateurs.get(id) || "";

  const ouvrirProposition = async () => {
    if (ouvert) { setOuvert(false); return; }
    setOuvert(true); setProposables(null); setChoix(""); setRaisons([]);
    const r = await chargerProposables(supabase, etat?.interets || []);
    if (!r.ok) { setRaisons([`Les opportunités à proposer sont illisibles : ${r.erreur}.`]); setProposables([]); return; }
    setProposables(r.proposables);
  };

  const proposer = async () => {
    const opp = (proposables || []).find((o) => o.id === choix);
    if (!opp) { setRaisons(["Choisissez une opportunité."]); return; }
    setOccupe(true); setRaisons([]); setInfo("");
    const r = await proposerOpportunite(supabase, { opportunite: opp, personne, utilisateur: { id: profil?.id, nom: profil?.nom }, auteur, aujourdhui: aujourdhui() });
    setOccupe(false);
    if (!r.ok) { setRaisons([r.erreur]); return; }
    setOuvert(false); setInfo(r.avertissement || `Opportunité ${opp.reference} proposée (canal « Autre »).`);
    await charger(); onChange?.();
  };

  const modifier = async (ligne, patch) => {
    setOccupe(true); setInfo("");
    const r = await modifierInteret(supabase, { opportunite: { id: ligne.opportuniteId, reference: ligne.reference }, interet: ligne.interet, patch, auteur });
    setOccupe(false);
    if (!r.ok) { setRaisons([r.erreur]); return; }
    setRaisons([]); if (r.avertissement) setInfo(r.avertissement);
    await charger(); onChange?.();
  };

  const rattacher = async () => {
    setOccupe(true); setInfo("");
    const r = await rattacherInteretsAuClient(supabase, { prospectId: personne.id, clientId: clientConvertiId, auteur });
    setOccupe(false);
    setInfo(messageRattachement(r) || "Rien à rattacher.");
    await charger(); onChange?.();
  };

  const lignes = etat?.lignes || [];
  const reste = personne.type === "prospect" && clientConvertiId && lignes.length > 0;
  return (
    <div data-section="carte-opportunites">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 800, color: T.text }}>{etat?.ok ? `${lignes.length} opportunité${lignes.length > 1 ? "s" : ""}` : "Opportunités"}</div>
        <button className="inv-btn inv-btn-gold inv-btn-sm" type="button" disabled={occupe || !etat?.ok} onClick={ouvrirProposition}>{ouvert ? "Annuler" : "Proposer une opportunité"}</button>
      </div>
      {etat === null && <div style={{ fontSize: 12.5, color: T.textMuted }}>Chargement…</div>}
      {etat && etat.ok === false && <div role="alert" style={{ fontSize: 12.5, color: ROUGE }}>Liste illisible : {etat.erreur}. Le nombre d'opportunités n'est pas fiable.</div>}
      {info && <div role="status" style={{ fontSize: 12.5, color: VERT, marginBottom: 8 }}>{info}</div>}
      {raisons.length > 0 && <div style={{ fontSize: 12.5, color: ROUGE, marginBottom: 8 }}>{raisons.join(" ")}</div>}

      {ouvert && (
        <div style={{ border: `1px solid ${T.border}`, borderRadius: 10, padding: 10, marginBottom: 10 }}>
          {proposables === null && <div style={{ fontSize: 12.5, color: T.textMuted }}>Chargement des opportunités en commercialisation…</div>}
          {proposables && proposables.length === 0 && <div style={{ fontSize: 12.5, color: T.textMuted }}>Aucune opportunité en commercialisation à proposer (celles déjà proposées à cette personne ne sont pas listées).</div>}
          {proposables && proposables.length > 0 && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <select className="inv-inp" aria-label="Opportunité à proposer" style={{ ...champ, flex: "1 1 240px", width: "auto" }} value={choix} onChange={(e) => setChoix(e.target.value)}>
                <option value="">Choisir une opportunité…</option>
                {proposables.map((o) => <option key={o.id} value={o.id}>{o.reference}{o.ville ? ` · ${o.ville}` : ""}</option>)}
              </select>
              <button className="inv-btn inv-btn-gold inv-btn-sm" type="button" disabled={occupe || !choix} onClick={proposer}>Proposer</button>
            </div>
          )}
        </div>
      )}

      {reste && (
        <div style={{ fontSize: 12.5, color: T.textSub, marginBottom: 8 }}>
          Ce prospect est converti en client, mais ces intérêts sont restés sur sa fiche prospect.{" "}
          <button className="inv-btn inv-btn-out inv-btn-sm" type="button" disabled={occupe} onClick={rattacher}>Rattacher au client</button>
        </div>
      )}

      {etat?.ok && lignes.length === 0 && <div style={{ fontSize: 12.5, color: T.textMuted }}>Aucune opportunité pour cette personne.</div>}
      {lignes.map((l) => (
        <div key={l.interet.id}>
          <LigneInteret T={T} i={l.interet} nomDe={nomDe} occupe={occupe} champ={champ} modifier={(_i, patch) => modifier(l, patch)}
            titre={<><button type="button" onClick={() => setDetail(l.opportuniteId)} style={{ background: "none", border: 0, padding: 0, cursor: "pointer", fontWeight: 800, color: T.accent, fontSize: "inherit" }} title="Ouvrir l'opportunité">{l.reference}</button>
              {` · ${l.ville || "ville non renseignée"} · ${l.strategie || "—"}`}</>} />
        </div>
      ))}
      {detail && <DetailOpportunite id={detail} profil={profil} T={T} onClose={() => setDetail(null)} onChange={charger} onOuvrirSimulateur={null} />}
    </div>
  );
}
