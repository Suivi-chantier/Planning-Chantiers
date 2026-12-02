// MAQUETTES du CRM Clients — exemple, données fictives.
// ?v=A : Invest épuré · ?v=B : style Rénovation, même contenu · &fiche=1 : fiche client · &cloche=1 : cloche de notifications.
import React from "react";
import Original from "/src/Invest/CRM.jsx?orig";
import {
  Search, Plus, SlidersHorizontal, Check, X, Bell, AlertTriangle, Clock, Lock, Users, Briefcase, Target,
  Phone, Smartphone, ChevronRight, FileText, CalendarDays, ArrowRight, Hourglass,
} from "lucide-react";

const P = new URLSearchParams(location.search);
const V = P.get("v"), FICHE = P.get("fiche"), CLOCHE = P.get("cloche");
const RED = "#dc2626", ORANGE = "#d97706", BLUE = "#2563eb", GREEN = "#16a34a", VIOLET = "#7c3aed", GOLD = "#b8872c";
const Ic = ({ as: C, size = 14, color, style }) => <C size={size} strokeWidth={2} color={color} style={{ flexShrink: 0, ...style }} />;

const ETAPES = ["Signature", "Collecte", "Documents", "Analyse", "Stratégie", "Recherche", "Opportunités", "Financement", "Structuration", "Acquisition", "Suivi"];
const COURT = ["Sign.", "Coll.", "Docs", "Anal.", "Strat.", "Rech.", "Opp.", "Fin.", "Struct.", "Acq.", "Suivi"];
// cur : index de l'étape active ; etat : en_cours / attente / bloquee ; niv : retard / jour / ok
const DOSSIERS = [
  { n: "Julien Exemple-Martin", ref: "INV-2026-014", qui: "Matthieu", budget: "320 000 €", cur: 7, etat: "attente", balle: "Banque Exemple", act: "Relancer la banque pour l'accord de principe", quand: "en retard de 3 j", niv: "retard" },
  { n: "Karim Démo-Lefèvre", ref: "INV-2026-019", qui: "Matthieu", budget: "210 000 €", cur: 1, etat: "bloquee", balle: "Client", act: "Bloqué depuis 9 j : avis d'imposition manquant", quand: "en retard de 4 j", niv: "retard" },
  { n: "Nicolas Exemple-Petit", ref: "INV-2026-023", qui: "Matthieu", budget: "280 000 €", cur: 4, etat: "en_cours", balle: "Profero", act: "Présenter la stratégie au client", quand: "aujourd'hui", niv: "jour" },
  { n: "Laura Fictif-Roux", ref: "INV-2026-025", qui: "Tom", budget: "390 000 €", cur: 3, etat: "en_cours", balle: "Profero", act: "Aucune prochaine action définie", quand: "sans date", niv: "jour" },
  { n: "Claire Test-Moreau", ref: "INV-2026-021", qui: "Camille", budget: "600 000 €", cur: 5, etat: "en_cours", balle: "Profero", act: "Sélectionner 3 biens à présenter", quand: "5 déc.", niv: "ok" },
  { n: "Sophie Fictif-Bernard", ref: "INV-2026-017", qui: "Tom", budget: "450 000 €", cur: 9, etat: "en_cours", balle: "Notaire (Étude Fictive)", act: "Obtenir la date de signature", quand: "7 déc.", niv: "ok" },
];
const NIV = { retard: RED, jour: ORANGE, ok: "transparent" };

