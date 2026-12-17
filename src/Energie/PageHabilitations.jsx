// src/Energie/PageHabilitations.jsx — page « Habilitations » de l'espace
// Profero Énergie (projet Pôle Énergie, tâche 3.1 : fiche compétences par
// collaborateur).
//
// Par technicien (ressources du planning) : peut-il intervenir sur les
// fluides aujourd'hui (et sinon pourquoi), son habilitation électrique, et la
// liste de ses attestations avec leur état (valide, échéance dans 6 mois,
// expirée, date de validité non renseignée, remplacée, retirée) et leur
// justificatif. Ajout et modification ; pas de suppression.
//
// Page propre à l'espace Énergie (src/Energie/pagesEnergie.mjs) : jamais
// affichée dans Rénovation. Le blocage dans le planning et à la signature de
// la fiche de mise en service n'est pas branché ici (contrôles bloquants).
//
// Règles : habilitations.mjs (module pur, date du jour passée en paramètre).
// Lecture / écriture : habilitationsDonnees.js.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ShieldCheck, Plus, AlertTriangle, Pencil, FileText } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS, getBranchAccent } from "../constants";
import {
  TYPES_HABILITATION, TYPE_FLUIDES, TYPE_ELECTRIQUE, CATEGORIES_FLUIDES, CATEGORIES_ELECTRIQUES, STATUTS_HABILITATION,
  etatHabilitation, syntheseTechnicien, habilitationsDe, techniciensAffiches, habilitationVide, depuisLigne, erreursSaisie,
  libelleHabilitation, estActive,
} from "./habilitations.js";
import { dateFr } from "./parcEquipements.js";
import {
  chargerRessources, chargerHabilitations, creerHabilitation, enregistrerHabilitation, marquerRemplacee,
  deposerJustificatif, lienJustificatif,
} from "./habilitationsDonnees.js";
import { dateDuJour } from "../Renovation/dateDuJour.js";

export const TITRE_PAGE_HABILITATIONS = "Habilitations";

