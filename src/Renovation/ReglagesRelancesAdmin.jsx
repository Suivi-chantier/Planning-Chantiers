// ─────────────────────────────────────────────────────────────────────────────
// Réglages → Relances (Refonte Opérations, lot 3 ; projet
// « relances-cycle-vie-responsables », tâche 1).
// Interrupteur des relances e-mail automatiques (devis non signé ; facture
// d'acompte non émise ou non réglée, facture de solde non émise ou non réglée
// — tâche 2 ; chantier qui approche sans « Phasage créé » — tâche 3), délai
// avant la première relance, et RESPONSABLE de
// chaque famille (Devis, Facturation, Phasage) : c'est lui qui reçoit les
// relances de sa famille. LIVRÉ ÉTEINT : tant que l'interrupteur est éteint,
// la tâche planifiée n'envoie rien.
// Tant que rien n'est enregistré, l'écran PROPOSE Loris / Camille / François
// (RESPONSABLES_PROPOSES) et le dit ; les relances, elles, n'utilisent que ce
// qui est enregistré.
// Règles : src/Renovation/relancesCycleVie.mjs ; envoi :
// api/_cron/cron-relances-cycle-vie.js (via /api/cron-dispatcher).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useState } from "react";
import { FONT, RADIUS } from "../constants";
import { chargerReglagesRelances, enregistrerReglagesRelances, chargerComptesRelances } from "./cycleVieDonnees.js";
import {
  DELAI_RELANCE_DEFAUT, DELAI_RELANCE_MIN, DELAI_RELANCE_MAX, INTERVALLE_RELANCE_JOURS,
  FAMILLES_RELANCE, LIBELLES_FAMILLES_RELANCE, RESPONSABLES_PROPOSES,
  utilisateursResponsables, proposerResponsables,
} from "./relancesCycleVie.js";

const ROLE_FAMILLE = {
  devis: "devis envoyé et toujours pas signé.",
  facturation: "facture d'acompte pas émise ou pas réglée, facture de solde pas émise ou pas réglée.",
  phasage: "chantier qui approche (ou commencé) sans « Phasage créé » validé.",
};

