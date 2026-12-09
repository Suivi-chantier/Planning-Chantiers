// ChecklistTodosChantiers — check-list / to-do de Notes & To-do rattachées à
// un ou plusieurs chantiers (planning_config « bloc_todos », champ chantier_id).
// Partagée par :
//   • la page Opération (Tableau de bord, « Localisation et notes ») : to-do des
//     logements de l'opération ;
//   • la fiche chantier (Tableau de bord) : to-do de CE chantier (projet
//     refonte-page-operation-fiche-chantier, tâche 7).
// Cocher / ajouter passe par les mêmes fonctions que Notes & To-do et la bulle
// « Mes tâches » (todosDonnees.js, tableauDeBordOperation.mjs). Aucune nouvelle
// liste, aucun nouveau droit : le contenu n'est montré qu'à ceux qui ont la
// page Notes & To-do (peutVoirTodos = canAccess(role, "notes-todo"), App.jsx).
// Une erreur de lecture est affichée en clair, jamais confondue avec une liste vide.
import React, { useState, useEffect, useMemo, useCallback } from "react";
import { FONT, RADIUS } from "../constants";
import { Icon } from "../ui";
import { CARD_SHADOW, MobileEmptyState } from "../mobileUI";
import { todosOperation, estEnRetard, nouvelleTodo, patchCoche } from "./tableauDeBordOperation.js";
import { chargerTodos, modifierTodos } from "./todosDonnees.js";
import { getAssignes, ECHEANCE_TYPES, echeanceLabel, computeEcheanceDate, envoyerEmailsTerminee } from "../todoUtils";
import { ListChecks, Check, Plus, ChevronDown, ChevronRight, User, Calendar } from "lucide-react";

const PRIORITES = [
  { id: "haute", label: "Haute", color: "#e05c5c" },
  { id: "normale", label: "Normale", color: "#5B8AF5" },
  { id: "basse", label: "Basse", color: "#50c878" },
];

const jourISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dateFR = (iso) => {
  if (!iso) return "";
  const [a, m, j] = String(iso).slice(0, 10).split("-");
  return a && m && j ? `${j}/${m}/${a}` : String(iso);
};

// Libellés selon la portée : une opération (plusieurs logements) ou un chantier.
const TEXTES = {
  operation: {
    titre: "Check-list / to-do des logements",
    vide: "Aucune to-do pour cette opération.",
    toutesFaites: "Toutes les to-do de l'opération sont faites.",
  },
  chantier: {
    titre: "Check-list / to-do du chantier",
    vide: "Aucune to-do pour ce chantier.",
    toutesFaites: "Toutes les to-do du chantier sont faites.",
  },
};

function TitreSection({ icone, children, T }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.xs.size, fontWeight: 800, letterSpacing: .8, textTransform: "uppercase", color: T.textMuted, marginBottom: 8 }}>
      <Icon as={icone} size={13}/> {children}
    </div>
  );
}

