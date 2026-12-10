// src/Invest/opportunites/EnvoiClientOpportunite.jsx — section « Envoyer au client » du détail d'une opportunité
// (tâche 9 du projet portail-client-invest) : choix du client, confirmation, liste des envois, retrait.
// Règles dans envoiClient.mjs ; accès base dans envoiClientSupabase.js. La base vérifie elle-même la version
// validée et les droits : le contrôle affiché ici ne fait que prévenir. Aucun e-mail n'est envoyé.
import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../../supabase";
import { controlerEnvoi, messageErreurEnvoi, baseNonAJour, confirmationEnvoi, envoisAffiches, clientsDisponibles, nomClient, TEXTES_ENVOI } from "./envoiClient.js";
import { chargerEnvois, chargerClientsAvecAcces, envoyerAuClient, retirerEnvoi, chargerMemorandumFige, figerMemorandum } from "./envoiClientSupabase.js";
import { memorandumAFiger, memorandumBaseNonAJour, TEXTES_MEMO_ENVOI } from "./memorandumClient.js";
import { aujourdhui } from "./detailOpportunite.js";
import LigneReponseClient from "./LigneReponseClient.jsx";

const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—");
const heureFr = (iso) => (iso ? `${dateFr(iso)} ${new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}` : "—");

/** Affichage seul (sans base) : utilisé par la section et par le contrôle de rendu. */
// memo (tâche 9b) : "inconnu" | "fige" | "absent" | "indisponible" — mémorandum de la version en cours pour le client.
export function EnvoiClientVue({ T, etat, garde, clients, envois, choix, setChoix, occupe, erreur, info, onEnvoyer, onRetirer, memo = "inconnu", onTransmettre }) {
  const indisponible = etat === "indisponible";
  const lignes = envoisAffiches(envois, clients.tous);
  const bruts = new Map((envois || []).map((x) => [x.id, x]));
  const possibles = clientsDisponibles(clients.avecAcces, envois);
  const desactive = indisponible || occupe || !garde.ok || !choix;
  return (
    <div data-section="Envoyer au client" style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "14px 16px", marginBottom: 14 }}>
      <div style={{ fontSize: 14, fontWeight: 800, color: T.text, marginBottom: 8 }}>{TEXTES_ENVOI.titre}</div>
      <div style={{ fontSize: 12.5, color: T.textMuted, lineHeight: 1.45 }}>{TEXTES_ENVOI.intro}</div>
      {indisponible && <div data-envoi="indisponible" style={{ marginTop: 8, fontSize: 12.5, color: "#d97706" }}>{TEXTES_ENVOI.indisponible}</div>}
      {etat === "erreur" && <div data-envoi="erreur" style={{ marginTop: 8, fontSize: 12.5, color: "#dc2626" }}>{TEXTES_ENVOI.lecture}</div>}
      {!indisponible && !garde.ok && <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: 12.5, color: "#d97706" }}>{garde.raisons.map((r) => <li key={r}>{r}</li>)}</ul>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-end", marginTop: 10 }}>
        <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11, fontWeight: 700, color: T.textMuted }}>
          {TEXTES_ENVOI.choix}
          <select className="inv-sel" value={choix} disabled={indisponible || occupe || !garde.ok} onChange={(e) => setChoix(e.target.value)} style={{ minWidth: 220 }}>
            <option value="">{TEXTES_ENVOI.choisir}</option>
            {possibles.map((c) => <option key={c.id} value={c.id}>{nomClient(c)}</option>)}
          </select>
        </label>
        <button className="inv-btn" disabled={desactive} onClick={onEnvoyer}>{occupe ? TEXTES_ENVOI.envoi : TEXTES_ENVOI.bouton}</button>
      </div>
      {!indisponible && <div style={{ marginTop: 6, fontSize: 12, color: T.textMuted }}>{TEXTES_ENVOI.accesClient}</div>}
      {erreur && <div role="alert" style={{ marginTop: 8, fontSize: 12.5, color: "#dc2626" }}>{erreur}</div>}
      {info && <div style={{ marginTop: 8, fontSize: 12.5, color: "#16a34a" }}>{info}</div>}
      {!indisponible && etat === "pret" && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 700, color: T.textMuted, marginBottom: 4 }}>{TEXTES_ENVOI.envoyes}</div>
          {lignes.length === 0 && <div style={{ fontSize: 12.5, color: T.textMuted }}>{TEXTES_ENVOI.aucun}</div>}
          {lignes.map((l) => (
            <div key={l.id} data-envoi-ligne={l.actif ? "actif" : "retire"} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderBottom: `1px solid ${T.border}`, fontSize: 12.5 }}>
              <span style={{ color: l.actif ? T.text : T.textMuted }}>
                <b>{l.client}</b> — envoyée le {dateFr(l.envoyeLe)}
                {"etat_reponse" in (bruts.get(l.id) || {}) ? (l.actif ? "" : ` · retirée le ${dateFr(l.retireLe)}`)
                  : l.actif ? ` · réponse attendue avant le ${heureFr(l.repondreAvant)}` : ` · retirée le ${dateFr(l.retireLe)}`}
                {"etat_reponse" in (bruts.get(l.id) || {}) && <LigneReponseClient T={T} envoi={bruts.get(l.id)} />}
              </span>
              {l.actif && <button className="inv-btn inv-btn-out" style={{ padding: "3px 10px", fontSize: 12 }} disabled={occupe} onClick={() => onRetirer(l)}>{TEXTES_ENVOI.retirer}</button>}
            </div>))}
          {memo === "fige" && <div data-memo="fige" style={{ marginTop: 6, fontSize: 12, color: T.textMuted }}>Mémorandum : {TEXTES_MEMO_ENVOI.transmis} avec cette version.</div>}
          {memo === "indisponible" && <div data-memo="indisponible" style={{ marginTop: 6, fontSize: 12, color: "#d97706" }}>{TEXTES_MEMO_ENVOI.indisponible}</div>}
          {memo === "absent" && lignes.some((l) => l.actif) && typeof onTransmettre === "function" && (
            <div data-memo="absent" style={{ marginTop: 6, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12, color: T.textMuted }}>
              Mémorandum : {TEXTES_MEMO_ENVOI.nonTransmis}.
              <button className="inv-btn inv-btn-out" style={{ padding: "3px 10px", fontSize: 12 }} disabled={occupe} onClick={onTransmettre}>{TEXTES_MEMO_ENVOI.transmettre}</button>
            </div>)}
        </div>
      )}
    </div>
  );
}

