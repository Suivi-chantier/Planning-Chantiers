// src/Energie/PageCoffreAdministratif.jsx — page « Coffre administratif » de
// l'espace Profero Énergie (projet Pôle Énergie, tâche 3.3).
//
// Liste les documents de l'entreprise (attestation de capacité fluides,
// assurances décennale et RC pro, Kbis, qualifications, certificats
// d'étalonnage…) avec leur état à la date du jour : valide, échéance proche
// (60 jours ; 6 mois pour l'attestation de capacité), expiré, ou « date
// d'échéance non renseignée » (jamais « valide »). Bandeau de l'attestation de
// capacité en vigueur (ou « aucune attestation de capacité valide » et la
// raison). Ajout, modification, renouvellement, dépôt du fichier.
// Pas de suppression : un document renouvelé est « remplacé par » le nouveau.
//
// Page propre à l'espace Énergie (src/Energie/pagesEnergie.mjs) : jamais
// affichée dans Rénovation. Règles : coffreEntreprise.mjs (module pur, date du
// jour passée en paramètre). Lecture / écriture : coffreEntrepriseDonnees.js.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FolderLock, Plus, AlertTriangle, Pencil, RefreshCw, FileText, ShieldCheck } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS, getBranchAccent } from "../constants";
import {
  TYPES_DOCUMENT, CATEGORIES_CAPACITE, TYPE_ATTESTATION_CAPACITE, ETATS, NON_RENSEIGNE,
  etatDocument, syntheseCoffre, filtrerDocuments, documentVide, depuisLigne, saisieRenouvellement,
  erreursSaisie, avertissementsSaisie, libelleDocument, libelleAlerte, dateFr,
} from "./coffreEntreprise.js";
import {
  chargerDocuments, creerDocument, enregistrerDocument, marquerRemplace, deposerFichier, lienFichier,
} from "./coffreEntrepriseDonnees.js";
import { dateDuJour } from "../Renovation/dateDuJour.js";

export const TITRE_PAGE_COFFRE = "Coffre administratif";