// chantiers : [{ id, nom }]. Sur la fiche chantier (portee « chantier », un seul
// chantier), la to-do ajoutée lui est rattachée d'office : pas de choix du logement.
export default function ChecklistTodosChantiers({ T, acc, chantiers = [], portee = "operation", peutVoirTodos = false, profil = null }) {
  const border = T.border, text = T.text, textSub = T.textSub, textMuted = T.textMuted;
  const carte = { background: T.surface, border: `1px solid ${border}`, borderRadius: 16, boxShadow: CARD_SHADOW, padding: "14px 16px" };
  const textes = TEXTES[portee] || TEXTES.operation;
  const ids = chantiers.map((c) => c.id).join("|");
  const nomDe = (id, repli) => chantiers.find((c) => c.id === id)?.nom || repli || id;
  const seul = portee === "chantier" && chantiers.length === 1 ? chantiers[0] : null;

  // ── To-do des chantiers ──
  const [todos, setTodos] = useState({ charge: false, liste: [], erreur: null });
  const [ecriture, setEcriture] = useState({ enCours: false, message: null, ton: null });
  const [voirFaites, setVoirFaites] = useState(false);
  const [saisie, setSaisie] = useState({ texte: "", chantierId: "", priorite: "normale", echType: "", echDate: "" });
  const recharger = useCallback(async () => {
    const r = await chargerTodos();
    setTodos({ charge: true, liste: r.todos || [], erreur: r.erreur });
  }, []);
  useEffect(() => { if (peutVoirTodos) recharger(); }, [peutVoirTodos, recharger]);
  const today = jourISO();
  const { ouvertes, faites } = useMemo(
    () => todosOperation(todos.liste, ids ? ids.split("|") : [], today),
    [todos.liste, ids, today]);

  const monEmail = profil?.email || null;
  const monNom = profil?.nom || profil?.email || "Quelqu'un";

  const cocher = async (todo) => {
    if (ecriture.enCours) return;
    const devientFait = !todo.fait;
    const patch = patchCoche(devientFait, { email: monEmail, nom: monNom, maintenant: new Date().toISOString() });
    setEcriture({ enCours: true, message: null, ton: null });
    const r = await modifierTodos((base) => base.map((t) => (t.id === todo.id ? { ...t, ...patch } : t)));
    if (r.erreur) {
      setEcriture({ enCours: false, message: `To-do non enregistrée : ${r.erreur}`, ton: "erreur" });
      recharger();
      return;
    }
    setTodos({ charge: true, liste: r.todos, erreur: null });
    setEcriture({ enCours: false, message: null, ton: null });
    if (devientFait) {
      // Même règle que Notes & To-do : les autres assignés sont prévenus.
      try {
        const m = await envoyerEmailsTerminee({ todo, acteurEmail: monEmail, acteurNom: monNom });
        if (m.envoyes > 0 || m.echecs > 0) {
          setEcriture({ enCours: false, ton: m.ok ? "ok" : "alerte",
            message: m.ok ? `${m.envoyes} assigné${m.envoyes > 1 ? "s" : ""} prévenu${m.envoyes > 1 ? "s" : ""} par e-mail.` : `${m.echecs} e-mail(s) de clôture non envoyé(s).` });
        }
      } catch (e) {
        setEcriture({ enCours: false, ton: "alerte", message: `E-mail de clôture non envoyé : ${e?.message || e}` });
      }
    }
  };

  const ajouter = async () => {
    const ch = chantiers.find((c) => c.id === (seul ? seul.id : saisie.chantierId));
    if (!saisie.texte.trim() || !ch || ecriture.enCours) return;
    const date_limite = saisie.echType === "date" ? (saisie.echDate || null) : computeEcheanceDate(saisie.echType);
    const todo = nouvelleTodo({
      id: Math.random().toString(36).slice(2),
      maintenant: new Date().toISOString(),
      texte: saisie.texte, priorite: saisie.priorite, assignes: [],
      date_limite, echeance_type: date_limite ? (saisie.echType || null) : null,
      note: "", chantier: ch, auteurEmail: monEmail, auteurNom: monNom,
    });
    setEcriture({ enCours: true, message: null, ton: null });
    const r = await modifierTodos((base) => [todo, ...base]);
    if (r.erreur) {
      setEcriture({ enCours: false, message: `To-do non enregistrée : ${r.erreur}`, ton: "erreur" });
      return;
    }
    setTodos({ charge: true, liste: r.todos, erreur: null });
    setSaisie((s) => ({ ...s, texte: "", echType: "", echDate: "" }));
    setEcriture({ enCours: false, message: `To-do ajoutée sur ${ch.nom}.`, ton: "ok" });
  };

  const chantierChoisi = seul ? seul.id : saisie.chantierId;

  const champ = {
    padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${border}`, background: T.inputBg || T.card,
    color: text, fontFamily: "inherit", fontSize: FONT.sm.size, outline: "none", minWidth: 0,
  };

  const ligneTodo = (t) => {
    const retard = estEnRetard(t, today);
    const assignes = getAssignes(t);
    const prio = PRIORITES.find((p) => p.id === t.priorite);
    const st = Array.isArray(t.sous_taches) ? t.sous_taches : [];
    return (
      <div key={t.id} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "9px 0", borderBottom: `1px solid ${border}` }}>
        <button type="button" onClick={() => cocher(t)} disabled={ecriture.enCours}
          aria-label={t.fait ? `Remettre à faire : ${t.texte}` : `Marquer comme faite : ${t.texte}`}
          title={t.fait ? "Remettre à faire" : "Marquer comme faite"}
          style={{
            width: 22, height: 22, flexShrink: 0, marginTop: 1, borderRadius: 6, cursor: ecriture.enCours ? "wait" : "pointer",
            border: `2px solid ${t.fait ? "#22c55e" : border}`, background: t.fait ? "#22c55e" : "transparent",
            color: "#fff", display: "inline-flex", alignItems: "center", justifyContent: "center", padding: 0,
          }}>
          {t.fait && <Icon as={Check} size={13}/>}
        </button>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: FONT.sm.size, fontWeight: 600, color: t.fait ? textMuted : text, textDecoration: t.fait ? "line-through" : "none", overflowWrap: "anywhere" }}>{t.texte}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "3px 10px", marginTop: 3, fontSize: FONT.xs.size + 1, color: textMuted }}>
            {!seul && <span style={{ fontWeight: 700, color: textSub }}>{nomDe(t.chantier_id, t.chantier_nom)}</span>}
            {!t.fait && prio && prio.id !== "normale" && <span style={{ color: prio.color, fontWeight: 700 }}>Priorité {prio.label.toLowerCase()}</span>}
            {!t.fait && (t.date_limite ? (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 3, color: retard ? "#e15a5a" : textMuted, fontWeight: retard ? 800 : 500 }}>
                <Icon as={Calendar} size={11}/>{retard ? "En retard — " : ""}{t.echeance_type && t.echeance_type !== "date" ? `${echeanceLabel(t.echeance_type)} (${dateFR(t.date_limite)})` : dateFR(t.date_limite)}
              </span>
            ) : <span>Pas d'échéance</span>)}
            {!t.fait && (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                <Icon as={User} size={11}/>{assignes.length > 0 ? assignes.map((a) => a.nom).join(", ") : "personne assignée"}
              </span>
            )}
            {st.length > 0 && <span>{st.filter((s) => s.fait).length}/{st.length} sous-tâche{st.length > 1 ? "s" : ""}</span>}
            {t.fait && <span>Faite{t.fait_le ? ` le ${dateFR(t.fait_le)}` : ""}{t.fait_par_nom ? ` par ${t.fait_par_nom}` : ""}</span>}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div style={carte}>
      <style>{"@media(max-width:768px) { .pops-todo-form > * { flex: 1 1 100% !important; } }"}</style>
      <TitreSection icone={ListChecks} T={T}>{textes.titre}</TitreSection>
      {!peutVoirTodos ? (
        <div style={{ fontSize: FONT.sm.size, color: textMuted }}>La check-list est réservée aux profils qui ont accès à la page Notes & To-do.</div>
      ) : !todos.charge ? (
        <div style={{ fontSize: FONT.sm.size, color: textMuted, fontStyle: "italic" }}>Chargement des to-do…</div>
      ) : todos.erreur ? (
        <div style={{ fontSize: FONT.sm.size, color: "#e15a5a", fontWeight: 600 }}>
          To-do illisibles : {todos.erreur}.{" "}
          <button type="button" onClick={recharger} style={{ background: "transparent", border: "none", padding: 0, color: acc.accent, textDecoration: "underline", cursor: "pointer", fontFamily: "inherit", fontSize: "inherit", fontWeight: 700 }}>Réessayer</button>
        </div>
      ) : (
        <>
          {/* État vide du kit partagé (tâche 10 du projet de refonte). */}
          {ouvertes.length === 0 && faites.length === 0 && (
            <MobileEmptyState T={T} icon={ListChecks} title={textes.vide}
              hint={chantiers.length > 0 ? "Ajoutez la première ci-dessous : elle apparaîtra aussi dans Notes & To-do." : undefined}/>
          )}
          {ouvertes.length === 0 && faites.length > 0 && (
            <div style={{ fontSize: FONT.sm.size, color: "#22c55e", fontWeight: 600, marginBottom: 8 }}>{textes.toutesFaites}</div>
          )}
          {ouvertes.map(ligneTodo)}
          {faites.length > 0 && (
            <>
              <button type="button" onClick={() => setVoirFaites((v) => !v)} style={{
                marginTop: 8, background: "transparent", border: "none", padding: 0, color: textSub, cursor: "pointer",
                fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 4,
              }}>
                <Icon as={voirFaites ? ChevronDown : ChevronRight} size={13}/>
                {voirFaites ? "Masquer" : "Voir"} les {faites.length} to-do faite{faites.length > 1 ? "s" : ""}
              </button>
              {voirFaites && faites.map(ligneTodo)}
            </>
          )}

          {chantiers.length > 0 && (
            <div className="pops-todo-form" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12, paddingTop: 12, borderTop: `1px dashed ${border}` }}>
              <input value={saisie.texte} onChange={(e) => setSaisie((s) => ({ ...s, texte: e.target.value }))}
                onKeyDown={(e) => { if (e.key === "Enter") ajouter(); }}
                placeholder="Nouvelle to-do…" aria-label="Texte de la nouvelle to-do"
                style={{ ...champ, flex: "2 1 220px" }}/>
              {!seul && (
                <select value={saisie.chantierId} onChange={(e) => setSaisie((s) => ({ ...s, chantierId: e.target.value }))}
                  aria-label="Logement de la to-do" style={{ ...champ, flex: "1 1 160px", color: saisie.chantierId ? text : textMuted }}>
                  <option value="">Logement…</option>
                  {chantiers.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
                </select>
              )}
              <select value={saisie.priorite} onChange={(e) => setSaisie((s) => ({ ...s, priorite: e.target.value }))}
                aria-label="Priorité" style={{ ...champ, flex: "0 1 120px" }}>
                {PRIORITES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
              <select value={saisie.echType} onChange={(e) => setSaisie((s) => ({ ...s, echType: e.target.value }))}
                aria-label="Échéance" style={{ ...champ, flex: "1 1 150px" }}>
                <option value="">Pas d'échéance</option>
                {ECHEANCE_TYPES.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
              </select>
              {saisie.echType === "date" && (
                <input type="date" value={saisie.echDate} onChange={(e) => setSaisie((s) => ({ ...s, echDate: e.target.value }))}
                  aria-label="Date limite" style={{ ...champ, flex: "0 1 150px" }}/>
              )}
              <button type="button" onClick={ajouter} disabled={!saisie.texte.trim() || !chantierChoisi || ecriture.enCours}
                title={!chantierChoisi ? "Choisissez le logement de la to-do" : "Ajouter la to-do"}
                style={{
                  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "8px 14px",
                  borderRadius: RADIUS.md, border: "none", fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800,
                  background: !saisie.texte.trim() || !chantierChoisi || ecriture.enCours ? textMuted : acc.accent,
                  color: acc.onAccent, cursor: !saisie.texte.trim() || !chantierChoisi || ecriture.enCours ? "not-allowed" : "pointer",
                }}>
                <Icon as={Plus} size={14}/> {ecriture.enCours ? "Enregistrement…" : "Ajouter"}
              </button>
              <div style={{ flex: "1 1 100%", fontSize: FONT.xs.size, color: textMuted }}>
                {seul ? `La to-do s'ajoute à la page Notes & To-do, rattachée à ${seul.nom}.` : "La to-do s'ajoute à la page Notes & To-do, rattachée au logement choisi."} Pour l'assigner à quelqu'un, ouvrez-la dans Notes & To-do.
              </div>
            </div>
          )}
          {ecriture.message && (
            <div style={{ marginTop: 8, fontSize: FONT.xs.size + 1, fontWeight: 600,
              color: ecriture.ton === "erreur" ? "#e15a5a" : ecriture.ton === "alerte" ? "#b97a10" : "#15803d" }}>
              {ecriture.message}
            </div>
          )}
        </>
      )}
    </div>
  );
}
