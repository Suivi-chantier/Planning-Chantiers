// ─────────────────────────────────────────────────────────────────────────────
// Fiche client CRM Invest — bloc « Rénovation » (projet Passerelles Invest ↔
// Rénovation, lot 1). Monté par FicheClientV2 UNIQUEMENT quand l'interrupteur
// des Réglages est actif : coupé, la fiche est identique à avant.
//
//   - clients Rénovation liés (lui-même, sa ou ses sociétés), leurs opérations
//     et le statut de chaque chantier : LECTURE seule, statuts existants ;
//   - « Créer le client Rénovation » : « En son nom » ou « Via une société »,
//     ressemblances proposées d'abord (« C'est lui, lier » / « Créer une
//     nouvelle fiche »), puis le formulaire client Rénovation existant
//     (FicheClientModal : mêmes champs obligatoires) ;
//   - « Lier un client Rénovation existant » (recherche) et « Délier »
//     (confirmation explicite).
// Écritures : uniquement via src/Renovation/clientsDonnees.js
// (enregistrerClient, lierClientInvest). Aucun rapprochement automatique.
// Pas d'icône Lucide (règle des fiches CRM).
// Lot 2 : aussi monté par la fenêtre « Transmettre à la Rénovation » (étape 2,
// client Rénovation), qui reçoit la liste des fiches liées par onLiensModifies.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { chargerClientsLiesInvest, chargerClientsAvecLienInvest, lierClientInvest, libelleClient } from "../Renovation/clientsDonnees.js";
import { BadgeStatut, FicheClientModal } from "../Renovation/ComposantsCommerciaux.jsx";
import { chargerOperationsDesClients } from "./passerellesDonnees.js";
import {
  MODES_CREATION, ficheRenovationDepuisInvest, ressemblancesClientsRenovation, rechercherClientsRenovation,
  liaisonPossible, operationsDesClientsRenovation,
} from "./passerellesInvestRenovation.js";

const ROUGE = "#dc2626", ORANGE = "#d97706";