function Bandeau({ titre }) {
  return <div style={{ background: "#fef3c7", border: "1px solid #f59e0b", color: "#78350f", borderRadius: 10, padding: "8px 14px", fontSize: 13, fontWeight: 700, marginBottom: 16 }}>
    MAQUETTE {titre} · exemple, données fictives (ce n'est pas l'application en service)
  </div>;
}
function Pastille({ i, d, T, taille = 22 }) {
  const fait = i < d.cur, actif = i === d.cur;
  const c = actif ? (d.etat === "bloquee" ? RED : d.etat === "attente" ? VIOLET : BLUE) : fait ? GREEN : T.border;
  return <span title={ETAPES[i]} style={{ width: taille, height: taille, borderRadius: 99, display: "inline-flex", alignItems: "center", justifyContent: "center",
    background: fait ? GREEN : actif ? c : "transparent", border: `2px solid ${c}`, color: "#fff", boxShadow: actif ? `0 0 0 4px ${c}30` : "none" }}>
    {fait && <Ic as={Check} size={12} color="#fff" />}{actif && d.etat === "bloquee" && <Ic as={Lock} size={11} color="#fff" />}{actif && d.etat === "attente" && <Ic as={Hourglass} size={11} color="#fff" />}
  </span>;
}
function Legende({ T }) {
  return <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12.5, color: T.textSub, alignItems: "center" }}>
    {[["Terminée", GREEN, Check], ["En cours", BLUE], ["En attente d'un tiers", VIOLET, Hourglass], ["Bloquée", RED, Lock]].map(([l, c, ic]) =>
      <span key={l} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 14, height: 14, borderRadius: 99, background: c, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{ic && <Ic as={ic} size={9} color="#fff" />}</span>{l}</span>)}
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span style={{ width: 14, height: 14, borderRadius: 99, border: `2px solid ${T.border}` }} />À venir</span>
  </div>;
}

// ── Tableau d'avancement (commun, habillage selon la proposition) ──
function Avancement({ T, style = "A" }) {
  const zebra = style === "A" ? "rgba(15,23,42,.035)" : "transparent";
  return <div className="cr-table" style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: style === "A" ? 14 : 16, overflow: "hidden", boxShadow: style === "A" ? T.shadowSm : "0 1px 2px rgba(15,23,42,.06), 0 4px 14px rgba(15,23,42,.06)" }}>
    <div className="cr-ligne cr-entete" style={{ background: style === "A" ? "#0c1f3a" : T.input, color: style === "A" ? "#e2e8f0" : T.textSub }}>
      <span>Client · dossier</span>
      <span className="cr-etapes">{COURT.map((e, i) => <span key={e} style={{ textAlign: "center" }}>{i + 1}<br />{e}</span>)}</span>
      <span>Où en est-on</span>
    </div>
    {DOSSIERS.map((d, k) => <div key={d.ref} className="cr-ligne" style={{ background: style === "B" ? `${[BLUE, GREEN, ORANGE, VIOLET, GOLD, "#0891b2"][k]}0c` : (k % 2 ? zebra : T.card), borderTop: `1px solid ${T.border}`, borderLeft: `5px solid ${NIV[d.niv]}` }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 800, fontSize: 15, color: T.text }}>{d.n}</div>
        <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 2 }}>{d.ref} · {d.qui} · {d.budget}</div>
      </div>
      <div className="cr-etapes">{ETAPES.map((e, i) => <span key={e} style={{ display: "flex", justifyContent: "center", position: "relative" }}>
        {i > 0 && <span style={{ position: "absolute", left: "-50%", right: "50%", top: 10, height: 2, background: i <= d.cur ? GREEN : T.border, zIndex: 0 }} />}
        <span style={{ position: "relative", zIndex: 1, background: T.card, borderRadius: 99 }}><Pastille i={i} d={d} T={T} /></span></span>)}</div>
      <div style={{ fontSize: 13.5, minWidth: 0 }}>
        <div style={{ fontWeight: 700, color: T.text }}>{ETAPES[d.cur]} <span style={{ fontWeight: 500, color: T.textMuted }}>· la main : {d.balle}</span></div>
        <div style={{ color: T.textSub, marginTop: 2 }}>{d.act}</div>
        <div style={{ color: d.niv === "retard" ? RED : d.niv === "jour" ? ORANGE : T.textMuted, fontWeight: 700, marginTop: 2 }}>{d.quand}</div>
      </div>
    </div>)}
  </div>;
}
const CSS_TABLE = `
  .cr-ligne{display:grid;grid-template-columns:230px minmax(0,1fr) 300px;gap:16px;align-items:center;padding:14px 16px}
  .cr-entete{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;padding:10px 16px}
  .cr-etapes{display:grid;grid-template-columns:repeat(11,minmax(0,1fr));align-items:center}
  @media(max-width:900px){.cr-entete{display:none}.cr-ligne{grid-template-columns:1fr;gap:10px}}
`;

