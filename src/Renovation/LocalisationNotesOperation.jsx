// LocalisationNotesOperation — Tableau de bord de la page Opération, partie
// « 4. Localisation et notes » (projet refonte-page-operation-fiche-chantier,
// tâche 3) :
//   • Localisation : adresse de l'opération, même carte que la fiche chantier
//     (CarteLocalisation) ; adresse absente → « Adresse non renseignée ».
//   • Notes : les « Notes du chantier » de chaque logement (table
//     chantier_notes, lecture seule, regroupées par logement). L'édition reste
//     sur la fiche chantier. Aucun nouveau stockage.
//   • Check-list / to-do : les to-do de Notes & To-do rattachées aux logements
//     de l'opération (planning_config « bloc_todos »). Cocher / ajouter passe
//     par les mêmes fonctions que Notes & To-do et la bulle « Mes tâches »
//     (todosDonnees.js, tableauDeBordOperation.mjs). Une to-do sans chantier
//     n'apparaît pas ici.
// Droits : rien de nouveau. Les notes ne sont montrées qu'à ceux qui ouvrent
// les fiches chantier ; les to-do qu'à ceux qui ont la page Notes & To-do.
import React, { useState, useEffect, useMemo, useCallback } from "react";
import { supabase } from "../supabase";
import { FONT, RADIUS } from "../constants";
import { Icon } from "../ui";
import { CARD_SHADOW } from "../mobileUI";
import CarteLocalisation from "./CarteLocalisation.jsx";
import { notesParLogement, todosOperation, estEnRetard, nouvelleTodo, patchCoche } from "./tableauDeBordOperation.js";
import { chargerTodos, modifierTodos } from "./todosDonnees.js";
import { getAssignes, ECHEANCE_TYPES, echeanceLabel, computeEcheanceDate, envoyerEmailsTerminee } from "../todoUtils";
import { MapPin, StickyNote, ListChecks, Check, Plus, ChevronDown, ChevronRight, User, Calendar, ExternalLink } from "lucide-react";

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

function TitreSection({ icone, children, T }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.xs.size, fontWeight: 800, letterSpacing: .8, textTransform: "uppercase", color: T.textMuted, marginBottom: 8 }}>
      <Icon as={icone} size={13}/> {children}
    </div>
  );
}

