// ─────────────────────────────────────────────────────────────────────────────
// Espace « Profero Plan » (projet docs/projets/division-batiments.md ; page
// d'abord livrée sous le nom « Plan v2 » dans le menu de Rénovation, tâche 4).
// Depuis le 10/12/2026 (décision de François), c'est un espace du portail,
// ouvert aux rôles du bureau (ROLES_PROFERO_PLAN de src/constants.js) et rendu
// par la coquille src/Division/EspaceProferoPlan.jsx — plus par le menu Rénovation.
//
// Étude de préfaisabilité de la division d'un bâtiment existant en logements :
// choix d'un chantier, liste de ses études, création d'une étude, puis
// (EcranEtude) bâtiments, niveaux, plan, relevé technique, contraintes,
// découpes, usages, assistant IA et exports.
//
// Écritures : uniquement dans les tables division_* via src/Division/donnees/
// (contrôlé par scripts/verif-division-page.mjs). La table chantiers est lue
// par la coquille (liste reçue en paramètre), jamais modifiée ici.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, FolderOpen, Archive } from "lucide-react";
import { getBranchAccent } from "../../constants";
import { Icon } from "../../ui";
import { MobileHero, HERO } from "../../mobileUI";
import { supabase } from "../../supabase";
import { listerEtudesChantier, creerEtude } from "../donnees/etudesDonnees.js";
import { stylesPlanV2 } from "./stylesPlanV2.js";
import EcranEtude from "./EcranEtude.jsx";

const dateFr = (d) => (d ? new Date(d).toLocaleDateString("fr-FR") : "");
const FORM_VIDE = { nom: "", adresse: "", notes: "" };