const champ = (T) => ({
  width: "100%", padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${T?.border || "#ccc"}`,
  background: T?.inputBg || T?.card || "transparent", color: T?.text || "inherit", fontFamily: "inherit",
  fontSize: FONT.sm.size, outline: "none", boxSizing: "border-box",
});
const etiquette = (T) => ({ fontSize: FONT.xs.size, fontWeight: 700, color: T?.textSub, display: "block", marginBottom: 5 });
const grille = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 };
const COULEUR_ETAT = {
  valide: "#16a34a", echeance: "#f59e0b", expiree: "#ef4444", date_inconnue: "#f59e0b", inconnu: "#f59e0b",
  remplacee: "#94a3b8", retiree: "#94a3b8", absente: "#94a3b8",
};

function Champ({ label, T, children }) {
  return <label style={{ display: "block" }}><span style={etiquette(T)}>{label}</span>{children}</label>;
}

const nomRessource = (r) => r?.nom_planning || r?.nom || "Collaborateur sans nom";

export default function PageHabilitations({ T, profil = null }) {
  const acc = getBranchAccent("energie");
  const aujourdhui = dateDuJour();
  const auteur = profil?.nom || profil?.email || null;
  const [ressources, setRessources] = useState({ liste: null, erreur: null });
  const [habs, setHabs] = useState({ liste: null, erreur: null });
  const [edition, setEdition] = useState(null);     // { id|null, updatedAt, saisie, remplace }
  const [fichier, setFichier] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);     // { type, texte }

  const recharger = useCallback(async () => {
    const [r, h] = await Promise.all([chargerRessources(), chargerHabilitations()]);
    setRessources(r);
    setHabs(h);
  }, []);
  useEffect(() => { recharger(); }, [recharger]);

  const techniciens = useMemo(() => techniciensAffiches(ressources.liste || [], habs.liste || []), [ressources.liste, habs.liste]);
  const lisible = ressources.liste !== null && habs.liste !== null;

  const ouvrir = (resourceId, ligne = null) => {
    setMessage(null);
    setFichier(null);
    setEdition(ligne
      ? { id: ligne.id, updatedAt: ligne.updated_at, saisie: depuisLigne(ligne), remplace: "" }
      : { id: null, updatedAt: null, saisie: habilitationVide(resourceId), remplace: "" });
  };
  const maj = (patch) => setEdition((e) => ({ ...e, saisie: { ...e.saisie, ...patch } }));

  const ouvrirJustificatif = async (chemin) => {
    const { url, erreur } = await lienJustificatif(chemin);
    if (erreur || !url) { setMessage({ type: "erreur", texte: `Justificatif non ouvert : ${erreur || "lien indisponible"}` }); return; }
    window.open(url, "_blank", "noopener");
  };

  const enregistrer = async () => {
    const erreurs = erreursSaisie(edition.saisie);
    if (erreurs.length) { setMessage({ type: "erreur", texte: `À corriger avant d'enregistrer : ${erreurs.join(" ; ")}.` }); return; }
    setSaving(true);
    let saisie = edition.saisie;
    if (fichier) {
      const dep = await deposerJustificatif(saisie.resource_id, fichier, `${aujourdhui}_${Date.now()}`);
      if (dep.erreur) { setSaving(false); setMessage({ type: "erreur", texte: `Justificatif non envoyé, rien enregistré : ${dep.erreur}` }); return; }
      saisie = { ...saisie, justificatif_chemin: dep.chemin, justificatif_nom: dep.nom };
    }
    const r = edition.id
      ? await enregistrerHabilitation(edition.id, saisie, { updatedAt: edition.updatedAt, auteur })
      : await creerHabilitation(saisie, auteur);
    if (r.erreur) { setSaving(false); setMessage({ type: "erreur", texte: `Non enregistré : ${r.erreur}` }); return; }
    let texte = "Habilitation enregistrée.";
    if (!edition.id && edition.remplace) {
      const m = await marquerRemplacee(edition.remplace, r.ligne.id, { aDate: aujourdhui, auteur });
      texte = m.erreur ? `Habilitation enregistrée, mais l'ancienne n'a pas été marquée « remplacée » : ${m.erreur}.` : "Habilitation enregistrée ; l'ancienne est marquée « remplacée ».";
    }
    setSaving(false);
    setMessage({ type: texte.includes("mais") ? "erreur" : "ok", texte });
    setEdition(null);
    setFichier(null);
    recharger();
  };

  const s = edition?.saisie;
  const categories = s?.type === TYPE_FLUIDES ? CATEGORIES_FLUIDES : s?.type === TYPE_ELECTRIQUE ? CATEGORIES_ELECTRIQUES : null;
  const remplacables = s && !edition.id
    ? habilitationsDe(habs.liste || [], s.resource_id).filter((h) => estActive(h) && h.type === s.type)
    : [];
  const technicienEdite = s ? techniciens.find((r) => String(r.id) === String(s.resource_id)) : null;

  return (
    <div style={{ flex: 1, overflow: "auto", padding: "20px 24px", color: T?.text }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
        <Icon as={ShieldCheck} size={22} color={acc.accent} />
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>{TITRE_PAGE_HABILITATIONS}</h1>
      </div>
      <p style={{ fontSize: FONT.sm.size, color: T?.textSub, margin: "0 0 16px" }}>
        Fiche compétences de chaque technicien : attestation d'aptitude fluides (catégorie A1 visée), habilitation électrique (BR ou B1V / B2V), dates de validité et justificatifs.
        Une intervention fluides demande une attestation d'aptitude A1 (ou A1 HC) valide. Alerte 6 mois avant l'échéance ; une attestation délivrée après le 12/03/2024 finit au plus tard le 12/03/2029.
      </p>

      {message && (
        <div role="status" style={{ padding: "8px 12px", borderRadius: RADIUS.md, marginBottom: 12, fontSize: FONT.sm.size,
          background: message.type === "ok" ? "rgba(34,197,94,0.12)" : "rgba(239,68,68,0.12)", color: message.type === "ok" ? "#16a34a" : "#ef4444" }}>
          {message.texte}
        </div>
      )}

      {!edition && (
        <>
          {!lisible && !ressources.erreur && !habs.erreur && <p style={{ color: T?.textMuted }}>Chargement…</p>}
          {(ressources.erreur || habs.erreur) && (
            <p style={{ color: "#ef4444", display: "flex", gap: 6, alignItems: "center" }}>
              <Icon as={AlertTriangle} size={16} color="#ef4444" />
              Habilitations illisibles pour l'instant ({ressources.erreur || habs.erreur}) : la liste n'est pas vide, elle n'a pas pu être lue.
            </p>
          )}
          {lisible && techniciens.length === 0 && <p style={{ color: T?.textMuted }}>Aucun collaborateur actif dans le planning.</p>}

          {lisible && techniciens.map((r) => {
            const siennes = habilitationsDe(habs.liste, r.id);
            const syn = syntheseTechnicien(siennes, aujourdhui);
            return (
              <div key={r.id} data-technicien={r.id} style={{ border: `1px solid ${T?.border}`, borderRadius: RADIUS.lg, padding: 14, marginBottom: 12, background: T?.card }}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                  <div style={{ fontWeight: 800, fontSize: 16 }}>{nomRessource(r)}{r.actif === false ? <span style={{ fontWeight: 400, fontSize: FONT.xs.size, color: T?.textMuted }}> (inactif dans le planning)</span> : null}</div>
                  <button onClick={() => ouvrir(r.id)} style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 12px",
                    borderRadius: RADIUS.md, border: "none", background: acc.accent, color: "#fff", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
                    <Icon as={Plus} size={14} color="#fff" /> Ajouter une attestation
                  </button>
                </div>
                <div style={{ fontSize: FONT.sm.size, marginTop: 6, color: syn.fluides.ok ? COULEUR_ETAT.valide : COULEUR_ETAT.expiree, fontWeight: 600 }}>
                  {syn.fluides.ok ? "Peut intervenir sur les fluides aujourd'hui" : syn.fluides.raison}
                </div>
                {syn.fluides.avertissement && <div style={{ fontSize: FONT.sm.size, color: COULEUR_ETAT.echeance }}>{syn.fluides.avertissement}</div>}
                <div style={{ fontSize: FONT.sm.size, color: COULEUR_ETAT[syn.electrique.code] || T?.textSub }}>
                  {syn.electrique.code === "absente" ? syn.electrique.texte : `Habilitation électrique ${syn.electrique.categorie} : ${syn.electrique.texte}`}
                  {syn.electrique.code !== "absente" && !syn.electrique.duPlan ? " (le plan demande BR ou B1V / B2V)" : ""}
                </div>

                {siennes.length === 0
                  ? <p style={{ fontSize: FONT.sm.size, color: T?.textMuted, margin: "8px 0 0" }}>Aucune attestation enregistrée.</p>
                  : (
                    <div style={{ overflowX: "auto", marginTop: 8 }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: FONT.sm.size }}>
                        <thead>
                          <tr style={{ textAlign: "left", color: T?.textSub }}>
                            {["Habilitation", "N° et organisme", "Délivrée le", "État", "Justificatif", ""].map((h) => (
                              <th key={h} style={{ padding: "6px", borderBottom: `1px solid ${T?.border}`, fontWeight: 700 }}>{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {siennes.map((h) => {
                            const etat = etatHabilitation(h, aujourdhui);
                            return (
                              <tr key={h.id} style={{ borderBottom: `1px solid ${T?.border}`, opacity: estActive(h) ? 1 : 0.6 }}>
                                <td style={{ padding: 6, fontWeight: 600 }}>{libelleHabilitation(h)}</td>
                                <td style={{ padding: 6 }}>{[h.numero_attestation ? `n° ${h.numero_attestation}` : "", h.organisme].filter(Boolean).join(" · ") || "non renseigné"}</td>
                                <td style={{ padding: 6 }}>{h.date_delivrance ? dateFr(h.date_delivrance) : "non renseignée"}</td>
                                <td style={{ padding: 6, color: COULEUR_ETAT[etat.code] || T?.text, fontWeight: etat.code === "expiree" ? 700 : 400 }}>{etat.texte}</td>
                                <td style={{ padding: 6 }}>
                                  {h.justificatif_chemin
                                    ? <button onClick={() => ouvrirJustificatif(h.justificatif_chemin)} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 8px", borderRadius: RADIUS.md,
                                        border: `1px solid ${T?.border}`, background: "transparent", color: T?.text, cursor: "pointer", fontFamily: "inherit" }}>
                                        <Icon as={FileText} size={13} /> {h.justificatif_nom || "Ouvrir"}
                                      </button>
                                    : <span style={{ color: T?.textMuted }}>aucun</span>}
                                </td>
                                <td style={{ padding: 6 }}>
                                  <button onClick={() => ouvrir(r.id, h)} title="Modifier" style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 8px", borderRadius: RADIUS.md,
                                    border: `1px solid ${T?.border}`, background: "transparent", color: T?.text, cursor: "pointer", fontFamily: "inherit" }}>
                                    <Icon as={Pencil} size={13} /> Modifier
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
              </div>
            );
          })}
        </>
      )}

      {edition && s && (
        <div style={{ border: `1px solid ${T?.border}`, borderRadius: RADIUS.lg, padding: 16, background: T?.card }}>
          <h2 style={{ fontSize: 17, fontWeight: 800, margin: "0 0 12px" }}>
            {edition.id ? "Modifier l'attestation" : "Nouvelle attestation"} — {nomRessource(technicienEdite)}
          </h2>

          <div style={grille}>
            <Champ label="Type *" T={T}>
              <select style={champ(T)} value={s.type} disabled={!!edition.id}
                onChange={(e) => { const v = habilitationVide(s.resource_id, e.target.value); maj({ type: v.type, categorie: v.categorie }); setEdition((x) => ({ ...x, remplace: "" })); }}>
                {TYPES_HABILITATION.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </Champ>
            <Champ label={categories ? "Catégorie *" : "Intitulé *"} T={T}>
              {categories
                ? <select style={champ(T)} value={s.categorie} onChange={(e) => maj({ categorie: e.target.value })}>
                    {!categories.includes(s.categorie) && <option value={s.categorie}>{s.categorie || "—"}</option>}
                    {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                : <input style={champ(T)} value={s.categorie} placeholder="CACES, travail en hauteur…" onChange={(e) => maj({ categorie: e.target.value })} />}
            </Champ>
            <Champ label="N° de l'attestation" T={T}><input style={champ(T)} value={s.numero_attestation} onChange={(e) => maj({ numero_attestation: e.target.value })} /></Champ>
            <Champ label="Organisme" T={T}><input style={champ(T)} value={s.organisme} onChange={(e) => maj({ organisme: e.target.value })} /></Champ>
            <Champ label="Date de délivrance" T={T}><input type="date" style={champ(T)} value={s.date_delivrance} onChange={(e) => maj({ date_delivrance: e.target.value })} /></Champ>
            <Champ label="Fin de validité" T={T}><input type="date" style={champ(T)} value={s.date_fin_validite} onChange={(e) => maj({ date_fin_validite: e.target.value })} /></Champ>
          </div>
          {!s.date_fin_validite && (
            <p style={{ fontSize: FONT.xs.size, color: COULEUR_ETAT.date_inconnue, margin: "8px 0 0" }}>
              Sans fin de validité, l'attestation s'affichera « date de validité non renseignée » et ne permettra pas d'intervenir sur les fluides.
            </p>
          )}

          <div style={{ marginTop: 12 }}>
            <Champ label="Justificatif (PDF, JPEG ou PNG, 10 Mo au plus)" T={T}>
              <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFichier(e.target.files?.[0] || null)} />
            </Champ>
            <p style={{ fontSize: FONT.xs.size, color: T?.textMuted, margin: "4px 0 0" }}>
              {s.justificatif_chemin ? `Justificatif actuel : ${s.justificatif_nom || "fichier joint"} (un nouveau fichier s'ajoute, l'ancien est conservé). ` : ""}
              Document personnel : seuls les administrateurs peuvent le déposer et l'ouvrir.
            </p>
          </div>

          {!edition.id && remplacables.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <Champ label="Remplace une attestation en cours ?" T={T}>
                <select style={champ(T)} value={edition.remplace} onChange={(e) => setEdition((x) => ({ ...x, remplace: e.target.value }))}>
                  <option value="">— Non —</option>
                  {remplacables.map((h) => <option key={h.id} value={h.id}>{libelleHabilitation(h)}{h.numero_attestation ? ` n° ${h.numero_attestation}` : ""} — {etatHabilitation(h, aujourdhui).texte}</option>)}
                </select>
              </Champ>
            </div>
          )}

          {edition.id && (
            <div style={{ ...grille, marginTop: 14, paddingTop: 12, borderTop: `1px solid ${T?.border}` }}>
              <Champ label="Statut" T={T}>
                <select style={champ(T)} value={s.statut} onChange={(e) => maj({ statut: e.target.value, statut_le: e.target.value === "active" ? "" : (s.statut_le || aujourdhui) })}>
                  {STATUTS_HABILITATION.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                </select>
              </Champ>
              {s.statut !== "active" && <Champ label="Depuis le" T={T}><input type="date" style={champ(T)} value={s.statut_le} onChange={(e) => maj({ statut_le: e.target.value })} /></Champ>}
              {s.statut !== "active" && <Champ label={s.statut === "retiree" ? "Motif *" : "Motif"} T={T}><input style={champ(T)} value={s.statut_motif} onChange={(e) => maj({ statut_motif: e.target.value })} /></Champ>}
            </div>
          )}

          <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
            <button disabled={saving} onClick={enregistrer} style={{ padding: "9px 16px", borderRadius: RADIUS.md, border: "none", background: acc.accent, color: "#fff", fontWeight: 700, cursor: saving ? "wait" : "pointer", fontFamily: "inherit" }}>
              {saving ? "Enregistrement…" : "Enregistrer"}
            </button>
            <button disabled={saving} onClick={() => { setEdition(null); setMessage(null); setFichier(null); }} style={{ padding: "9px 16px", borderRadius: RADIUS.md, border: `1px solid ${T?.border}`, background: "transparent", color: T?.text, cursor: "pointer", fontFamily: "inherit" }}>
              Annuler
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
