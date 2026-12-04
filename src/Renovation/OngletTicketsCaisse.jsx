// Onglet « Tickets de caisse » de la page « Rapprochement factures »
// (projet banque-et-factures, tâche 7 ; page réservée aux admins).
//
// CONSULTATION SEULE depuis le projet « Scanner un document » (tâche 3,
// décision de François du 04/12/2026) : un ticket s'enregistre désormais dans
// « Scanner un document » (téléphone) — ticket de chantier par le circuit
// habituel de la page, ticket de frais généraux par SaisieTicketFraisGeneraux
// (le code qui était ici, mêmes règles ticketsCaisse.mjs, même enregistrement
// ticketsCaisseDonnees.js). Cet onglet liste tous les tickets, quelle que soit
// leur porte d'entrée, et renvoie vers « Scanner un document ».
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  NATURE_CHANTIER, NATURES_TICKET,
  ticketsDepuisDonnees, filtrerTickets, moisDisponiblesTickets, regrouperTickets,
} from "./ticketsCaisse.js";
import { lireTickets, liensPhotosFg } from "./ticketsCaisseDonnees";
import { libelleCategorieFg } from "./facturesFraisGeneraux.js";
import { libelleMoisFg } from "./OngletFacturesFraisGeneraux.jsx";
import { FONT, RADIUS, SPACING, SEMANTIC } from "../constants";
import { Icon } from "../ui";
import { Camera, Loader2, X, ChevronDown, Building2, HardHat, FileText } from "lucide-react";
import { MentionPaiement } from "./PaiementsBanque.jsx";

/** Renvoi affiché en tête de l'onglet (vérifié par scripts/verif-tickets-caisse.mjs). */
export const RENVOI_SCANNER = "Pour enregistrer un ticket : Scanner un document";

const eur = (n) => (n == null || n === "" || !Number.isFinite(Number(n)) ? "—" : `${Number(n).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
const dateFr = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR") : "date inconnue");

function styles(T, acc) {
  return {
    card: { background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.lg, padding: SPACING.lg, marginBottom: SPACING.md },
    input: { width: "100%", boxSizing: "border-box", padding: "10px 12px", background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, color: T.text, fontSize: 16, fontFamily: "inherit", outline: "none" },
    label: { display: "block", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub, marginBottom: 6 },
    btnSecondaire: (disabled) => ({
      width: "100%", padding: "13px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`,
      background: T.surface, color: T.text, fontFamily: "inherit", fontWeight: 600, fontSize: 15,
      cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1,
      display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
    }),
    badge: (sem) => ({ fontSize: FONT.xs.size, fontWeight: 700, padding: "4px 8px", borderRadius: RADIUS.pill, color: sem.color, background: sem.bg, border: `1px solid ${sem.border}`, whiteSpace: "nowrap", flexShrink: 0 }),
    alerte: (sem) => ({ background: sem.bg, border: `1px solid ${sem.border}`, borderRadius: RADIUS.lg, padding: SPACING.md, marginBottom: SPACING.md, fontSize: FONT.sm.size, color: T.text }),
  };
}

function Selecteur({ value, onChange, children, style, T }) {
  return (
    <div style={{ position: "relative" }}>
      <select value={value} onChange={(e) => onChange(e.target.value)}
        style={{ ...style, appearance: "none", WebkitAppearance: "none", MozAppearance: "none", paddingRight: 36, cursor: "pointer" }}>
        {children}
      </select>
      <Icon as={ChevronDown} size={18} color={T.textSub} style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
    </div>
  );
}

const Spin = () => <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>;