// ── Cloche de notifications Invest (sur le modèle de la Rénovation) ──
function Cloche({ T }) {
  const groupes = [
    ["En retard", RED, AlertTriangle, [["Relancer la banque pour l'accord de principe", "Julien Exemple-Martin · Financement · 3 j de retard"], ["Récupérer l'avis d'imposition", "Karim Démo-Lefèvre · Collecte · 4 j de retard"]]],
    ["Bloqué", RED, Lock, [["Dossier bloqué depuis 9 jours", "Karim Démo-Lefèvre · avis d'imposition manquant"]]],
    ["Aujourd'hui", ORANGE, Clock, [["Présenter la stratégie au client", "Nicolas Exemple-Petit · Stratégie"]]],
    ["Confié par un collègue", BLUE, Users, [["Préparer la réunion partenaires banques", "De Tom · pour le 4 déc."]]],
  ];
  return <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.35)", zIndex: 95, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 16px" }}>
    <div style={{ width: "min(560px,100%)", background: T.card, borderRadius: 16, boxShadow: "0 20px 50px rgba(15,23,42,.3)", overflow: "hidden", fontFamily: "Inter, sans-serif" }}>
      <div style={{ padding: "16px 20px", borderBottom: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 800, fontSize: 17, color: T.text }}><Ic as={Bell} size={18} />Notifications <span style={{ background: RED, color: "#fff", borderRadius: 99, fontSize: 12, padding: "1px 8px" }}>5</span></div>
        <div style={{ display: "flex", gap: 8 }}><button className="inv-btn inv-btn-out inv-btn-sm">Tout marquer comme lu</button><button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={X} size={13} /></button></div>
      </div>
      <div style={{ padding: "8px 20px 16px", maxHeight: 520, overflowY: "auto" }}>
        {groupes.map(([titre, c, ic, items]) => <div key={titre}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 800, color: c, textTransform: "uppercase", letterSpacing: .6, margin: "14px 0 6px" }}><Ic as={ic} size={13} />{titre} · {items.length}</div>
          {items.map(([t, s]) => <div key={t} style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 12px", borderRadius: 10, border: `1px solid ${c}30`, background: c + "0a", marginBottom: 6 }}>
            <span style={{ width: 8, height: 8, borderRadius: 99, background: c }} />
            <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 700, fontSize: 14, color: T.text }}>{t}</div><div style={{ fontSize: 12.5, color: T.textSub }}>{s}</div></div>
            <Ic as={ChevronRight} size={15} color={T.textMuted} />
          </div>)}
        </div>)}
      </div>
      <div style={{ padding: "12px 20px", borderTop: `1px solid ${T.border}`, display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: T.textSub, background: T.input }}>
        <Ic as={Smartphone} size={16} />Recevoir aussi ces alertes sur mon téléphone, sauf entre 20 h et 7 h
        <span style={{ marginLeft: "auto", width: 34, height: 20, borderRadius: 99, background: GREEN, position: "relative" }}><span style={{ position: "absolute", right: 2, top: 2, width: 16, height: 16, borderRadius: 99, background: "#fff" }} /></span>
      </div>
    </div>
  </div>;
}

