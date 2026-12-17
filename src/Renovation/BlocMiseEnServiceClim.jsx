// src/Renovation/BlocMiseEnServiceClim.jsx — bloc « Mise en service clim » de
// la fiche d'un chantier clim (projet Profero Énergie, tâche 4 ;
// docs/projets/profero-energie.md, étape 4).
//
// Affiché seulement pour un chantier clim (chantier.est_clim === true, test
// fait par PageChantiers). Permet de créer, enregistrer et relire une ou
// plusieurs fiches de mise en service, en brouillon. Signature, verrouillage
// et PDF : tâche 5.
//
// Règles (fiche vide, charge totale, champs manquants) : miseEnServiceClim.mjs
// (module pur). Lecture / écriture : miseEnServiceClimDonnees.js.
// Lecture seule quand la fiche ne permet pas d'enregistrer (peutEnregistrer
// faux) — ce n'est pas un droit d'accès : la base décide.
import React, { useCallback, useEffect, useState } from "react";
import { Wrench, Plus, AlertTriangle } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS } from "../constants";
import {
  ficheVide, uniteVide, chargeTotale, texteAComplete, champsManquants, alerteEtancheite, versLigne, depuisLigne,
  resumeFiche, listeTechniciens, TYPES_UNITE, TYPES_FLUIDE, UNITES_VIDE, RESULTATS_ETANCHEITE, LIBELLE_STATUT, A_RENSEIGNER,
} from "./miseEnServiceClim.js";
import {
  chargerMisesEnService, chargerReferentielMiseEnService, creerMiseEnService, enregistrerMiseEnService,
} from "./miseEnServiceClimDonnees.js";

export const TITRE_BLOC_MISE_EN_SERVICE = "Mise en service clim";