export default function EnvoiClientOpportunite({ T, opp, courante, bien = null, rafraichir, version: cle }) {
  const [etat, setEtat] = useState("chargement"); // chargement | pret | indisponible | erreur
  const [envois, setEnvois] = useState([]);
  const [clients, setClients] = useState({ tous: [], avecAcces: [] });
  const [choix, setChoix] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");
  const [info, setInfo] = useState("");
  const [memo, setMemo] = useState("inconnu");

  const charger = useCallback(async () => {
    const [e, c] = await Promise.all([chargerEnvois(supabase, opp.id), chargerClientsAvecAcces(supabase)]);
    if (!e.ok) { setEtat(baseNonAJour(e.erreur) ? "indisponible" : "erreur"); return; }
    // Noms des clients déjà destinataires (même sans accès actif aujourd'hui).
    const manquants = [...new Set(e.envois.map((x) => x.client_id))].filter((id) => !(c.clients || []).some((x) => x.id === id));
    let autres = [];
    if (manquants.length) {
      const r = await supabase.from("invest_clients").select("id,prenom,nom").in("id", manquants);
      autres = r.error ? [] : r.data || [];
    }
    setEnvois(e.envois);
    setClients({ tous: [...(c.clients || []), ...autres], avecAcces: c.clients || [] });
    if (!c.ok) setErreur(messageErreurEnvoi(c.erreur));
    setEtat("pret");
    if (courante?.id) {
      const m = await chargerMemorandumFige(supabase, courante.id);
      setMemo(m.ok ? (m.fige ? "fige" : "absent") : memorandumBaseNonAJour(m.erreur) ? "indisponible" : "inconnu");
    }
  }, [opp.id, courante?.id]);

  // Fige le mémorandum présentable de la version (une fois par version ; la base vérifie chaque ligne).
  const transmettreMemorandum = async () => {
    const prep = memorandumAFiger({ opportunite: opp, version: courante, bien });
    if (!prep.ok) return { ok: false, texte: prep.raison };
    const r = await figerMemorandum(supabase, courante.id, prep.contenu);
    if (r.ok) { setMemo("fige"); return { ok: true, texte: TEXTES_MEMO_ENVOI.transmis }; }
    if (memorandumBaseNonAJour(r.erreur)) { setMemo("indisponible"); return { ok: false, texte: TEXTES_MEMO_ENVOI.nonTransmis }; }
    return { ok: false, texte: `${TEXTES_MEMO_ENVOI.nonTransmis} (${r.erreur?.message || "refus de la base"})` };
  };
  useEffect(() => { charger(); }, [charger, cle]);

  const garde = controlerEnvoi({ opportunite: opp, version: courante, aujourdhui: aujourdhui() });

  const envoyer = async () => {
    const client = clients.avecAcces.find((c) => c.id === choix);
    if (!client || !garde.ok) return;
    if (!window.confirm(confirmationEnvoi({ client, version: courante }))) return;
    setOccupe(true); setErreur(""); setInfo("");
    const r = await envoyerAuClient(supabase, courante.id, client.id);
    setOccupe(false);
    if (!r.ok) { setErreur(messageErreurEnvoi(r.erreur)); if (baseNonAJour(r.erreur)) setEtat("indisponible"); return; }
    const m = await transmettreMemorandum();
    setChoix(""); setInfo(`Proposition envoyée à ${nomClient(client)} : elle apparaît dans son espace client (${m.texte}).`);
    await charger(); rafraichir?.();
  };

  const retirer = async (ligne) => {
    if (!window.confirm(`Retirer la proposition envoyée à ${ligne.client} ? Elle disparaîtra de son espace client.`)) return;
    setOccupe(true); setErreur(""); setInfo("");
    const r = await retirerEnvoi(supabase, ligne.id);
    setOccupe(false);
    if (!r.ok) { setErreur(messageErreurEnvoi(r.erreur)); return; }
    setInfo("Proposition retirée de l'espace client.");
    await charger(); rafraichir?.();
  };

  const transmettre = async () => {
    setOccupe(true); setErreur(""); setInfo("");
    const m = await transmettreMemorandum();
    setOccupe(false);
    if (m.ok) setInfo(`Mémorandum : ${m.texte}.`); else setErreur(m.texte);
  };

  return <EnvoiClientVue T={T} etat={etat} garde={garde} clients={clients} envois={envois} choix={choix} setChoix={setChoix}
    occupe={occupe} erreur={erreur} info={info} onEnvoyer={envoyer} onRetirer={retirer} memo={memo} onTransmettre={transmettre} />;
}