export default function LocalisationNotesOperation({ T, acc, op, chantiersOp = [], onOpenChantier = null, peutVoirTodos = false, profil = null }) {
  const border = T.border, text = T.text, textSub = T.textSub, textMuted = T.textMuted;
  const carte = { background: T.surface, border: `1px solid ${border}`, borderRadius: 14, boxShadow: CARD_SHADOW, padding: "14px 16px" };
  const ids = chantiersOp.map((c) => c.id).join("|");
  const nomDe = (id, repli) => chantiersOp.find((c) => c.id === id)?.nom || repli || id;
  const peutVoirNotes = !!onOpenChantier;

  // ── Notes des logements (lecture seule) ──
  const [notes, setNotes] = useState({ cle: "", lignes: null, erreur: null });
  useEffect(() => {
    if (!ids || !peutVoirNotes) return undefined;
    let actif = true;
    supabase.from("chantier_notes").select("chantier_id, contenu, updated_at").in("chantier_id", ids.split("|"))
      .then(({ data, error }) => {
        if (actif) setNotes({ cle: ids, lignes: error ? null : (data || []), erreur: error ? (error.message || String(error)) : null });
      }, (e) => { if (actif) setNotes({ cle: ids, lignes: null, erreur: e?.message || String(e) }); });
    return () => { actif = false; };
  }, [ids, peutVoirNotes]);
  const notesChargees = notes.cle === ids;
  const regroupees = useMemo(() => notesParLogement(chantiersOp, notes.lignes || []), [chantiersOp, notes.lignes]);

  // ── To-do des logements ──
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
    const ch = chantiersOp.find((c) => c.id === saisie.chantierId);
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

  const lienFiche = (id, libelle) => (onOpenChantier ? (
    <button type="button" onClick={() => onOpenChantier(id)} style={{
      background: "transparent", border: "none", padding: 0, color: acc.accent, cursor: "pointer",
      fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 4,
    }}><Icon as={ExternalLink} size={11}/>{libelle}</button>
  ) : null);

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
            <span style={{ fontWeight: 700, color: textSub }}>{nomDe(t.chantier_id, t.chantier_nom)}</span>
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
    <div style={{ marginBottom: 16 }}>
      <div className="pops-locnotes" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
        <style>{"@media(max-width:768px) { .pops-locnotes { grid-template-columns: 1fr !important; } .pops-todo-form > * { flex: 1 1 100% !important; } }"}</style>
        {/* ── Localisation ── */}
        <div style={carte}>
          <TitreSection icone={MapPin} T={T}>Localisation</TitreSection>
          {op.adresse ? (
            <>
              <div style={{ fontSize: FONT.sm.size, fontWeight: 600, color: text }}>{op.adresse}</div>
              <CarteLocalisation T={T} acc={acc} adresse={op.adresse}/>
            </>
          ) : (
            <div style={{ fontSize: FONT.sm.size, color: "#f5a623", fontWeight: 600 }}>
              Adresse non renseignée.
              <div style={{ color: textMuted, fontWeight: 500, marginTop: 4 }}>L'adresse de l'opération se règle dans Réglages → Opérations.</div>
            </div>
          )}
        </div>

        {/* ── Notes des logements ── */}
        <div style={carte}>
          <TitreSection icone={StickyNote} T={T}>Notes des logements</TitreSection>
          {!peutVoirNotes ? (
            <div style={{ fontSize: FONT.sm.size, color: textMuted }}>Les notes se lisent sur les fiches chantier, auxquelles votre profil n'a pas accès.</div>
          ) : !notesChargees ? (
            <div style={{ fontSize: FONT.sm.size, color: textMuted, fontStyle: "italic" }}>Chargement des notes…</div>
          ) : notes.erreur ? (
            <div style={{ fontSize: FONT.sm.size, color: "#e15a5a", fontWeight: 600 }}>Notes illisibles : {notes.erreur}</div>
          ) : (
            <>
              {regroupees.avecNote.length === 0 && (
                <div style={{ fontSize: FONT.sm.size, color: textMuted }}>Aucune note sur les logements de cette opération.</div>
              )}
              {regroupees.avecNote.map((n) => (
                <div key={n.chantierId} style={{ padding: "8px 0", borderBottom: `1px solid ${border}` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: FONT.sm.size, fontWeight: 800, color: text }}>
                      <span style={{ width: 8, height: 8, borderRadius: 3, background: n.couleur || "#888" }}/>{n.nom}
                    </span>
                    {lienFiche(n.chantierId, "Modifier sur la fiche")}
                  </div>
                  <div style={{ fontSize: FONT.sm.size, color: textSub, whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 160, overflowY: "auto" }}>{n.texte}</div>
                  {n.majLe && <div style={{ fontSize: FONT.xs.size, color: textMuted, marginTop: 3 }}>Mise à jour le {dateFR(n.majLe)}</div>}
                </div>
              ))}
              {regroupees.avecNote.length > 0 && regroupees.sansNote.length > 0 && (
                <div style={{ fontSize: FONT.xs.size + 1, color: textMuted, marginTop: 6 }}>
                  Sans note : {regroupees.sansNote.map((s) => s.nom).join(", ")}.
                </div>
              )}
              {regroupees.avecNote.length === 0 && chantiersOp.length > 0 && (
                <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, color: textMuted }}>
                  Les notes s'écrivent dans la section « Notes du chantier » de chaque fiche.{" "}
                  {lienFiche(chantiersOp[0].id, `Ouvrir la fiche de ${chantiersOp[0].nom}`)}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* ── Check-list / to-do des logements ── */}
      <div style={carte}>
        <TitreSection icone={ListChecks} T={T}>Check-list / to-do des logements</TitreSection>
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
            {ouvertes.length === 0 && faites.length === 0 && (
              <div style={{ fontSize: FONT.sm.size, color: textMuted, marginBottom: 8 }}>Aucune to-do pour cette opération.</div>
            )}
            {ouvertes.length === 0 && faites.length > 0 && (
              <div style={{ fontSize: FONT.sm.size, color: "#22c55e", fontWeight: 600, marginBottom: 8 }}>Toutes les to-do de l'opération sont faites.</div>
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

            {chantiersOp.length > 0 && (
              <div className="pops-todo-form" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12, paddingTop: 12, borderTop: `1px dashed ${border}` }}>
                <input value={saisie.texte} onChange={(e) => setSaisie((s) => ({ ...s, texte: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === "Enter") ajouter(); }}
                  placeholder="Nouvelle to-do…" aria-label="Texte de la nouvelle to-do"
                  style={{ ...champ, flex: "2 1 220px" }}/>
                <select value={saisie.chantierId} onChange={(e) => setSaisie((s) => ({ ...s, chantierId: e.target.value }))}
                  aria-label="Logement de la to-do" style={{ ...champ, flex: "1 1 160px", color: saisie.chantierId ? text : textMuted }}>
                  <option value="">Logement…</option>
                  {chantiersOp.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
                </select>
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
                <button type="button" onClick={ajouter} disabled={!saisie.texte.trim() || !saisie.chantierId || ecriture.enCours}
                  title={!saisie.chantierId ? "Choisissez le logement de la to-do" : "Ajouter la to-do"}
                  style={{
                    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "8px 14px",
                    borderRadius: RADIUS.md, border: "none", fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800,
                    background: !saisie.texte.trim() || !saisie.chantierId || ecriture.enCours ? textMuted : acc.accent,
                    color: acc.onAccent, cursor: !saisie.texte.trim() || !saisie.chantierId || ecriture.enCours ? "not-allowed" : "pointer",
                  }}>
                  <Icon as={Plus} size={14}/> {ecriture.enCours ? "Enregistrement…" : "Ajouter"}
                </button>
                <div style={{ flex: "1 1 100%", fontSize: FONT.xs.size, color: textMuted }}>
                  La to-do s'ajoute à la page Notes & To-do, rattachée au logement choisi. Pour l'assigner à quelqu'un, ouvrez-la dans Notes & To-do.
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
    </div>
  );
}