// ── Fiche client (commune) ──
function Fiche({ T }) {
  const d = DOSSIERS[0];
  const champs = [["Budget", "320 000 €", "fiche client"], ["Apport", "40 000 €"], ["Capacité bancaire", "En attente de la banque", null, true], ["Secteur", "Ville-Exemple"], ["Objectif", "Locatif meublé"], ["Bien visé", "12 rue Fictive · 185 000 €"]];
  return <div style={{ position: "fixed", inset: 0, background: T.bg, zIndex: 90, overflowY: "auto", fontFamily: "Inter, sans-serif" }}>
    <div style={{ maxWidth: 1180, margin: "0 auto", padding: "24px 28px" }}>
      <Bandeau titre={"— fiche client"} />
      <div style={{ fontSize: 13, color: T.textMuted }}>Clients › Julien Exemple-Martin</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", margin: "6px 0 16px" }}>
        <div><div style={{ fontSize: 26, fontWeight: 800, color: T.text }}>Julien Exemple-Martin</div>
          <div style={{ fontSize: 13.5, color: T.textSub, marginTop: 2 }}>Actif · Conseiller : Matthieu · <span style={{ color: ORANGE, fontWeight: 600 }}>téléphone et e-mail à compléter</span></div></div>
        <div style={{ display: "flex", gap: 8 }}><button className="inv-btn inv-btn-out inv-btn-sm">+ Note</button><button className="inv-btn inv-btn-gold inv-btn-sm"><Ic as={Phone} size={13} />Appeler</button></div>
      </div>
      <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, padding: 18, boxShadow: T.shadowSm }}>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}><div style={{ fontWeight: 800, color: T.text }}>Acquisition locatif · INV-2026-014</div><span style={{ fontSize: 13, color: T.textMuted }}>Le même parcours en 11 étapes que la vue Avancement</span></div>
        <div className="cr-etapes" style={{ marginTop: 14 }}>{ETAPES.map((e, i) => <div key={e} style={{ display: "grid", justifyItems: "center", gap: 6, position: "relative" }}>
          {i > 0 && <span style={{ position: "absolute", left: "-50%", right: "50%", top: 10, height: 2, background: i <= d.cur ? GREEN : T.border }} />}
          <span style={{ position: "relative", background: T.card, borderRadius: 99 }}><Pastille i={i} d={d} T={T} /></span>
          <span style={{ fontSize: 11.5, color: i === d.cur ? T.text : T.textMuted, fontWeight: i === d.cur ? 800 : 500 }}>{e}</span></div>)}</div>
        <div style={{ marginTop: 16, padding: 12, borderRadius: 10, background: RED + "0d", border: `1px solid ${RED}33`, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <Ic as={AlertTriangle} size={16} color={RED} /><span style={{ fontWeight: 700, color: T.text }}>Relancer la banque pour l'accord de principe</span><span style={{ color: RED, fontWeight: 700 }}>3 j de retard</span><span style={{ color: T.textMuted }}>· la main : Banque Exemple</span>
          <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}><button className="inv-btn inv-btn-gold inv-btn-sm">C'est fait</button><button className="inv-btn inv-btn-out inv-btn-sm">Reporter</button></span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginTop: 16 }}>
          {champs.map(([l, v, src, att]) => <div key={l} style={{ border: `1px solid ${T.border}`, borderRadius: 10, padding: "10px 12px" }}>
            <div style={{ fontSize: 12, color: T.textMuted, fontWeight: 600 }}>{l}</div>
            <div style={{ fontWeight: 700, color: att ? VIOLET : T.text, marginTop: 3 }}>{v}</div>
            {src && <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 2 }}>repris de la {src}</div>}
          </div>)}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16, marginTop: 16 }}>
        <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, padding: 18 }}>
          <div style={{ fontWeight: 800, color: T.text, marginBottom: 10 }}>Documents · 2 / 6 reçus</div>
          {[["Pièce d'identité", "Reçu", GREEN], ["Dernier avis d'imposition", "Demandé le 25/11", ORANGE], ["Relevés de comptes (3 mois)", "Reçu", GREEN], ["Dossier de solvabilité", "À demander", T.textMuted]].map(([l, s, c], i) =>
            <div key={l} style={{ display: "flex", justifyContent: "space-between", padding: "9px 10px", background: i % 2 ? "rgba(15,23,42,.035)" : "transparent", borderRadius: 8, fontSize: 14 }}><span style={{ color: T.text }}>{l}</span><span style={{ color: c, fontWeight: 700 }}>{s} ▾</span></div>)}
          <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 8 }}>Un seul statut par pièce, modifiable d'un clic.</div>
        </div>
        <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 14, padding: 18 }}>
          <div style={{ fontWeight: 800, color: T.text, marginBottom: 10 }}>Activité récente</div>
          {[["30 nov.", "Appel", "Banque : dossier complet, réponse sous 48 h."], ["29 nov.", "Étape", "Financement : la main passe à la banque."], ["20 nov.", "RDV", "Signature du mandat de recherche."], ["12 nov.", "E-mail", "Envoi de la sélection de 3 biens."]].map(([q, t, r], i) =>
            <div key={q} style={{ display: "grid", gridTemplateColumns: "64px 1fr", gap: 10, padding: "9px 10px", background: i % 2 ? "rgba(15,23,42,.035)" : "transparent", borderRadius: 8, fontSize: 13.5 }}><span style={{ color: T.textMuted }}>{q}</span><span style={{ color: T.text }}><b>{t}</b> — {r}</span></div>)}
        </div>
      </div>
    </div>
    <style>{CSS_TABLE}</style>
  </div>;
}