export default function ReglagesRelancesAdmin({ T, profil }) {
  const [etat, setEtat] = useState({
    charge: false, actif: false, delai: DELAI_RELANCE_DEFAUT, erreur: null, brut: null,
    responsables: { devis: null, facturation: null, phasage: null }, proposes: false,
    comptes: null, erreurComptes: null, nomsEnregistres: {},
  });
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    Promise.all([chargerReglagesRelances(), chargerComptesRelances()]).then(([r, c]) => {
      const jamaisRegle = !r.brut || !r.brut.responsables;
      const responsables = jamaisRegle && c.utilisateurs ? proposerResponsables(c.utilisateurs) : r.reglages.responsables;
      setEtat({
        charge: true, actif: r.reglages.actif, delai: r.reglages.delaiJours, erreur: r.erreur, brut: r.brut,
        responsables, proposes: jamaisRegle && !!c.utilisateurs,
        comptes: c.utilisateurs, erreurComptes: c.erreur, nomsEnregistres: r.reglages.nomsResponsables || {},
      });
    });
  }, []);
  const enregistrer = async (patch) => {
    const suivant = { ...etat, ...patch };
    // Liste des comptes illisible : on garde les noms déjà enregistrés.
    const comptes = suivant.comptes || FAMILLES_RELANCE
      .filter((f) => suivant.responsables[f])
      .map((f) => ({ id: suivant.responsables[f], nom: suivant.nomsEnregistres[f] || null }));
    setBusy(true);
    const r = await enregistrerReglagesRelances({
      actif: suivant.actif, delaiJours: suivant.delai, responsables: suivant.responsables, utilisateurs: comptes,
      auteur: profil?.nom || profil?.email || "",
    });
    setBusy(false);
    if (!r.ok) { setMsg({ ton: "err", texte: `Non enregistré : ${r.erreur}` }); return; }
    setEtat({
      ...suivant, actif: r.reglages.actif, delai: r.reglages.delaiJours, brut: r.brut,
      responsables: r.reglages.responsables, proposes: false, nomsEnregistres: r.reglages.nomsResponsables,
    });
    const manque = FAMILLES_RELANCE.filter((f) => !r.reglages.responsables[f]).map((f) => LIBELLES_FAMILLES_RELANCE[f]);
    const base = r.reglages.actif
      ? "Enregistré. Relances activées : la prochaine tâche planifiée (chaque matin en semaine) enverra les relances dues à chaque responsable."
      : "Enregistré. Relances désactivées : aucun e-mail de relance ne part.";
    setMsg({ ton: manque.length ? "err" : "ok", texte: manque.length ? `${base} Attention : aucun responsable ${manque.join(", ")} — ces relances sont impossibles.` : base });
  };
  const choisir = (famille, id) => setEtat((s) => ({ ...s, responsables: { ...s.responsables, [famille]: id || null } }));

  const carte = { border: `1px solid ${T.border}`, borderRadius: RADIUS.xl, padding: "16px 18px", background: T.card || "transparent", maxWidth: 720 };
  const champ = {
    background: T.fieldBg || T.card, border: `1px solid ${T.fieldBorder || T.border}`, borderRadius: RADIUS.md,
    padding: "6px 10px", color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size, outline: "none", minWidth: 220,
  };
  const proposables = utilisateursResponsables(etat.comptes);
  return (
    <div style={carte}>
      <div style={{ fontSize: FONT.base.size, fontWeight: 800, color: T.text, marginBottom: 6 }}>Relances automatiques par e-mail</div>
      <div style={{ fontSize: FONT.sm.size, color: T.textSub, lineHeight: 1.6, marginBottom: 12 }}>
        Chaque relance part au <strong>responsable de sa famille</strong> choisi ci-dessous (et non plus au chargé d'affaires du chantier), avec le lien « Ouvrir dans ProGBat » (Devis, Facturation) ou « Ouvrir la fiche chantier » (Phasage) :
        <br/>• <strong>Devis</strong> — devis non signé : après le délai ci-dessous suivant l'import du devis envoyé, puis chaque semaine jusqu'à la signature ;
        <br/>• <strong>Facturation</strong> — quatre relances, chacune après le délai ci-dessous puis chaque semaine :
        <br/>&nbsp;&nbsp;– facture d'acompte pas émise : à partir de la date de signature du devis (étape « Devis signé »), jusqu'à l'émission de la facture d'acompte ;
        <br/>&nbsp;&nbsp;– facture d'acompte pas réglée : à partir de son émission, jusqu'à l'encaissement ;
        <br/>&nbsp;&nbsp;– facture de solde pas émise : à partir de la date de réception (étape « Réception + PV »), jusqu'à l'émission de la facture de solde ;
        <br/>&nbsp;&nbsp;– facture de solde pas réglée : à partir de son émission, jusqu'à son règlement.
        <br/>• <strong>Phasage</strong> — chantier planifié, en cours ou en pause dont l'étape « Phasage créé » (phasage avec les matériaux prévus) n'est pas validée : première relance le même délai <strong>avant</strong> la date de début du chantier (première date prévue au phasage ; si aucune tâche du phasage n'est datée, premier jour où le chantier est posé au planning), puis chaque semaine jusqu'à la validation de l'étape, y compris une fois le chantier commencé. Rien pour un chantier à l'étude ou terminé.
        <br/>Aucune relance pour un chantier perdu ou archivé. Sans responsable, ou si son compte est inactif ou sans adresse e-mail, si la date de signature ou de réception n'est pas saisie sur l'étape, ou si la date de début du chantier est inconnue (aucune tâche datée au phasage et aucun jour au planning), rien ne part et la fiche chantier affiche « relance impossible ». Une même relance n'est jamais envoyée deux fois, et deux relances du même chantier et du même type sont toujours espacées d'au moins 7 jours (même si le premier envoi tombe en milieu de semaine ou si la date de référence change).
      </div>
      {!etat.charge ? (
        <div style={{ color: T.textMuted, fontStyle: "italic" }}>Chargement…</div>
      ) : (
        <>
          {etat.erreur && <div style={{ color: "#e15a5a", fontWeight: 600, marginBottom: 8 }}>Réglage illisible ({etat.erreur}) : les relances sont considérées comme éteintes.</div>}
          <label style={{ display: "flex", alignItems: "center", gap: 10, cursor: busy ? "default" : "pointer", marginBottom: 12 }}>
            <input type="checkbox" checked={etat.actif} disabled={busy} onChange={(e) => enregistrer({ actif: e.target.checked })}/>
            <span style={{ fontWeight: 800, color: etat.actif ? "#22c55e" : T.textSub }}>
              {etat.actif ? "Relances ACTIVÉES" : "Relances désactivées (aucun e-mail ne part)"}
            </span>
          </label>

          <div style={{ fontWeight: 800, color: T.text, fontSize: FONT.sm.size, marginBottom: 6 }}>Responsables</div>
          {etat.erreurComptes && (
            <div style={{ color: "#e15a5a", fontWeight: 600, marginBottom: 8 }}>
              Liste des comptes illisible ({etat.erreurComptes}) : les responsables ne peuvent pas être changés pour le moment.
            </div>
          )}
          <div style={{ display: "grid", gap: 8, marginBottom: 6 }}>
            {FAMILLES_RELANCE.map((f) => {
              const id = etat.responsables[f];
              const connu = proposables.find((u) => String(u.id) === String(id));
              const autre = id && !connu ? (etat.comptes || []).find((u) => String(u.id) === String(id)) : null;
              const libAutre = id && !connu
                ? `${autre?.nom || etat.nomsEnregistres[f] || "Compte inconnu"} — ${!autre ? "compte introuvable" : autre.actif === false ? "compte inactif" : "rôle ouvrier"} (relance impossible)`
                : null;
              return (
                <div key={f} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <span style={{ width: 96, fontWeight: 700, color: T.text, fontSize: FONT.sm.size }}>{LIBELLES_FAMILLES_RELANCE[f]}</span>
                  <select value={id || ""} disabled={busy || !etat.comptes} onChange={(e) => choisir(f, e.target.value)} style={champ}>
                    <option value="">— Personne (relance impossible) —</option>
                    {libAutre && <option value={id}>{libAutre}</option>}
                    {proposables.map((u) => <option key={u.id} value={u.id}>{u.nom || u.email || u.id}</option>)}
                  </select>
                  <span style={{ color: T.textMuted, fontSize: FONT.xs.size + 1, flex: "1 1 200px" }}>{ROLE_FAMILLE[f]}</span>
                </div>
              );
            })}
          </div>
          {etat.proposes && (
            <div style={{ fontSize: FONT.xs.size + 1, color: "#b45309", fontWeight: 600, marginBottom: 6 }}>
              Proposé, pas encore enregistré : {FAMILLES_RELANCE.map((f) => `${LIBELLES_FAMILLES_RELANCE[f]} → ${proposables.find((u) => String(u.id) === String(etat.responsables[f]))?.nom || `${RESPONSABLES_PROPOSES[f]} introuvable parmi les comptes actifs`}`).join(" · ")}.
              Tant que vous n'avez pas cliqué « Enregistrer », aucun responsable n'est réglé et les relances sont impossibles.
            </div>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <span style={{ color: T.textSub, fontSize: FONT.sm.size }}>Première relance au bout de</span>
            <input type="number" min={DELAI_RELANCE_MIN} max={DELAI_RELANCE_MAX} value={etat.delai} disabled={busy}
              onChange={(e) => setEtat((s) => ({ ...s, delai: e.target.value }))}
              style={{ width: 70, padding: "5px 8px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`, background: "transparent", color: T.text, fontFamily: "inherit" }}/>
            <span style={{ color: T.textSub, fontSize: FONT.sm.size }}>jours, puis tous les {INTERVALLE_RELANCE_JOURS} jours.</span>
          </div>
          <button disabled={busy} onClick={() => enregistrer({})} style={{
            marginTop: 12, padding: "6px 12px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`, background: "transparent",
            color: T.text, fontWeight: 700, cursor: busy ? "default" : "pointer", fontFamily: "inherit",
          }}>Enregistrer les responsables et le délai</button>
          {!etat.brut && <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted, marginTop: 8 }}>Jamais réglé : valeurs par défaut (éteint, {DELAI_RELANCE_DEFAUT} jours, aucun responsable enregistré).</div>}
          {msg && <div style={{ marginTop: 10, fontWeight: 600, color: msg.ton === "ok" ? "#15803d" : "#e15a5a" }}>{msg.texte}</div>}
        </>
      )}
    </div>
  );
}