const champ = (T) => ({
  width: "100%", padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${T?.border || "#ccc"}`,
  background: T?.inputBg || T?.card || "transparent", color: T?.text || "inherit", fontFamily: "inherit",
  fontSize: FONT.sm.size, outline: "none", boxSizing: "border-box",
});
const etiquette = (T) => ({ fontSize: FONT.xs.size, fontWeight: 700, color: T?.textSub, display: "block", marginBottom: 5 });
const grille = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 };
const sousTitre = (T) => ({ fontSize: FONT.sm.size, fontWeight: 800, color: T?.text, margin: "14px 0 8px" });

function Champ({ label, T, children }) {
  return <label style={{ display: "block" }}><span style={etiquette(T)}>{label}</span>{children}</label>;
}

export default function BlocMiseEnServiceClim({ chantier, peutEnregistrer = false, auteur = null, T, acc = {}, carte, titre }) {
  const chantierId = chantier?.id || null;
  const lectureSeule = !peutEnregistrer;
  const [liste, setListe] = useState(null);           // null = pas encore lue ou illisible
  const [erreurLecture, setErreurLecture] = useState(null);
  const [referentiel, setReferentiel] = useState({ techniciens: null, attestationCapacite: "", erreur: null });
  const [edition, setEdition] = useState(null);       // { id|null, updatedAt, fiche }
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);       // { type, texte }

  const recharger = useCallback(async () => {
    const r = await chargerMisesEnService(chantierId);
    setListe(r.liste);
    setErreurLecture(r.erreur);
  }, [chantierId]);

  useEffect(() => {
    setEdition(null); setMessage(null); setListe(null); setErreurLecture(null);
    if (!chantierId) return;
    recharger();
    chargerReferentielMiseEnService().then(setReferentiel);
  }, [chantierId, recharger]);

  const nouvelle = () => {
    setMessage(null);
    setEdition({ id: null, updatedAt: null, fiche: ficheVide({ attestationCapacite: referentiel.attestationCapacite }) });
  };
  const ouvrir = (ligne) => { setMessage(null); setEdition({ id: ligne.id, updatedAt: ligne.updated_at, fiche: depuisLigne(ligne) }); };
  const maj = (chemin, valeur) => setEdition((e) => {
    const fiche = structuredClone(e.fiche);
    let o = fiche;
    for (let i = 0; i < chemin.length - 1; i++) o = o[chemin[i]];
    o[chemin[chemin.length - 1]] = valeur;
    return { ...e, fiche };
  });

  const enregistrer = async () => {
    if (!edition || saving || lectureSeule) return;
    setSaving(true); setMessage(null);
    const contenu = versLigne(edition.fiche);
    const r = edition.id
      ? await enregistrerMiseEnService(edition.id, contenu, { updatedAt: edition.updatedAt, auteur })
      : await creerMiseEnService(chantierId, contenu, auteur);
    setSaving(false);
    if (r.erreur || !r.ligne) {
      setMessage({ type: "err", texte: "Enregistrement impossible : " + (r.erreur || "erreur inconnue") });
      return;
    }
    setEdition({ id: r.ligne.id, updatedAt: r.ligne.updated_at, fiche: depuisLigne(r.ligne) });
    setMessage({ type: "ok", texte: "Fiche de mise en service enregistrée (brouillon)." });
    recharger();
  };

  const bouton = (actif) => ({
    display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: RADIUS.md,
    border: actif ? "none" : `1px solid ${T?.border}`, background: actif ? (acc.accent || "#FFC200") : "transparent",
    color: actif ? (acc.onAccent || "#111") : T?.textSub, fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700,
    cursor: "pointer", minHeight: 36,
  });

  const f = edition?.fiche;
  const charge = f ? chargeTotale(f.fluide) : null;
  const manquants = f ? champsManquants(f) : [];
  const alerte = f ? alerteEtancheite(f) : null;
  const techniciens = f ? listeTechniciens(referentiel.techniciens, f.technicien.nom) : [];
  const ro = lectureSeule;

  return (
    <div style={carte} data-bloc-mise-en-service-clim>
      <div style={titre}><Icon as={Wrench} size={13}/> {TITRE_BLOC_MISE_EN_SERVICE}</div>

      {erreurLecture && (
        <div role="alert" style={{ fontSize: FONT.xs.size + 1, fontWeight: 600, color: "#e15a5a", marginBottom: 8 }}>
          Fiches de mise en service illisibles : {erreurLecture}
        </div>
      )}
      {!erreurLecture && liste === null && (
        <div style={{ fontSize: FONT.xs.size + 1, color: T?.textMuted }}>Chargement…</div>
      )}
      {liste && liste.length === 0 && !edition && (
        <div style={{ fontSize: FONT.xs.size + 1, color: T?.textMuted, marginBottom: 8 }}>Aucune fiche de mise en service pour ce chantier.</div>
      )}
      {liste && liste.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0, margin: "0 0 10px" }}>
          {liste.map((l) => (
            <li key={l.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderBottom: `1px solid ${T?.border}` }}>
              <span style={{ flex: 1, fontSize: FONT.sm.size, color: T?.text, fontWeight: edition?.id === l.id ? 800 : 500 }}>{resumeFiche(l)}</span>
              <button type="button" onClick={() => ouvrir(l)} style={bouton(false)}>{edition?.id === l.id ? "Ouverte" : "Ouvrir"}</button>
            </li>
          ))}
        </ul>
      )}
      {!ro && liste && (
        <button type="button" onClick={nouvelle} style={bouton(!edition)}><Icon as={Plus} size={13}/> Nouvelle fiche de mise en service</button>
      )}

      {f && (
        <div data-edition-mise-en-service style={{ marginTop: 12 }}>
          <div style={{ fontSize: FONT.xs.size + 1, color: T?.textMuted, marginBottom: 6 }}>
            {edition.id ? "Fiche enregistrée" : "Nouvelle fiche (pas encore enregistrée)"} — statut : {LIBELLE_STATUT[f.statut] || f.statut}
          </div>

          <Champ label="Date d'intervention" T={T}>
            <input type="date" disabled={ro} value={f.date_intervention} onChange={(e) => maj(["date_intervention"], e.target.value)} style={{ ...champ(T), maxWidth: 200 }}/>
          </Champ>

          <div style={sousTitre(T)}>Matériel posé</div>
          {f.unites.map((u, i) => (
            <div key={i} style={{ border: `1px solid ${T?.border}`, borderRadius: RADIUS.md, padding: 10, marginBottom: 8 }}>
              <div style={grille}>
                <Champ label="Type" T={T}>
                  <select disabled={ro} value={u.type} onChange={(e) => maj(["unites", i, "type"], e.target.value)} style={champ(T)}>
                    {TYPES_UNITE.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </select>
                </Champ>
                <Champ label="Marque" T={T}><input disabled={ro} value={u.marque} onChange={(e) => maj(["unites", i, "marque"], e.target.value)} style={champ(T)}/></Champ>
                <Champ label="Modèle" T={T}><input disabled={ro} value={u.modele} onChange={(e) => maj(["unites", i, "modele"], e.target.value)} style={champ(T)}/></Champ>
                <Champ label="Numéro de série" T={T}><input disabled={ro} value={u.numero_serie} onChange={(e) => maj(["unites", i, "numero_serie"], e.target.value)} style={champ(T)}/></Champ>
                {u.type === "interieure" && (
                  <Champ label="Pièce desservie" T={T}><input disabled={ro} value={u.piece} onChange={(e) => maj(["unites", i, "piece"], e.target.value)} style={champ(T)}/></Champ>
                )}
              </div>
              {!ro && f.unites.length > 1 && (
                <button type="button" onClick={() => maj(["unites"], f.unites.filter((_, j) => j !== i))} style={{ ...bouton(false), marginTop: 8 }}>Retirer cette unité</button>
              )}
            </div>
          ))}
          {!ro && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" onClick={() => maj(["unites"], [...f.unites, uniteVide("interieure")])} style={bouton(false)}><Icon as={Plus} size={13}/> Unité intérieure</button>
              <button type="button" onClick={() => maj(["unites"], [...f.unites, uniteVide("exterieure")])} style={bouton(false)}><Icon as={Plus} size={13}/> Unité extérieure</button>
            </div>
          )}

          <div style={sousTitre(T)}>Fluide frigorigène</div>
          <div style={grille}>
            <Champ label="Type de fluide" T={T}>
              <select disabled={ro} value={f.fluide.type} onChange={(e) => maj(["fluide", "type"], e.target.value)} style={champ(T)}>
                <option value="">— choisir —</option>
                {TYPES_FLUIDE.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </Champ>
            {f.fluide.type === "autre" && (
              <Champ label="Précision (fluide)" T={T}><input disabled={ro} value={f.fluide.precision} onChange={(e) => maj(["fluide", "precision"], e.target.value)} style={champ(T)}/></Champ>
            )}
            <Champ label="Charge usine (kg)" T={T}><input inputMode="decimal" disabled={ro} value={f.fluide.charge_usine_kg} onChange={(e) => maj(["fluide", "charge_usine_kg"], e.target.value)} style={champ(T)}/></Champ>
            <Champ label="Complément de charge (kg)" T={T}><input inputMode="decimal" disabled={ro} value={f.fluide.complement_kg} onChange={(e) => maj(["fluide", "complement_kg"], e.target.value)} style={champ(T)}/></Champ>
          </div>
          <div data-charge-totale style={{ marginTop: 6, fontSize: FONT.sm.size, color: charge.kg === null ? T?.textMuted : T?.text, fontWeight: 700 }}>
            Charge totale : {charge.texte}
          </div>

          <div style={sousTitre(T)}>Essai d'étanchéité (azote)</div>
          <div style={grille}>
            <Champ label="Pression (bar)" T={T}><input inputMode="decimal" disabled={ro} value={f.etancheite.pression_bar} onChange={(e) => maj(["etancheite", "pression_bar"], e.target.value)} style={champ(T)}/></Champ>
            <Champ label="Durée (min)" T={T}><input inputMode="decimal" disabled={ro} value={f.etancheite.duree_min} onChange={(e) => maj(["etancheite", "duree_min"], e.target.value)} style={champ(T)}/></Champ>
            <Champ label="Résultat" T={T}>
              <select disabled={ro} value={f.etancheite.resultat} onChange={(e) => maj(["etancheite", "resultat"], e.target.value)} style={champ(T)}>
                <option value="">— non renseigné —</option>
                {RESULTATS_ETANCHEITE.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </Champ>
          </div>
          {alerte && (
            <div role="alert" style={{ marginTop: 6, display: "flex", gap: 6, alignItems: "center", fontSize: FONT.xs.size + 1, fontWeight: 700, color: "#e15a5a" }}>
              <Icon as={AlertTriangle} size={13}/> {alerte}
            </div>
          )}

          <div style={sousTitre(T)}>Tirage au vide</div>
          <div style={grille}>
            <Champ label={`Vide atteint (${f.tirage_vide.unite})`} T={T}><input inputMode="decimal" disabled={ro} value={f.tirage_vide.valeur} onChange={(e) => maj(["tirage_vide", "valeur"], e.target.value)} style={champ(T)}/></Champ>
            <Champ label="Unité" T={T}>
              <select disabled={ro} value={f.tirage_vide.unite} onChange={(e) => maj(["tirage_vide", "unite"], e.target.value)} style={champ(T)}>
                {UNITES_VIDE.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </Champ>
            <Champ label="Durée (min)" T={T}><input inputMode="decimal" disabled={ro} value={f.tirage_vide.duree_min} onChange={(e) => maj(["tirage_vide", "duree_min"], e.target.value)} style={champ(T)}/></Champ>
          </div>

          <div style={sousTitre(T)}>Mesures de fonctionnement (°C)</div>
          <div style={grille}>
            <Champ label="Froid — soufflage" T={T}><input inputMode="decimal" disabled={ro} value={f.mesures.froid.soufflage_c} onChange={(e) => maj(["mesures", "froid", "soufflage_c"], e.target.value)} style={champ(T)}/></Champ>
            <Champ label="Froid — reprise" T={T}><input inputMode="decimal" disabled={ro} value={f.mesures.froid.reprise_c} onChange={(e) => maj(["mesures", "froid", "reprise_c"], e.target.value)} style={champ(T)}/></Champ>
            <Champ label="Chaud — soufflage" T={T}><input inputMode="decimal" disabled={ro} value={f.mesures.chaud.soufflage_c} onChange={(e) => maj(["mesures", "chaud", "soufflage_c"], e.target.value)} style={champ(T)}/></Champ>
            <Champ label="Chaud — reprise" T={T}><input inputMode="decimal" disabled={ro} value={f.mesures.chaud.reprise_c} onChange={(e) => maj(["mesures", "chaud", "reprise_c"], e.target.value)} style={champ(T)}/></Champ>
          </div>
          <div style={{ marginTop: 8 }}>
            <Champ label="Observations" T={T}>
              <textarea rows={3} disabled={ro} value={f.mesures.observations} onChange={(e) => maj(["mesures", "observations"], e.target.value)} style={{ ...champ(T), resize: "vertical" }}/>
            </Champ>
          </div>

          <div style={sousTitre(T)}>Technicien</div>
          <div style={grille}>
            <Champ label="Technicien (liste des ouvriers)" T={T}>
              <select disabled={ro} value={f.technicien.nom} onChange={(e) => maj(["technicien", "nom"], e.target.value)} style={champ(T)}>
                <option value="">— choisir —</option>
                {techniciens.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </Champ>
            <Champ label="N° d'attestation d'aptitude" T={T}><input disabled={ro} value={f.technicien.attestation_aptitude} onChange={(e) => maj(["technicien", "attestation_aptitude"], e.target.value)} style={champ(T)}/></Champ>
            <Champ label="N° d'attestation de capacité (entreprise)" T={T}>
              <input disabled={ro} value={f.technicien.attestation_capacite_entreprise} placeholder={A_RENSEIGNER}
                onChange={(e) => maj(["technicien", "attestation_capacite_entreprise"], e.target.value)} style={champ(T)}/>
            </Champ>
          </div>
          {referentiel.erreur && (
            <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, color: "#e15a5a" }}>Liste des ouvriers illisible : {referentiel.erreur}</div>
          )}
          {!f.technicien.attestation_capacite_entreprise && (
            <div data-capacite-a-renseigner style={{ marginTop: 6, fontSize: FONT.xs.size + 1, color: "#e0a100", fontWeight: 600 }}>
              N° d'attestation de capacité de l'entreprise : {A_RENSEIGNER} (aucune valeur enregistrée en configuration).
            </div>
          )}

          <div data-a-completer role="status" style={{ marginTop: 14, padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${T?.border}`,
            fontSize: FONT.xs.size + 1, color: manquants.length ? T?.text : "#22c55e", fontWeight: 600, lineHeight: 1.5 }}>
            {texteAComplete(f)}
          </div>

          {message && (
            <div style={{ marginTop: 8, fontSize: FONT.xs.size + 1, fontWeight: 600, color: message.type === "ok" ? "#22c55e" : "#e15a5a" }}>{message.texte}</div>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 10 }}>
            <button type="button" onClick={() => { setEdition(null); setMessage(null); }} disabled={saving} style={bouton(false)}>Fermer</button>
            {!ro && (
              <button type="button" onClick={enregistrer} disabled={saving} style={{ ...bouton(true), opacity: saving ? 0.6 : 1 }}>
                {saving ? "Enregistrement…" : "Enregistrer le brouillon"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