// ═════════════════════════════════ PROPOSITION A ═════════════════════════════════
function PropositionA({ T }) {
  return <div className="cA" style={{ padding: "26px 30px", maxWidth: 1600, margin: "0 auto", fontFamily: "Inter, sans-serif" }}>
    <Bandeau titre="1 — Invest épuré" />
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
      <div><div style={{ fontSize: 26, fontWeight: 800, color: T.text }}>Clients</div>
        <div style={{ color: T.textSub, fontSize: 14, marginTop: 2 }}>6 dossiers en cours · <span style={{ color: RED, fontWeight: 700 }}>2 en retard</span> · 1 bloqué</div></div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <div className="cA-rech" style={{ display: "flex", alignItems: "center", gap: 8, border: `1.5px solid ${T.inputBorder}`, background: T.card, borderRadius: 10, padding: "7px 12px", color: T.textMuted, fontSize: 14, width: 240 }}><Ic as={Search} size={14} />Rechercher un client…</div>
        <button className="inv-btn inv-btn-out inv-btn-sm"><Ic as={SlidersHorizontal} size={13} />Filtres</button>
        <button className="inv-btn inv-btn-gold inv-btn-sm"><Ic as={Plus} size={14} />Nouveau client</button>
      </div>
    </div>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", margin: "18px 0 14px" }}>
      <div className="cA-seg" style={{ background: T.input, border: `1px solid ${T.border}` }}>{["Avancement", "Liste des clients", "Actions"].map((l, i) => <button key={l} style={{ background: i === 0 ? T.card : "transparent", color: i === 0 ? T.text : T.textSub, boxShadow: i === 0 ? T.shadowSm : "none" }}>{l}{i === 2 && <span style={{ marginLeft: 6, background: RED, color: "#fff", borderRadius: 99, fontSize: 11, padding: "0 6px" }}>2</span>}</button>)}</div>
      <Legende T={T} />
    </div>
    <Avancement T={T} style="A" />
    <div style={{ marginTop: 10, fontSize: 13, color: T.textMuted }}>Trait rouge à gauche : en retard ou bloqué · trait orange : à faire aujourd'hui. Les 11 étapes sont toutes visibles.</div>
    {FICHE && <Fiche T={T} />}
    {CLOCHE && <Cloche T={T} />}
    <style>{`
      .cA-seg{display:inline-flex;padding:3px;border-radius:10px;gap:2px}
      .cA-seg button{font-family:inherit;font-size:13.5px;font-weight:600;border:none;border-radius:8px;padding:6px 14px;cursor:pointer}
      @media(max-width:900px){.cA{padding:16px!important}.cA-rech{width:100%!important}}
      ${CSS_TABLE}
    `}</style>
  </div>;
}