const champ = (T) => ({
  width: "100%", padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${T?.border || "#ccc"}`,
  background: T?.inputBg || T?.card || "transparent", color: T?.text || "inherit", fontFamily: "inherit",
  fontSize: FONT.sm.size, outline: "none", boxSizing: "border-box",
});
const etiquette = (T) => ({ fontSize: FONT.xs.size, fontWeight: 700, color: T?.textSub, display: "block", marginBottom: 5 });
const grille = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10 };
const COULEUR_ETAT = {
  [ETATS.valide]: "#16a34a", [ETATS.echeance_proche]: "#f59e0b", [ETATS.expire]: "#ef4444",
  [ETATS.date_inconnue]: "#f59e0b", [ETATS.pas_encore]: "#64748b", [ETATS.remplace]: "#94a3b8", [ETATS.non_calculable]: "#f59e0b",
};
const bouton = (T) => ({ display: "inline-flex", alignItems: "center", gap: 4, padding: "5px 9px", borderRadius: RADIUS.md,
  border: `1px solid ${T?.border}`, background: "transparent", color: T?.text, cursor: "pointer", fontFamily: "inherit", fontSize: FONT.xs.size });

function Champ({ label, T, children }) {
  return <label style={{ display: "block" }}><span style={etiquette(T)}>{label}</span>{children}</label>;
}

export default function PageCoffreAdministratif({ T, profil = null }) {
  const acc = getBranchAccent("energie");
  const aujourdhui = dateDuJour();
  const auteur = profil?.nom || profil?.email || null;
  const [liste, setListe] = useState(null);           // null = pas encore lue ou illisible
  const [erreurLecture, setErreurLecture] = useState(null);
  const [filtres, setFiltres] = useState({ type: "", inclureRemplaces: false });
  const [edition, setEdition] = useState(null);       // { id|null, updatedAt, saisie, ligne, renouvelle }
  const [fichier, setFichier] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);       // { type, texte }

  const recharger = useCallback(async () => {
    const r = await chargerDocuments();
    setListe(r.liste);
    setErreurLecture(r.erreur);
  }, []);
  useEffect(() => { recharger(); }, [recharger]);

  const synthese = useMemo(() => (liste ? syntheseCoffre(liste, aujourdhui) : null), [liste, aujourdhui]);
  const visibles = useMemo(() => filtrerDocuments(liste || [], filtres), [liste, filtres]);

  const ouvrir = (ligne, { renouveler = false } = {}) => {
    setMessage(null);
    setFichier(null);
    if (!ligne) setEdition({ id: null, updatedAt: null, saisie: documentVide(), ligne: null, renouvelle: null });
    else if (renouveler) setEdition({ id: null, updatedAt: null, saisie: saisieRenouvellement(ligne), ligne: null, renouvelle: ligne });
    else setEdition({ id: ligne.id, updatedAt: ligne.updated_at, saisie: depuisLigne(ligne), ligne, renouvelle: null });
  };
  const maj = (patch) => setEdition((e) => ({ ...e, saisie: { ...e.saisie, ...patch } }));

  const enregistrer = async () => {
    const erreurs = erreursSaisie(edition.saisie);
    if (erreurs.length) { setMessage({ type: "erreur", texte: `À corriger avant d'enregistrer : ${erreurs.join(" ; ")}.` }); return; }
    setSaving(true);
    const r = edition.id
      ? await enregistrerDocument(edition.id, edition.saisie, { updatedAt: edition.updatedAt, auteur })
      : await creerDocument(edition.saisie, auteur);
    if (r.erreur) { setSaving(false); setMessage({ type: "erreur", texte: `Non enregistré : ${r.erreur}` }); return; }
    const problemes = [];
    let ligne = r.ligne;
    if (fichier) {
      const f = await deposerFichier(ligne, fichier, { auteur });
      if (f.erreur) problemes.push(`document enregistré, mais ${f.erreur}`);
      else ligne = f.ligne;
    }
    if (edition.renouvelle) {
      const m = await marquerRemplace(edition.renouvelle.id, ligne.id, { date: aujourdhui, updatedAt: edition.renouvelle.updated_at, auteur });
      if (m.erreur) problemes.push(`nouveau document enregistré, mais l'ancien n'a pas pu être marqué remplacé (${m.erreur})`);
    }
    setSaving(false);
    setMessage(problemes.length ? { type: "erreur", texte: `${problemes.join(" ; ")}.` } : { type: "ok", texte: "Document enregistré." });
    setEdition(null);
    setFichier(null);
    recharger();
  };

  const ouvrirFichier = async (chemin) => {
    const r = await lienFichier(chemin);
    if (r.erreur || !r.url) { setMessage({ type: "erreur", texte: `Fichier inaccessible : ${r.erreur || "lien indisponible"}` }); return; }
    window.open(r.url, "_blank", "noopener");
  };

  const s = edition?.saisie;
  const att = synthese?.attestation;
  const avertissements = s ? avertissementsSaisie(s) : [];

  return (
    <div style={{ flex: 1, overflow: "auto", padding: "20px 24px", color: T?.text }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
        <Icon as={FolderLock} size={22} color={acc.accent} />
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>{TITRE_PAGE_COFFRE}</h1>
      </div>
      <p style={{ fontSize: FONT.sm.size, color: T?.textSub, margin: "0 0 16px" }}>
        Attestation de capacité, assurances, Kbis, qualifications et certificats du pôle, avec leurs échéances.
        Alerte 60 jours avant l'échéance (6 mois pour l'attestation de capacité, valable au plus tard jusqu'au 12/03/2029).
      </p>

      {message && (
        <div role="status" style={{ padding: "8px 12px", borderRadius: RADIUS.md, marginBottom: 12, fontSize: FONT.sm.size,
          background: message.type === "ok" ? "rgba(34,197,94,0.12)" : "rgba(239,68,68,0.12)", color: message.type === "ok" ? "#16a34a" : "#ef4444" }}>
          {message.texte}
        </div>
      )}

      {liste === null && !erreurLecture && <p style={{ color: T?.textMuted }}>Chargement du coffre…</p>}
      {erreurLecture && (
        <p style={{ color: "#ef4444", display: "flex", gap: 6, alignItems: "center" }}>
          <Icon as={AlertTriangle} size={16} color="#ef4444" /> Coffre illisible pour l'instant ({erreurLecture}) : il n'est pas vide, il n'a pas pu être lu.
        </p>
      )}

      {att && !edition && (
        <div data-attestation={att.valide ? "valide" : "absente"} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 14px", borderRadius: RADIUS.md, marginBottom: 12,
          border: `1px solid ${att.valide ? (att.etat === ETATS.echeance_proche ? "#f59e0b" : "#16a34a") : "#ef4444"}`,
          background: att.valide ? (att.etat === ETATS.echeance_proche ? "rgba(245,158,11,0.10)" : "rgba(34,197,94,0.08)") : "rgba(239,68,68,0.08)" }}>
          <Icon as={att.valide ? ShieldCheck : AlertTriangle} size={18} color={att.valide ? (att.etat === ETATS.echeance_proche ? "#f59e0b" : "#16a34a") : "#ef4444"} />
          <div style={{ fontSize: FONT.sm.size }}>
            <div style={{ fontWeight: 700 }}>{att.valide ? att.texte : `Mises en service bloquées : ${att.texte}`}</div>
            {!att.valide && <div style={{ color: T?.textSub, marginTop: 2 }}>Ajoutez ou renouvelez l'attestation de capacité (numéro, catégorie, date de fin de validité).</div>}
          </div>
        </div>
      )}

      {synthese && synthese.alertes.length > 0 && !edition && (
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: FONT.sm.size, fontWeight: 700, marginBottom: 6 }}>À surveiller</div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: FONT.sm.size }}>
            {synthese.alertes.map((a) => <li key={a.document.id} style={{ color: COULEUR_ETAT[a.etat] }}>{a.texte}</li>)}
          </ul>
        </div>
      )}

      {!edition && liste && (
        <>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end", marginBottom: 14 }}>
            <div style={{ minWidth: 240 }}>
              <Champ label="Type de document" T={T}>
                <select data-filtre="type" style={champ(T)} value={filtres.type} onChange={(e) => setFiltres({ ...filtres, type: e.target.value })}>
                  <option value="">Tous</option>
                  {TYPES_DOCUMENT.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                </select>
              </Champ>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.sm.size, paddingBottom: 8 }}>
              <input type="checkbox" checked={filtres.inclureRemplaces} onChange={(e) => setFiltres({ ...filtres, inclureRemplaces: e.target.checked })} />
              Afficher les documents remplacés
            </label>
            <button onClick={() => ouvrir(null)} style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px",
              borderRadius: RADIUS.md, border: "none", background: acc.accent, color: "#fff", fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
              <Icon as={Plus} size={16} color="#fff" /> Nouveau document
            </button>
          </div>

          {liste.length === 0 && <p style={{ color: T?.textMuted }}>Aucun document dans le coffre pour l'instant. « Nouveau document » pour en ajouter un.</p>}
          {liste.length > 0 && visibles.length === 0 && <p style={{ color: T?.textMuted }}>Aucun document ne correspond aux filtres.</p>}

          {visibles.length > 0 && (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: FONT.sm.size }}>
                <thead>
                  <tr style={{ textAlign: "left", color: T?.textSub }}>
                    {["Document", "Numéro", "Organisme", "Délivré le", "Fin de validité", "État", "Fichier", ""].map((h) => (
                      <th key={h} style={{ padding: "8px 6px", borderBottom: `1px solid ${T?.border}`, fontWeight: 700 }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((d) => {
                    const e = etatDocument(d, aujourdhui);
                    const remplace = e.etat === ETATS.remplace;
                    return (
                      <tr key={d.id} style={{ borderBottom: `1px solid ${T?.border}`, opacity: remplace ? 0.6 : 1 }}>
                        <td style={{ padding: "8px 6px", fontWeight: 600 }}>
                          {libelleDocument(d)}
                          {d.categorie ? <div style={{ fontSize: FONT.xs.size, color: T?.textMuted }}>Catégorie : {d.categorie}</div> : null}
                        </td>
                        <td style={{ padding: "8px 6px" }}>{d.numero || NON_RENSEIGNE}</td>
                        <td style={{ padding: "8px 6px" }}>{d.organisme || NON_RENSEIGNE}</td>
                        <td style={{ padding: "8px 6px" }}>{dateFr(d.date_delivrance) || "non renseignée"}</td>
                        <td style={{ padding: "8px 6px" }}>{dateFr(d.date_fin_validite) || "non renseignée"}</td>
                        <td data-etat={e.etat} style={{ padding: "8px 6px", color: COULEUR_ETAT[e.etat] || T?.text, fontWeight: e.etat === ETATS.valide ? 400 : 700 }}>{e.texte}</td>
                        <td style={{ padding: "8px 6px" }}>
                          {d.fichier_chemin
                            ? <button onClick={() => ouvrirFichier(d.fichier_chemin)} style={bouton(T)} title={d.fichier_nom || ""}><Icon as={FileText} size={13} /> Ouvrir</button>
                            : <span style={{ color: T?.textMuted }}>aucun fichier</span>}
                        </td>
                        <td style={{ padding: "8px 6px", whiteSpace: "nowrap" }}>
                          {!remplace && (
                            <span style={{ display: "inline-flex", gap: 6 }}>
                              <button onClick={() => ouvrir(d)} style={bouton(T)}><Icon as={Pencil} size={13} /> Modifier</button>
                              <button onClick={() => ouvrir(d, { renouveler: true })} style={bouton(T)} title="Enregistrer le nouveau document : celui-ci sera marqué remplacé"><Icon as={RefreshCw} size={13} /> Renouveler</button>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {edition && s && (
        <div style={{ border: `1px solid ${T?.border}`, borderRadius: RADIUS.lg, padding: 16, background: T?.card }}>
          <h2 style={{ fontSize: 17, fontWeight: 800, margin: "0 0 4px" }}>
            {edition.id ? "Modifier le document" : edition.renouvelle ? "Renouveler le document" : "Nouveau document"}
          </h2>
          {edition.renouvelle && (
            <p style={{ fontSize: FONT.sm.size, color: T?.textSub, margin: "0 0 12px" }}>
              À l'enregistrement, « {libelleDocument(edition.renouvelle)} »{edition.renouvelle.numero ? ` n° ${edition.renouvelle.numero}` : ""} sera marqué remplacé par ce nouveau document (il reste consultable).
            </p>
          )}

          <div style={{ ...grille, marginTop: 8 }}>
            <Champ label="Type de document *" T={T}>
              <select style={champ(T)} value={s.type_document} disabled={!!edition.renouvelle} onChange={(e) => maj({ type_document: e.target.value })}>
                {TYPES_DOCUMENT.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
              <span style={{ fontSize: FONT.xs.size, color: T?.textMuted }}>{libelleAlerte(s.type_document)}</span>
            </Champ>
            <Champ label={s.type_document === "autre" ? "Précision *" : "Précision (ex. RGE QualiPAC)"} T={T}>
              <input style={champ(T)} value={s.libelle} onChange={(e) => maj({ libelle: e.target.value })} />
            </Champ>
            <Champ label="Numéro" T={T}><input style={champ(T)} value={s.numero} onChange={(e) => maj({ numero: e.target.value })} /></Champ>
            <Champ label="Catégorie" T={T}>
              <input style={champ(T)} list="coffre-categories" value={s.categorie}
                placeholder={s.type_document === TYPE_ATTESTATION_CAPACITE ? "A1 (FF + HC)…" : ""} onChange={(e) => maj({ categorie: e.target.value })} />
              <datalist id="coffre-categories">{(s.type_document === TYPE_ATTESTATION_CAPACITE ? CATEGORIES_CAPACITE : []).map((c) => <option key={c} value={c} />)}</datalist>
            </Champ>
            <Champ label="Organisme" T={T}><input style={champ(T)} value={s.organisme} onChange={(e) => maj({ organisme: e.target.value })} /></Champ>
            <Champ label="Date de délivrance" T={T}><input type="date" style={champ(T)} value={s.date_delivrance} onChange={(e) => maj({ date_delivrance: e.target.value })} /></Champ>
            <Champ label="Date de fin de validité" T={T}><input type="date" style={champ(T)} value={s.date_fin_validite} onChange={(e) => maj({ date_fin_validite: e.target.value })} /></Champ>
          </div>
          <div style={{ marginTop: 12 }}>
            <Champ label="Notes" T={T}><textarea rows={2} style={{ ...champ(T), resize: "vertical" }} value={s.notes} onChange={(e) => maj({ notes: e.target.value })} /></Champ>
          </div>
          <div style={{ marginTop: 12 }}>
            <Champ label={edition.ligne?.fichier_chemin ? "Remplacer le fichier (PDF ou image, 10 Mo au plus)" : "Fichier (PDF ou image, 10 Mo au plus)"} T={T}>
              <input type="file" accept="application/pdf,image/jpeg,image/png" onChange={(e) => setFichier(e.target.files?.[0] || null)} />
            </Champ>
            {edition.ligne?.fichier_nom && <div style={{ fontSize: FONT.xs.size, color: T?.textMuted, marginTop: 4 }}>Fichier actuel : {edition.ligne.fichier_nom} (l'ancien fichier est conservé)</div>}
          </div>
          {avertissements.length > 0 && (
            <ul style={{ margin: "12px 0 0", paddingLeft: 18, fontSize: FONT.sm.size, color: "#f59e0b" }}>
              {avertissements.map((a) => <li key={a}>{a}</li>)}
            </ul>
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
