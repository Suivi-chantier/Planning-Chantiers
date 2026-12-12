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
import { Camera, Loader2, X, ChevronDown, Building2, HardHat, FileText, RefreshCw, Inbox, Search } from "lucide-react";
import { MentionPaiement } from "./PaiementsBanque.jsx";
import { CARD_SHADOW } from "../mobileUI";
import { trancherGroupes, TAILLE_TRANCHE } from "./accueilRapprochement.js";
import BoutonAfficherSuivants from "./BoutonAfficherSuivants.jsx";
import { useIsMobile } from "../hooks";

/** Renvoi affiché en tête de l'onglet (vérifié par scripts/verif-tickets-caisse.mjs). */
export const RENVOI_SCANNER = "Pour enregistrer un ticket : Scanner un document";

const eur = (n) => (n == null || n === "" || !Number.isFinite(Number(n)) ? "—" : `${Number(n).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
const dateFr = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR") : "date inconnue");

function styles(T, acc) {
  return {
    card: { background: T.surface, border: `1px solid ${T.border}`, borderRadius: 14, padding: SPACING.lg, marginBottom: SPACING.md, boxShadow: CARD_SHADOW },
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
  const isMobile = useIsMobile();
  const [donnees, setDonnees] = useState({ commandes: [], factures: [], erreur: "" });
  const [chargement, setChargement] = useState(true);
  const [filtres, setFiltres] = useState({ mois: "", nature: "" });
  const [detail, setDetail] = useState(null);
  // Affichage par tranches ; revient à la première tranche quand un filtre change.
  const [nbAffiches, setNbAffiches] = useState(TAILLE_TRANCHE);
  useEffect(() => { setNbAffiches(TAILLE_TRANCHE); }, [filtres.mois, filtres.nature]);

  const recharger = useCallback(async () => {
    setChargement(true);
    setDonnees(await lireTickets());
    setChargement(false);
  }, []);
  useEffect(() => { recharger(); }, [recharger]);

  const tickets = useMemo(() => ticketsDepuisDonnees(donnees), [donnees]);
  const nomChantier = (id) => chantiers.find((c) => String(c.id) === String(id))?.nom || id;

  // ════════════ LISTE ════════════
  // Présentation (04/12/2026, modèle « Scanner un document ») : tableau sur
  // ordinateur, cartes compactes sur téléphone. Mêmes tickets, mêmes totaux.
  const mois = moisDisponiblesTickets(tickets);
  const filtres_ = filtrerTickets(tickets, filtres);
  // Totaux (bandeau, mois) sur TOUS les tickets filtrés ; affichage par tranches.
  const { groupes: groupesComplets, totalTtc, sansTtc, nombre } = regrouperTickets(filtres_);
  const tranche = trancherGroupes(groupesComplets, nbAffiches, "tickets");
  const groupes = tranche.groupes;
  const filtre = filtres.mois || filtres.nature;
  const hauteur = isMobile ? 44 : 40;
  const champFiltre = { ...s.input, height: hauteur, padding: "0 12px", fontSize: isMobile ? 16 : 14, borderRadius: 12, background: T.surface, boxShadow: CARD_SHADOW };
  const boutonOutil = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, minHeight: hauteur, padding: "0 14px", borderRadius: 12, border: `1px solid ${T.border}`, background: T.surface, color: T.text, fontFamily: "inherit", fontSize: 13.5, fontWeight: 700, cursor: "pointer", boxShadow: CARD_SHADOW, whiteSpace: "nowrap" };
  const carteEtat = (contenu, sem) => (
    <div style={{ ...s.card, borderRadius: 16, textAlign: sem ? "left" : "center", padding: sem ? "16px 18px" : "32px 20px", color: T.textSub, ...(sem ? { borderColor: sem.border, borderLeft: `3px solid ${sem.color}`, background: sem.bg, boxShadow: "none" } : {}) }}>{contenu}</div>
  );
  const paiementDe = (t) => <MentionPaiement T={T} paiements={paiements} type={t.origine === "commande" ? "commande" : "facture"} id={t.sourceId} />;
  const estChantier = (t) => t.nature === NATURE_CHANTIER;
  const affectation = (t) => (estChantier(t) ? (t.chantiers.map(nomChantier).join(", ") || "sans chantier") : libelleCategorieFg(t.categorie));
  const montantDe = (t) => (t.montantTtc != null ? `${eur(t.montantTtc)} TTC` : <span style={{ color: SEMANTIC.warning.color, fontWeight: 600, fontSize: FONT.sm.size }}>TTC inconnu</span>);
  const badgeNature = (t) => <span style={s.badge(estChantier(t) ? SEMANTIC.info : SEMANTIC.success)}>{estChantier(t) ? "Chantier" : "Frais généraux"}</span>;
  const enTeteMois = (g) => (
    <>
      <span style={{ textTransform: "capitalize" }}>{libelleMoisFg(g.mois)}</span>
      <span style={{ color: T.textSub, fontWeight: 600 }}> · {g.nbLignes} ticket{g.nbLignes > 1 ? "s" : ""} · {eur(g.totalTtc)} TTC{g.sansTtc ? ` · ${g.sansTtc} sans TTC` : ""}</span>
      {g.coupe && <span style={{ color: T.textSub, fontWeight: 600, fontStyle: "italic" }}> · {g.tickets.length} affiché{g.tickets.length > 1 ? "s" : ""}, suite avec « Afficher les suivants »</span>}
    </>
  );
  const enTetes = ["Commerçant · n°", "Nature", "Chantier ou catégorie", "Date", "Montant TTC", "Paiement banque"];
  return (
    <>
      <div style={{ ...s.alerte(SEMANTIC.info), display: "flex", gap: 10, alignItems: "flex-start", borderRadius: 14, borderLeft: `3px solid ${SEMANTIC.info.color}` }}>
        <Icon as={Camera} size={18} color={SEMANTIC.info.color} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <div style={{ fontWeight: 800 }}>{RENVOI_SCANNER}</div>
          <div style={{ marginTop: 2, color: T.textSub }}>
            Sur le téléphone, page « Scanner un document » : choisis « Chantier » ou « Frais généraux », photographie le ticket, vérifie, enregistre.
            Cette liste regroupe tous les tickets : un ticket de chantier compte dans le coût du chantier, un ticket de frais généraux n'entre dans aucun chantier.
          </div>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, minmax(0, 1fr))", gap: 10, marginBottom: SPACING.sm }}>
        <div>
          <label style={s.label}>Mois</label>
          <Selecteur T={T} style={champFiltre} value={filtres.mois} onChange={(v) => setFiltres((f) => ({ ...f, mois: v }))}>
            <option value="">Tous les mois</option>
            {mois.map((m) => <option key={m} value={m}>{libelleMoisFg(m)}</option>)}
          </Selecteur>
        </div>
        <div>
          <label style={s.label}>Nature</label>
          <Selecteur T={T} style={champFiltre} value={filtres.nature} onChange={(v) => setFiltres((f) => ({ ...f, nature: v }))}>
            <option value="">Toutes</option>
            {NATURES_TICKET.map((n) => <option key={n.id} value={n.id}>{n.libelle}</option>)}
          </Selecteur>
        </div>
      </div>
      {filtre && (
        <button onClick={() => setFiltres({ mois: "", nature: "" })} style={{ minHeight: 36, padding: "0 4px", marginBottom: SPACING.sm, border: "none", background: "transparent", color: SEMANTIC.info.color, fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", textDecoration: "underline" }}>
          Effacer les filtres
        </button>
      )}

      {donnees.erreur ? carteEtat(
        <div role="alert">
          <div style={{ fontWeight: 800, color: SEMANTIC.danger.color, marginBottom: 4 }}>Liste des tickets illisible : {donnees.erreur}</div>
          <div style={{ fontSize: FONT.sm.size, color: T.text, marginBottom: 12 }}>Ce n'est pas une liste vide : la lecture a échoué.</div>
          <button onClick={recharger} style={boutonOutil}><Icon as={RefreshCw} size={15} /> Réessayer</button>
        </div>, SEMANTIC.danger
      ) : chargement ? carteEtat(
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><Icon as={Loader2} size={20} className="spin" /> Chargement…</span>
      ) : nombre === 0 ? carteEtat(
        <div>
          <div style={{ width: 52, height: 52, borderRadius: 16, margin: "0 auto 12px", background: T.card || T.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon as={filtre ? Search : Inbox} size={24} style={{ opacity: 0.55 }} />
          </div>
          <div style={{ fontSize: 15, fontWeight: 700 }}>{filtre ? "Aucun ticket pour ces filtres." : "Aucun ticket enregistré pour l'instant."}</div>
          {filtre && <button onClick={() => setFiltres({ mois: "", nature: "" })} style={{ ...boutonOutil, marginTop: 14 }}>Effacer les filtres</button>}
        </div>
      ) : (
        <>
          <div style={{ ...s.card, borderRadius: 16, display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap", padding: "12px 16px" }}>
            <span style={{ fontSize: FONT.sm.size, color: T.textSub }}>{nombre} ticket{nombre > 1 ? "s" : ""}{filtre ? " (filtrés)" : ""}</span>
            <span style={{ fontSize: FONT.lg?.size || 18, fontWeight: 800 }}>{eur(totalTtc)} TTC</span>
            {sansTtc > 0 && <span style={{ width: "100%", fontSize: FONT.xs.size, color: SEMANTIC.warning.color }}>{sansTtc} ticket{sansTtc > 1 ? "s" : ""} sans montant TTC connu (saisis avant les tickets de caisse ou illisibles), non compté{sansTtc > 1 ? "s" : ""} dans ce total.</span>}
          </div>
          {isMobile ? groupes.map((g) => (
            <div key={g.mois} style={{ marginBottom: SPACING.md }}>
              <div style={{ fontSize: FONT.sm.size, fontWeight: 800, color: acc.accent, margin: "10px 2px 8px" }}>{enTeteMois(g)}</div>
              <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: CARD_SHADOW, overflow: "hidden" }}>
                {g.tickets.map((t, i) => (
                  <div key={t.id} role="button" tabIndex={0} onClick={() => setDetail(t)} onKeyDown={(e) => { if (e.key === "Enter") setDetail(t); }}
                    style={{ display: "flex", gap: 12, alignItems: "center", padding: "11px 14px", minHeight: 56, borderTop: i ? `1px solid ${T.border}` : "none", cursor: "pointer" }}>
                    <div style={{ width: 36, height: 36, borderRadius: 10, background: T.card || T.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <Icon as={estChantier(t) ? HardHat : Building2} size={17} color={T.textSub} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
                      <div style={{ display: "flex", alignItems: "baseline", gap: 8, minWidth: 0 }}>
                        <span style={{ flex: 1, minWidth: 0, fontWeight: 700, fontSize: 15, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.commercant || "Commerçant ?"}</span>
                        <span style={{ fontWeight: 800, fontSize: 14, whiteSpace: "nowrap", flexShrink: 0 }}>{montantDe(t)}</span>
                      </div>
                      <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{dateFr(t.date)} · {affectation(t)}</div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                        <div style={{ flex: 1, minWidth: 0 }}>{paiementDe(t)}</div>
                        {badgeNature(t)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )) : (
            <div style={{ ...s.card, borderRadius: 16, padding: 0, overflow: "hidden" }}>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: FONT.sm.size + 1, minWidth: 860 }}>
                  <thead>
                    <tr style={{ textAlign: "left", color: T.textSub, background: T.card || T.bg }}>
                      {enTetes.map((h, k) => (
                        <th key={h} style={{ padding: "10px 14px", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", borderBottom: `1px solid ${T.border}`, textAlign: k === 4 ? "right" : "left", whiteSpace: "nowrap" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {groupes.map((g) => (
                      <React.Fragment key={g.mois}>
                        <tr><td colSpan={enTetes.length} style={{ padding: "14px 14px 6px", fontSize: FONT.sm.size, fontWeight: 800, color: acc.accent, borderBottom: `1px solid ${T.border}` }}>{enTeteMois(g)}</td></tr>
                        {g.tickets.map((t) => (
                          <tr key={t.id} className="tk-ligne" tabIndex={0} onClick={() => setDetail(t)} onKeyDown={(e) => { if (e.key === "Enter") setDetail(t); }}
                            style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }}>
                            <td style={{ padding: "9px 14px", minWidth: 200 }}>
                              <div style={{ fontWeight: 700, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 280 }}>{t.commercant || "Commerçant ?"}</div>
                              <div style={{ fontSize: FONT.xs.size, color: T.textSub, whiteSpace: "nowrap" }}>{t.numero ? `N° ${t.numero}` : "sans n°"}</div>
                            </td>
                            <td style={{ padding: "9px 14px" }}>{badgeNature(t)}</td>
                            <td style={{ padding: "9px 14px", color: T.text, maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={affectation(t)}>{affectation(t)}</td>
                            <td style={{ padding: "9px 14px", whiteSpace: "nowrap", color: T.text }}>{dateFr(t.date)}</td>
                            <td style={{ padding: "9px 14px", textAlign: "right", whiteSpace: "nowrap", fontWeight: 700 }}>{montantDe(t)}</td>
                            <td style={{ padding: "9px 14px", maxWidth: 280 }}>{paiementDe(t)}</td>
                          </tr>
                        ))}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <BoutonAfficherSuivants T={T} restants={tranche.restants} onClick={() => setNbAffiches((n) => n + TAILLE_TRANCHE)} />
        </>
      )}
      {detail && <DetailTicket T={T} acc={acc} ticket={detail} nomChantier={nomChantier} onClose={() => setDetail(null)} />}
      <style>{`.tk-ligne:hover > td{background:${T.card || T.bg}}`}</style>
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
    <div onClick={onClose} className="fenetre-mobile-fond" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1000, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} className="fenetre-mobile" style={{ background: T.bg, width: "100%", maxWidth: 620, maxHeight: "90vh", overflowY: "auto", borderRadius: `${RADIUS.lg}px ${RADIUS.lg}px 0 0`, padding: SPACING.lg, boxSizing: "border-box" }}>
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