// acc : couleurs d'accent imposées par la coquille (vert adapté au thème) ;
// role : rôle de l'utilisateur (l'assistant IA est réservé à certains rôles).
export default function PagePlanV2({ T, branch = "plan", acc: accImpose = null, chantiers = [], role = null }) {
  const acc = accImpose || getBranchAccent(branch);
  const s = stylesPlanV2(T, acc);
  const [chantierId, setChantierId] = useState("");
  const [avecArchivees, setAvecArchivees] = useState(false);
  const [etudes, setEtudes] = useState({ charge: false, liste: [], erreur: null });
  const [form, setForm] = useState(null);
  const [envoi, setEnvoi] = useState({ enCours: false, erreur: null });
  const [etudeOuverte, setEtudeOuverte] = useState(null);

  const chantiersTries = useMemo(
    () => (chantiers || []).slice().sort((a, b) => String(a.nom || "").localeCompare(String(b.nom || ""), "fr")),
    [chantiers]);
  const chantier = chantiersTries.find((c) => String(c.id) === String(chantierId)) || null;

  const charger = useCallback(async () => {
    if (!chantierId) { setEtudes({ charge: false, liste: [], erreur: null }); return; }
    setEtudes((e) => ({ ...e, charge: false }));
    const r = await listerEtudesChantier(supabase, chantierId, { avecArchivees });
    setEtudes({ charge: true, liste: r.etudes, erreur: r.erreur });
  }, [chantierId, avecArchivees]);
  useEffect(() => { charger(); }, [charger]);

  const choisirChantier = (id) => { setChantierId(id); setForm(null); setEtudeOuverte(null); setEnvoi({ enCours: false, erreur: null }); };

  const enregistrer = async () => {
    if (!String(form?.nom || "").trim()) { setEnvoi({ enCours: false, erreur: "Le nom de l'étude est obligatoire." }); return; }
    setEnvoi({ enCours: true, erreur: null });
    const vide = (t) => (String(t || "").trim() ? String(t).trim() : null);
    const r = await creerEtude(supabase, { chantierId, nom: form.nom, adresse: vide(form.adresse), notes: vide(form.notes) });
    if (r.erreur) { setEnvoi({ enCours: false, erreur: `Création impossible : ${r.erreur}` }); return; }
    setEnvoi({ enCours: false, erreur: null });
    setForm(null);
    await charger();
    setEtudeOuverte(r.etude);
  };

  if (etudeOuverte) {
    return (
      <div style={s.page}>
        <EcranEtude T={T} acc={acc} role={role} etudeInitiale={etudeOuverte} chantier={chantier}
          onRetour={() => { setEtudeOuverte(null); charger(); }}/>
      </div>
    );
  }

  return (
    <div style={s.page}>
      <div style={{ marginBottom: 14 }}>
        <MobileHero accent={acc.accent}
          eyebrow={<span style={{ textTransform: "none" }}>Division de bâtiments · étude de préfaisabilité</span>}
          title="Profero Plan">
          <div data-profero-plan-bandeau style={{ marginTop: 10, fontSize: 12.5, lineHeight: 1.5, color: HERO.sous }}>
            Étudier la division d'un bâtiment existant en logements. Chaque étude est rattachée à un chantier.
            Elle ne remplace pas un plan d'exécution. Tout est en ligne : import du relevé iMapper, bâtiments et niveaux,
            contraintes, relevé technique, découpes (modes A et B), usages des pièces, assistant IA et exports.
          </div>
        </MobileHero>
      </div>

      <div style={s.card}>
        <label style={s.label}>Chantier</label>
        {chantiersTries.length === 0 ? (
          <div style={s.vide}>Aucun chantier disponible : la liste des chantiers n'a pas été reçue ou est vide.</div>
        ) : (
          <select value={chantierId} onChange={(e) => choisirChantier(e.target.value)} style={{ ...s.input, maxWidth: 420 }}>
            <option value="">— Choisir un chantier —</option>
            {chantiersTries.map((c) => <option key={c.id} value={c.id}>{c.nom || c.id}</option>)}
          </select>
        )}
      </div>

      {chantierId && (
        <div style={s.card}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
            <div style={s.titre}>Études du chantier {chantier?.nom ? `« ${chantier.nom} »` : ""}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <label style={{ fontSize: 12.5, color: T.textSub, display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                <input type="checkbox" checked={avecArchivees} onChange={(e) => setAvecArchivees(e.target.checked)}/> Afficher les études archivées
              </label>
              {!form && etudes.charge && !etudes.erreur && (
                <button onClick={() => { setForm(FORM_VIDE); setEnvoi({ enCours: false, erreur: null }); }} style={s.bouton()}>
                  <Icon as={Plus} size={14}/> Nouvelle étude
                </button>
              )}
            </div>
          </div>

          {form && (
            <div style={{ padding: "12px 14px", borderRadius: 14, border: `1px solid ${acc.border}`, background: acc.bg10, marginBottom: 12 }}>
              <div style={s.grille}>
                <div><label style={s.label}>Nom de l'étude *</label>
                  <input value={form.nom} disabled={envoi.enCours} style={s.input} placeholder="ex. Division en 4 logements"
                    onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, nom: v })); }}/></div>
                <div><label style={s.label}>Adresse (facultatif)</label>
                  <input value={form.adresse} disabled={envoi.enCours} style={s.input}
                    onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, adresse: v })); }}/></div>
              </div>
              <div style={{ marginTop: 10 }}><label style={s.label}>Notes (facultatif)</label>
                <textarea value={form.notes} disabled={envoi.enCours} rows={2} style={{ ...s.input, resize: "vertical" }}
                  onChange={(e) => { const v = e.target.value; setForm((f) => ({ ...f, notes: v })); }}/></div>
              {envoi.erreur && <div style={{ ...s.erreur, marginTop: 8 }}>{envoi.erreur}</div>}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 10 }}>
                <button onClick={() => setForm(null)} disabled={envoi.enCours} style={{ ...s.bouton(false), cursor: "pointer" }}>Annuler</button>
                <button onClick={enregistrer} disabled={envoi.enCours} style={s.bouton(!envoi.enCours)}>{envoi.enCours ? "Création…" : "Créer l'étude"}</button>
              </div>
            </div>
          )}

          {!etudes.charge ? (
            <div style={s.vide}>Chargement…</div>
          ) : etudes.erreur ? (
            <div style={s.erreur}>Études illisibles ({etudes.erreur}) : la liste ne peut pas être affichée.
              <button onClick={charger} style={{ ...s.bouton(), marginLeft: 8 }}>Réessayer</button></div>
          ) : etudes.liste.length === 0 ? (
            <div style={s.vide}>{avecArchivees ? "Aucune étude pour ce chantier." : "Aucune étude en cours pour ce chantier."}</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {etudes.liste.map((e) => (
                <div key={e.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", border: `1px solid ${T.border}`, borderRadius: 12, opacity: e.archivee_le ? 0.7 : 1 }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{e.nom}
                      {e.archivee_le && <span style={{ marginLeft: 8, fontSize: 11.5, color: T.textMuted }}><Icon as={Archive} size={11}/> archivée le {dateFr(e.archivee_le)}</span>}
                    </div>
                    <div style={{ fontSize: 12, color: T.textMuted }}>
                      Créée le {dateFr(e.created_at)}{e.adresse ? ` · ${e.adresse}` : ""}
                    </div>
                  </div>
                  <button onClick={() => setEtudeOuverte(e)} style={s.bouton()}><Icon as={FolderOpen} size={14}/> Ouvrir</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