export default function BlocRenovationInvest({ T, client, onLiensModifies = null }) {
  const investId = client?.id;
  const [lies, setLies] = useState(null);            // { clients, erreur }
  const [ops, setOps] = useState(null);              // { operations, chantiers, erreur }
  const [mode, setMode] = useState(null);            // null | "choix" | "ressemblances" | "fiche" | "lier"
  const [creation, setCreation] = useState(null);    // { mode, initial }
  const [tous, setTous] = useState(null);            // { clients, erreur } : toutes les fiches Rénovation
  const [recherche, setRecherche] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [rev, setRev] = useState(0);

  const charger = useCallback(async () => {
    const r = await chargerClientsLiesInvest(investId);
    setLies(r);
    onLiensModifies?.(r); // lot 2 : la fenêtre de transmission choisit parmi ces fiches
    if (r.erreur || !r.clients.length) { setOps({ operations: [], chantiers: [], erreur: null }); return; }
    setOps(await chargerOperationsDesClients(r.clients.map((c) => c.id)));
  }, [investId, rev]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { charger(); }, [charger]);
  const rafraichir = () => setRev((x) => x + 1);

  const chargerTous = async () => { setTous(null); setTous(await chargerClientsAvecLienInvest()); };
  const idsLies = (lies?.clients || []).map((c) => c.id);
  const parClient = useMemo(() => {
    const liste = operationsDesClientsRenovation({ clientIds: idsLies, operations: ops?.operations || [], chantiers: ops?.chantiers || [] });
    const m = new Map();
    liste.forEach((o) => { const k = String(o.clientId); m.set(k, [...(m.get(k) || []), o]); });
    return m;
  }, [ops, lies]); // eslint-disable-line react-hooks/exhaustive-deps

  const lier = async (fiche) => {
    const p = liaisonPossible(fiche, investId);
    if (!p.possible) { setMsg({ ton: "err", texte: p.raison }); return; }
    setBusy(true);
    const r = await lierClientInvest(fiche.id, investId);
    setBusy(false);
    if (!r.ok) { setMsg({ ton: "err", texte: `Lien non posé : ${r.erreur}` }); return; }
    setMsg({ ton: "ok", texte: `${libelleClient(fiche)} est maintenant lié à ce client.` });
    setMode(null); setCreation(null); rafraichir();
  };
  const delier = async (fiche) => {
    if (!window.confirm(`Délier « ${libelleClient(fiche)} » de ce client Invest ?\n\nLa fiche Rénovation n'est ni modifiée ni supprimée : seul le lien est retiré.`)) return;
    setBusy(true);
    const r = await lierClientInvest(fiche.id, null);
    setBusy(false);
    if (!r.ok) { setMsg({ ton: "err", texte: `Lien non retiré : ${r.erreur}` }); return; }
    setMsg({ ton: "ok", texte: `${libelleClient(fiche)} n'est plus lié à ce client.` });
    rafraichir();
  };
  const choisirMode = async (m) => {
    setMsg(null);
    setCreation({ mode: m, initial: ficheRenovationDepuisInvest(client, m) });
    setMode("ressemblances");
    await chargerTous();
  };
  const ficheEnregistree = async (fiche) => {
    // Fiche créée (ou client ProGBat repris) : on pose le lien vers ce client Invest.
    setMode(null); setCreation(null);
    if (!fiche?.id) { rafraichir(); return; }
    const r = await lierClientInvest(fiche.id, investId);
    if (!r.ok) setMsg({ ton: "err", texte: `Fiche Rénovation enregistrée, mais le lien n'a pas pu être posé : ${r.erreur}. Utiliser « Lier un client Rénovation existant ».` });
    else setMsg({ ton: "ok", texte: `Client Rénovation « ${libelleClient(r.client)} » créé et lié à ce client.` });
    rafraichir();
  };

  const ressemblances = useMemo(() => (mode === "ressemblances" && tous && !tous.erreur
    ? ressemblancesClientsRenovation(client, tous.clients, { exclureIds: idsLies }) : []), [mode, tous, client, lies]); // eslint-disable-line react-hooks/exhaustive-deps
  const trouves = useMemo(() => (mode === "lier" && tous && !tous.erreur
    ? rechercherClientsRenovation(recherche, tous.clients).filter((c) => !idsLies.includes(c.id)) : []), [mode, tous, recherche, lies]); // eslint-disable-line react-hooks/exhaustive-deps

  const t = { text: T?.text, sub: T?.textSub || T?.textMuted, muted: T?.textMuted, border: T?.border || "rgba(0,0,0,0.12)" };
  const petit = { fontSize: 12.5, color: t.muted };
  const ligneFiche = (f, action) => (
    <div key={f.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderTop: `1px solid ${t.border}`, flexWrap: "wrap" }}>
      <div style={{ flex: 1, minWidth: 200 }}>
        <div style={{ fontWeight: 700, color: t.text }}>{libelleClient(f) || "(fiche sans nom)"} <span style={petit}>· {f.type === "societe" ? "société" : f.type === "particulier" ? "particulier" : "type non renseigné"}</span></div>
        <div style={petit}>{[f.email, f.telephone, f.ville].filter(Boolean).join(" · ") || "ni e-mail, ni téléphone, ni ville"}</div>
      </div>
      {action}
    </div>
  );

  if (!lies) return <div style={petit}>Lecture des clients Rénovation…</div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {lies.erreur ? (
        <div style={{ color: ROUGE, fontSize: 12.5 }}>Liens Rénovation illisibles : {lies.erreur}</div>
      ) : !lies.clients.length ? (
        <div style={petit}>Aucun client Rénovation lié à ce client.</div>
      ) : lies.clients.map((f) => {
        const operations = parClient.get(String(f.id)) || [];
        return (
          <div key={f.id} style={{ border: `1px solid ${t.border}`, borderRadius: 8, padding: "8px 10px" }}>
            {ligneFiche(f, <button className="inv-btn inv-btn-sm" disabled={busy} onClick={() => delier(f)}>Délier</button>)}
            {ops?.erreur ? (
              <div style={{ color: ROUGE, fontSize: 12.5 }}>Opérations illisibles : {ops.erreur}</div>
            ) : !ops ? (
              <div style={petit}>Lecture des opérations…</div>
            ) : !operations.length ? (
              <div style={petit}>Aucune opération Rénovation pour cette fiche.</div>
            ) : operations.map((o) => (
              <div key={o.operation.id} style={{ marginTop: 6 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ color: t.text }}>{o.operation.nom || "Opération sans nom"}</strong>
                  <BadgeStatut operation statut={o.statut.statut} title={o.statut.raison} />
                  {o.operation.adresse && <span style={petit}>{o.operation.adresse}</span>}
                </div>
                {o.chantiers.length ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 4, paddingLeft: 12 }}>
                    {o.chantiers.map(({ chantier, statut }) => (
                      <div key={chantier.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ color: t.text, fontSize: 13 }}>{chantier.nom || "Chantier sans nom"}</span>
                        <BadgeStatut statut={statut} />
                      </div>
                    ))}
                  </div>
                ) : <div style={{ ...petit, paddingLeft: 12 }}>{o.statut.raison}</div>}
              </div>
            ))}
          </div>
        );
      })}

      {msg && <div style={{ fontSize: 12.5, fontWeight: 700, color: msg.ton === "ok" ? "#16a34a" : ROUGE }}>{msg.texte}</div>}

      {!mode && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="inv-btn inv-btn-blue inv-btn-sm" disabled={busy || !!lies.erreur} onClick={() => { setMsg(null); setMode("choix"); }}>Créer le client Rénovation</button>
          <button className="inv-btn inv-btn-sm" disabled={busy || !!lies.erreur} onClick={() => { setMsg(null); setRecherche(""); setMode("lier"); chargerTous(); }}>Lier un client Rénovation existant</button>
        </div>
      )}

      {mode === "choix" && (
        <div style={{ border: `1px solid ${t.border}`, borderRadius: 8, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontWeight: 700, color: t.text }}>Le client Rénovation est-il créé…</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {MODES_CREATION.map((m) => <button key={m.id} className="inv-btn inv-btn-blue inv-btn-sm" onClick={() => choisirMode(m.id)}>{m.label}</button>)}
            <button className="inv-btn inv-btn-sm" onClick={() => setMode(null)}>Annuler</button>
          </div>
          <div style={petit}>« En son nom » : fiche particulier (nom, prénom, e-mail, téléphone repris). « Via une société » : raison sociale et adresse à saisir, nom du contact repris.</div>
        </div>
      )}

      {mode === "ressemblances" && (
        <div style={{ border: `1px solid ${t.border}`, borderRadius: 8, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 6 }}>
          {!tous ? <div style={petit}>Recherche des clients Rénovation qui ressemblent…</div>
            : tous.erreur ? <div style={{ color: ROUGE, fontSize: 12.5 }}>Clients Rénovation illisibles ({tous.erreur}) : impossible de vérifier les ressemblances.</div>
            : !ressemblances.length ? <div style={petit}>Aucun client Rénovation ne ressemble à ce client ({tous.clients.length} fiches lues).</div>
            : <>
                <div style={{ fontWeight: 700, color: ORANGE }}>Ce client existe peut-être déjà côté Rénovation ({ressemblances.length}) :</div>
                {ressemblances.map((r) => {
                  const p = liaisonPossible(r.client, investId);
                  return ligneFiche(r.client, (
                    <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ ...petit, color: ORANGE }}>{r.libelle}</span>
                      {p.possible
                        ? <button className="inv-btn inv-btn-blue inv-btn-sm" disabled={busy} onClick={() => lier(r.client)}>C'est lui, lier</button>
                        : <span style={petit}>{p.raison}</span>}
                    </span>
                  ));
                })}
              </>}
          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
            <button className="inv-btn inv-btn-sm" onClick={() => { setMode(null); setCreation(null); }}>Annuler</button>
            <button className="inv-btn inv-btn-blue inv-btn-sm" disabled={!tous} onClick={() => setMode("fiche")}>Créer une nouvelle fiche</button>
          </div>
        </div>
      )}

      {mode === "fiche" && creation?.initial && (
        <FicheClientModal T={T} initial={creation.initial} onClose={() => { setMode(null); setCreation(null); }} onEnregistre={ficheEnregistree} />
      )}

      {mode === "lier" && (
        <div style={{ border: `1px solid ${t.border}`, borderRadius: 8, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 6 }}>
          <input className="inv-input" autoFocus value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Nom, raison sociale, e-mail, téléphone ou ville…"
            style={{ padding: "7px 10px", borderRadius: 7, border: `1px solid ${t.border}`, fontFamily: "inherit", fontSize: 13 }} />
          {!tous ? <div style={petit}>Lecture des clients Rénovation…</div>
            : tous.erreur ? <div style={{ color: ROUGE, fontSize: 12.5 }}>Clients Rénovation illisibles : {tous.erreur}</div>
            : !recherche.trim() ? <div style={petit}>Tapez un nom pour chercher parmi {tous.clients.length} fiches Rénovation.</div>
            : !trouves.length ? <div style={petit}>Aucune fiche Rénovation ne correspond.</div>
            : trouves.map((f) => {
                const p = liaisonPossible(f, investId);
                return ligneFiche(f, p.possible
                  ? <button className="inv-btn inv-btn-blue inv-btn-sm" disabled={busy} onClick={() => lier(f)}>Lier</button>
                  : <span style={petit}>{p.raison}</span>);
              })}
          <div><button className="inv-btn inv-btn-sm" onClick={() => setMode(null)}>Fermer</button></div>
        </div>
      )}
    </div>
  );
}