// ═════════════════════════════ PROPOSITION B (style Rénovation, même contenu) ═════════════════════════════
const OMBRE = "0 1px 2px rgba(15,23,42,.06), 0 4px 14px rgba(15,23,42,.06)";
function Tuile({ label, value, icon, color, T }) {
  return <div style={{ background: `linear-gradient(155deg, ${color}12, ${T.card} 60%)`, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: OMBRE, padding: "14px 16px", display: "flex", alignItems: "center", gap: 12 }}>
    <div className="cB-ico" style={{ width: 42, height: 42, borderRadius: 12, background: `linear-gradient(135deg, ${color}, ${color}c0)`, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 5px 14px ${color}55`, flexShrink: 0 }}><Ic as={icon} size={21} /></div>
    <div><div style={{ fontSize: 10.5, color: T.textMuted, textTransform: "uppercase", letterSpacing: 1, fontWeight: 700 }}>{label}</div><div style={{ fontSize: 24, fontWeight: 800, color: T.text, lineHeight: 1.15 }}>{value}</div></div>
  </div>;
}
function PropositionB({ T }) {
  return <div className="cB" style={{ padding: "26px 30px", maxWidth: 1600, margin: "0 auto", fontFamily: "Inter, sans-serif" }}>
    <Bandeau titre="2 — Style Rénovation, même contenu" />
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
      <div><div style={{ fontSize: 26, fontWeight: 800, color: T.text }}>CRM</div><div style={{ color: T.textSub, fontSize: 14, marginTop: 2 }}>Clients, avancement des dossiers et actions</div></div>
      <button className="inv-btn inv-btn-gold inv-btn-sm"><Ic as={Plus} size={14} />Nouveau client</button>
    </div>
    <div className="cB-tuiles">
      <Tuile label="Clients" value="12" icon={Users} color={BLUE} T={T} />
      <Tuile label="Actifs" value="7" icon={Briefcase} color={GREEN} T={T} />
      <Tuile label="En recherche" value="4" icon={Target} color={VIOLET} T={T} />
      <Tuile label="En attente / pause" value="0" icon={Hourglass} color={"#64748b"} T={T} />
      <Tuile label="Dossiers terminés" value="0" icon={FileText} color={GOLD} T={T} />
      <Tuile label="Actions en retard" value="2" icon={AlertTriangle} color={RED} T={T} />
    </div>
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: OMBRE, padding: "12px 16px", margin: "18px 0", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
      <div style={{ display: "flex", gap: 4, background: T.input, borderRadius: 10, padding: 3, maxWidth: "100%", overflowX: "auto" }}>{["Avancement", "Synthèse", "Actions & planning"].map((l, i) => <span key={l} style={{ fontSize: 13.5, fontWeight: 600, padding: "6px 12px", whiteSpace: "nowrap", borderRadius: 8, background: i === 0 ? T.card : "transparent", color: i === 0 ? T.text : T.textSub, boxShadow: i === 0 ? T.shadowSm : "none" }}>{l}</span>)}</div>
      <span style={{ display: "flex", alignItems: "center", gap: 8, border: `1.5px solid ${T.inputBorder}`, borderRadius: 10, padding: "6px 12px", color: T.textMuted, fontSize: 14, flex: "1 1 200px" }}><Ic as={Search} size={14} />Rechercher un client ou un dossier…</span>
      {["Mes dossiers", "Conseiller ▾", "Étape ▾", "Budget ▾", "Alertes ▾"].map((l, i) => <span key={l} className={i ? "cB-desk" : ""} style={{ fontSize: 13, fontWeight: 600, padding: "6px 10px", borderRadius: 8, color: T.textSub, border: `1px solid ${T.border}` }}>{l}</span>)}
    </div>
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: OMBRE, overflow: "hidden" }}>
      <div style={{ padding: "14px 20px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: `1px solid ${T.border}`, flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}><div style={{ width: 28, height: 28, borderRadius: 8, background: BLUE + "22", color: BLUE, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic as={CalendarDays} size={16} /></div>
          <div style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: 1.2, textTransform: "uppercase", color: T.textSub }}>Avancement des dossiers · 6</div></div>
        <Legende T={T} />
      </div>
      <div style={{ padding: 12 }}><Avancement T={T} style="B" /></div>
    </div>
    {FICHE && <Fiche T={T} />}
    {CLOCHE && <Cloche T={T} />}
    <style>{`
      .cB-tuiles{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px}
      @media(max-width:1180px){.cB-tuiles{grid-template-columns:repeat(3,minmax(0,1fr))}}
      @media(max-width:900px){.cB{padding:16px!important}.cB-tuiles{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.cB-tuiles>div{padding:10px 12px!important;gap:10px!important}.cB-desk{display:none!important}.cB-ico{width:34px!important;height:34px!important}}
      ${CSS_TABLE}
    `}</style>
  </div>;
}

export default function CrmMaquette(props) {
  if (V === "A") return <PropositionA {...props} />;
  if (V === "B") return <PropositionB {...props} />;
  return <Original {...props} />;
}