export default function OngletTicketsCaisse({ T, acc, chantiers = [], paiements = null }) {
  const s = styles(T, acc);
  const [donnees, setDonnees] = useState({ commandes: [], factures: [], erreur: "" });
  const [chargement, setChargement] = useState(true);
  const [filtres, setFiltres] = useState({ mois: "", nature: "" });
  const [detail, setDetail] = useState(null);

  const recharger = useCallback(async () => {
    setChargement(true);
    setDonnees(await lireTickets());
    setChargement(false);
  }, []);
  useEffect(() => { recharger(); }, [recharger]);

  const tickets = useMemo(() => ticketsDepuisDonnees(donnees), [donnees]);
  const nomChantier = (id) => chantiers.find((c) => String(c.id) === String(id))?.nom || id;

  // ════════════ LISTE ════════════
  const mois = moisDisponiblesTickets(tickets);
  const filtres_ = filtrerTickets(tickets, filtres);
  const { groupes, totalTtc, sansTtc, nombre } = regrouperTickets(filtres_);
  const filtre = filtres.mois || filtres.nature;
  return (
    <>
      <div style={{ ...s.alerte(SEMANTIC.info), display: "flex", gap: 10, alignItems: "flex-start" }}>
        <Icon as={Camera} size={18} color={SEMANTIC.info.color} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <div style={{ fontWeight: 800 }}>{RENVOI_SCANNER}</div>
          <div style={{ marginTop: 2, color: T.textSub }}>
            Sur le téléphone, page « Scanner un document » : choisis « Chantier » ou « Frais généraux », photographie le ticket, vérifie, enregistre.
            Cette liste regroupe tous les tickets : un ticket de chantier compte dans le coût du chantier, un ticket de frais généraux n'entre dans aucun chantier.
          </div>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: SPACING.md }}>
        <div>
          <label style={s.label}>Mois</label>
          <Selecteur T={T} style={s.input} value={filtres.mois} onChange={(v) => setFiltres((f) => ({ ...f, mois: v }))}>
            <option value="">Tous les mois</option>
            {mois.map((m) => <option key={m} value={m}>{libelleMoisFg(m)}</option>)}
          </Selecteur>
        </div>
        <div>
          <label style={s.label}>Nature</label>
          <Selecteur T={T} style={s.input} value={filtres.nature} onChange={(v) => setFiltres((f) => ({ ...f, nature: v }))}>
            <option value="">Toutes</option>
            {NATURES_TICKET.map((n) => <option key={n.id} value={n.id}>{n.libelle}</option>)}
          </Selecteur>
        </div>
      </div>

      {donnees.erreur ? (
        <div style={s.alerte(SEMANTIC.danger)}>
          Liste des tickets illisible : {donnees.erreur}
          <button onClick={recharger} style={{ ...s.btnSecondaire(false), marginTop: SPACING.sm }}>Réessayer</button>
        </div>
      ) : chargement ? (
        <div style={{ textAlign: "center", padding: 30, color: T.textSub }}><Icon as={Loader2} size={22} className="spin" /> Chargement…</div>
      ) : nombre === 0 ? (
        <div style={{ ...s.card, textAlign: "center", color: T.textSub }}>{filtre ? "Aucun ticket pour ces filtres." : "Aucun ticket enregistré pour l'instant."}</div>
      ) : (
        <>
          <div style={{ ...s.card, display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: FONT.sm.size, color: T.textSub }}>{nombre} ticket{nombre > 1 ? "s" : ""}{filtre ? " (filtrés)" : ""}</span>
            <span style={{ fontSize: FONT.lg?.size || 18, fontWeight: 800 }}>{eur(totalTtc)} TTC</span>
            {sansTtc > 0 && <span style={{ width: "100%", fontSize: FONT.xs.size, color: SEMANTIC.warning.color }}>{sansTtc} ticket{sansTtc > 1 ? "s" : ""} sans montant TTC connu (saisis avant les tickets de caisse ou illisibles), non compté{sansTtc > 1 ? "s" : ""} dans ce total.</span>}
          </div>
          {groupes.map((g) => (
            <div key={g.mois} style={{ marginBottom: SPACING.md }}>
              <div style={{ fontSize: FONT.sm.size, fontWeight: 800, color: acc.accent, margin: "10px 2px 6px" }}>
                <span style={{ textTransform: "capitalize" }}>{libelleMoisFg(g.mois)}</span>
                <span style={{ color: T.textSub, fontWeight: 600 }}> · {g.tickets.length} ticket{g.tickets.length > 1 ? "s" : ""} · {eur(g.totalTtc)} TTC{g.sansTtc ? ` · ${g.sansTtc} sans TTC` : ""}</span>
              </div>
              {g.tickets.map((t) => (
                <div key={t.id} onClick={() => setDetail(t)} style={{ ...s.card, marginBottom: SPACING.sm, display: "flex", gap: 12, alignItems: "center", cursor: "pointer" }}>
                  <div style={{ width: 34, height: 34, borderRadius: RADIUS.md, background: T.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Icon as={t.nature === NATURE_CHANTIER ? HardHat : Building2} size={16} color={T.textSub} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.commercant || "Commerçant ?"}</div>
                    <div style={{ fontSize: FONT.sm.size, color: T.textSub }}>
                      {dateFr(t.date)} · {t.nature === NATURE_CHANTIER ? (t.chantiers.map(nomChantier).join(", ") || "sans chantier") : libelleCategorieFg(t.categorie)}
                    </div>
                    <MentionPaiement T={T} paiements={paiements} type={t.origine === "commande" ? "commande" : "facture"} id={t.sourceId} />
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ fontWeight: 700 }}>{t.montantTtc != null ? `${eur(t.montantTtc)} TTC` : <span style={{ color: SEMANTIC.warning.color, fontWeight: 600, fontSize: FONT.sm.size }}>TTC inconnu</span>}</div>
                    <span style={s.badge(t.nature === NATURE_CHANTIER ? SEMANTIC.info : SEMANTIC.success)}>{t.nature === NATURE_CHANTIER ? "Chantier" : "Frais généraux"}</span>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </>
      )}
      {detail && <DetailTicket T={T} acc={acc} ticket={detail} nomChantier={nomChantier} onClose={() => setDetail(null)} />}
      <Spin />
    </>
  );
}

function DetailTicket({ T, acc, ticket: t, nomChantier, onClose }) {
  const s = styles(T, acc);
  const [liens, setLiens] = useState(t.photoUrl ? [t.photoUrl] : []);
  useEffect(() => {
    let vivant = true;
    if (t.origine === "facture" && t.fichiers.length) liensPhotosFg(t.fichiers).then((l) => { if (vivant) setLiens(l); });
    return () => { vivant = false; };
  }, [t]);
  const ligne = (lib, val) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderBottom: `1px solid ${T.border}`, fontSize: FONT.sm.size }}>
      <span style={{ color: T.textSub }}>{lib}</span><span style={{ fontWeight: 600, textAlign: "right" }}>{val}</span>
    </div>
  );
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1000, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: T.bg, width: "100%", maxWidth: 620, maxHeight: "90vh", overflowY: "auto", borderRadius: `${RADIUS.lg}px ${RADIUS.lg}px 0 0`, padding: SPACING.lg, boxSizing: "border-box" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: SPACING.md }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: FONT.lg?.size || 18, fontWeight: 800 }}>{t.commercant || "Commerçant ?"}</div>
            <div style={{ fontSize: FONT.sm.size, color: T.textSub }}>Ticket de caisse{t.numero ? ` · N° ${t.numero}` : ""}</div>
          </div>
          <button onClick={onClose} aria-label="Fermer" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center", color: T.text, cursor: "pointer" }}><Icon as={X} size={18} /></button>
        </div>
        <div style={s.card}>
          {ligne("Nature", t.nature === NATURE_CHANTIER ? "Chantier" : "Frais généraux")}
          {t.nature === NATURE_CHANTIER
            ? ligne("Chantier", t.chantiers.map(nomChantier).join(", ") || "aucun")
            : ligne("Catégorie", libelleCategorieFg(t.categorie))}
          {ligne("Date", dateFr(t.date))}
          {ligne("Montant TTC", t.montantTtc != null ? eur(t.montantTtc) : "inconnu")}
          {ligne("Montant HT", t.montantHt != null ? eur(t.montantHt) : "inconnu")}
          {t.nature === NATURE_CHANTIER
            ? ligne("Coût chantier (lignes)", `${t.coutChantier != null ? `${eur(t.coutChantier)} HT` : "aucun"}${t.lignesSansPrix ? ` · ${t.lignesSansPrix} ligne(s) sans prix` : ""}`)
            : ligne("Coût chantier", "aucun (frais généraux)")}
          {t.saisiPar && ligne("Saisi par", t.saisiPar)}
        </div>
        {t.nature === NATURE_CHANTIER && <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginBottom: SPACING.md }}>Pour corriger les articles, le lot ou le chantier : « Scanner un document ».</div>}
        {liens.length > 0 && (
          <div style={{ ...s.card, display: "flex", flexWrap: "wrap", gap: 10 }}>
            {liens.map((u, i) => (u
              ? <a key={i} href={u} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 6, color: acc.accent, fontWeight: 600, fontSize: FONT.sm.size }}><Icon as={FileText} size={16} /> Photo {liens.length > 1 ? i + 1 : "du ticket"}</a>
              : <span key={i} style={{ fontSize: FONT.sm.size, color: SEMANTIC.warning.color }}>Photo {i + 1} illisible</span>))}
          </div>
        )}
      </div>
    </div>
  );
}
