// src/SousTraitant/EnvoisSousTraitant.jsx — espace sous-traitant : ENVOIS (affichage).
// (projet « Chantiers sous-traités », tâche 13)
//
// Sur la fiche d'un de ses chantiers, le sous-traitant :
//   - envoie un compte rendu de la semaine (semaine en cours ou précédente, quelques mots, photos) ;
//     enregistré à la date du lundi de la semaine choisie (semaineCompteRendu.mjs, base inchangée) ;
//   - dépose ses factures (elles arrivent chez Profero dans le rapprochement des factures) ;
//   - dépose ses documents (décennale, attestation URSSAF, Kbis…), rattachés à son entreprise.
// Aucun appel direct à la base ici : tout passe par `actions` (envoisSousTraitantDonnees.js,
// branché dans EspaceSousTraitant.jsx). Règles et messages : envoisSousTraitantVue.mjs.
// Tant que la base ou la fonction serveur ne sont pas en place : « bientôt disponible ».
// Habillage (17/12/2026) : classes « st-* » de CadreSousTraitant.jsx (style Rénovation), aucune couleur ici.
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  NATURE_PHOTO, NATURE_FACTURE, NATURE_DOCUMENT, TYPES_DOCUMENT, PHOTOS_MAX, TEXTE_MAX,
  MESSAGE_BIENTOT, verifierFichier, verifierCompteRendu, messageDepotReussi,
} from "./envoisSousTraitantVue.mjs";
import { semainesProposees, nbDejaEnvoyes, messageDejaEnvoye } from "./semaineCompteRendu.mjs";

const Info = ({ children }) => <div className="st-info" role="status">{children}</div>;
const Erreur = ({ children }) => <div className="st-erreur" role="alert">{children}</div>;
const Ok = ({ children }) => <div className="st-ok" role="status">{children}</div>;
const Retour = ({ r }) => (r ? <div style={{ marginTop: 10 }}>{r.ok ? <Ok>{r.message}</Ok> : r.indisponible ? <Info>{r.message}</Info> : <Erreur>{r.message}</Erreur>}</div> : null);

/** Date du jour à Paris (AAAA-MM-JJ). */
export const aujourdhuiParis = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());

function CompteRendu({ chantierId, actions, onEnvoye, aujourdhui, envois }) {
  const semaines = semainesProposees(aujourdhui);
  // Date enregistrée = lundi de la semaine choisie (semaine en cours par défaut).
  const [date, setDate] = useState(semaines[0]?.lundi || "");
  const dejaEnvoyes = envois?.etat === "ok" ? nbDejaEnvoyes(envois.comptesRendus.map((r) => r.dateJour), date) : 0;
  const [texte, setTexte] = useState("");
  const [photos, setPhotos] = useState([]);           // { cle, fichier, apercu, depotId|null }
  const [envoi, setEnvoi] = useState(null);           // texte d'avancement
  const [retour, setRetour] = useState(null);
  const champ = useRef(null);
  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.apercu)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const ajouter = (liste) => {
    const nouvelles = [];
    for (const f of Array.from(liste || [])) {
      const refus = verifierFichier(NATURE_PHOTO, f);
      if (refus) { setRetour({ ok: false, message: `${f.name} : ${refus}` }); continue; }
      nouvelles.push({ cle: `${f.name}-${f.size}-${Math.random()}`, fichier: f, apercu: URL.createObjectURL(f), depotId: null });
    }
    setPhotos((p) => [...p, ...nouvelles].slice(0, PHOTOS_MAX));
  };
  const retirer = (cle) => setPhotos((p) => p.filter((x) => { if (x.cle === cle) URL.revokeObjectURL(x.apercu); return x.cle !== cle; }));

  const envoyer = async () => {
    const probleme = verifierCompteRendu({ date, texte, nbPhotos: photos.length, aujourdhui });
    if (probleme) { setRetour({ ok: false, message: probleme }); return; }
    setRetour(null);
    // Photos une par une ; une photo déjà reçue n'est jamais renvoyée (nouvel essai après une coupure).
    const ids = [];
    for (const [i, p] of photos.entries()) {
      if (p.depotId) { ids.push(p.depotId); continue; }
      setEnvoi(`Envoi de la photo ${i + 1} sur ${photos.length}…`);
      const r = await actions.envoyerFichier({ chantierId, nature: NATURE_PHOTO, fichier: p.fichier });
      if (!r.ok) { setEnvoi(null); setRetour({ ...r, message: r.indisponible ? r.message : `Photo ${i + 1} : ${r.message}` }); return; }
      ids.push(r.depotId);
      setPhotos((liste) => liste.map((x) => (x.cle === p.cle ? { ...x, depotId: r.depotId } : x)));
    }
    setEnvoi("Envoi du compte rendu…");
    const r = await actions.envoyerCompteRendu({ chantierId, date, texte: texte.trim(), photos: ids });
    setEnvoi(null);
    setRetour(r);
    if (r.ok) {
      photos.forEach((p) => URL.revokeObjectURL(p.apercu));
      setPhotos([]); setTexte(""); onEnvoye?.();
    }
  };

  return (
    <div className="st-carte st-carte-accent">
      <h2 className="st-h2">Compte rendu de la semaine</h2>
      <p className="st-meta" style={{ marginBottom: 10 }}>Un compte rendu par semaine, à envoyer en fin de semaine.</p>
      <fieldset style={{ border: "none", padding: 0, margin: 0 }}>
        <legend className="st-libelle">Semaine</legend>
        {semaines.map((s) => (
          <label key={s.cle} className="st-texte" style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 15, padding: "6px 0", minHeight: 44, cursor: "pointer" }}>
            <input type="radio" name={`st-cr-semaine-${chantierId}`} value={s.lundi} checked={date === s.lundi} disabled={!!envoi}
              style={{ marginTop: 4, width: 20, height: 20, flex: "none" }} onChange={() => { setDate(s.lundi); setRetour(null); }} />
            <span><strong>{s.titre}</strong><br /><span className="st-meta">{s.libelle}</span></span>
          </label>
        ))}
      </fieldset>
      {dejaEnvoyes > 0 && <div style={{ marginTop: 8 }}><Info>{messageDejaEnvoye(dejaEnvoyes)}</Info></div>}
      <label className="st-libelle" style={{ marginTop: 14 }} htmlFor="st-cr-texte">Ce qui a été fait cette semaine, ce qui bloque</label>
      <textarea id="st-cr-texte" className="st-input" rows={4} maxLength={TEXTE_MAX} value={texte}
        style={{ resize: "vertical", fontFamily: "inherit" }}
        onChange={(e) => { setTexte(e.target.value); setRetour(null); }} />
      <input ref={champ} type="file" accept="image/jpeg,image/png" multiple capture="environment" style={{ display: "none" }}
        onChange={(e) => { ajouter(e.target.files); e.target.value = ""; }} />
      {photos.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(84px, 1fr))", gap: 8, marginTop: 12 }}>
          {photos.map((p) => (
            <div key={p.cle} style={{ position: "relative" }}>
              <img src={p.apercu} alt="" style={{ width: "100%", aspectRatio: "1", objectFit: "cover", borderRadius: 10, display: "block" }} />
              {!envoi && (
                <button type="button" className="st-retirer-photo" aria-label="Retirer cette photo" onClick={() => retirer(p.cle)}>
                  <span aria-hidden="true">×</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
      <button type="button" className="st-btn st-btn-ligne" style={{ width: "100%", marginTop: 12 }} disabled={!!envoi || photos.length >= PHOTOS_MAX}
        onClick={() => champ.current?.click()}>
        {photos.length ? `Ajouter des photos (${photos.length}/${PHOTOS_MAX})` : "Ajouter des photos"}
      </button>
      <button type="button" className="st-btn st-btn-or" style={{ width: "100%", marginTop: 10 }} disabled={!!envoi} onClick={envoyer}>
        {envoi || "Envoyer le compte rendu"}
      </button>
      <Retour r={retour} />
    </div>
  );
}

function Depot({ titre, aide, nature, chantierId, actions, onEnvoye, avecType = false }) {
  const [type, setType] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [retour, setRetour] = useState(null);
  const champ = useRef(null);
  const choisir = () => {
    if (avecType && !type) { setRetour({ ok: false, message: "Choisissez d'abord le type de document." }); return; }
    champ.current?.click();
  };
  const envoyer = async (fichier) => {
    if (!fichier) return;
    const refus = verifierFichier(nature, fichier);
    if (refus) { setRetour({ ok: false, message: refus }); return; }
    setEnvoi(true); setRetour(null);
    const r = await actions.envoyerFichier({ chantierId, nature, typeDocument: avecType ? type : null, fichier });
    setEnvoi(false);
    setRetour(r.ok ? { ok: true, message: messageDepotReussi(nature) } : r);
    if (r.ok) { setType(""); onEnvoye?.(); }
  };
  return (
    <div className="st-carte">
      <h2 className="st-h2">{titre}</h2>
      <p className="st-meta" style={{ marginBottom: 10 }}>{aide}</p>
      {avecType && (
        <>
          <label className="st-libelle" htmlFor={`st-type-${nature}`}>Type de document</label>
          <select id={`st-type-${nature}`} className="st-input" value={type} onChange={(e) => { setType(e.target.value); setRetour(null); }}>
            <option value="">Choisir…</option>
            {Object.entries(TYPES_DOCUMENT).map(([cle, libelle]) => <option key={cle} value={cle}>{libelle}</option>)}
          </select>
        </>
      )}
      <input ref={champ} type="file" accept="application/pdf,image/jpeg,image/png" style={{ display: "none" }}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; envoyer(f); }} />
      <button type="button" className="st-btn st-btn-or" style={{ width: "100%", marginTop: 12 }} disabled={envoi} onClick={choisir}>
        {envoi ? "Envoi…" : nature === NATURE_FACTURE ? "Déposer une facture (PDF ou photo)" : "Déposer un document (PDF ou photo)"}
      </button>
      <Retour r={retour} />
    </div>
  );
}

/** Historique de ses envois sur ce chantier. */
export function HistoriqueEnvois({ envois, onRecharger }) {
  if (!envois) return <div className="st-carte"><Info>Chargement de vos envois…</Info></div>;
  if (envois.etat === "indisponible") return null;           // déjà dit en tête de section
  if (envois.etat === "erreur") {
    return (
      <div className="st-carte">
        <Erreur>Vos envois n'ont pas pu être chargés. Vérifiez votre connexion et réessayez.</Erreur>
        <button type="button" className="st-btn st-btn-ligne" style={{ width: "100%", marginTop: 10 }} onClick={onRecharger}>Réessayer</button>
      </div>
    );
  }
  if (envois.etat !== "ok") return null;
  return (
    <div className="st-carte">
      <h2 className="st-h2">Vos envois</h2>
      <h3 className="st-libelle" style={{ marginTop: 6 }}>Comptes rendus</h3>
      {envois.comptesRendus.length === 0 ? <p className="st-meta">Aucun compte rendu envoyé sur ce chantier.</p>
        : envois.comptesRendus.map((r) => (
          <div key={r.id} className="st-ligne-envoi">
            <p className="st-meta"><strong className="st-valeur">{r.libelle}</strong>{r.nbPhotos ? ` · ${r.nbPhotos} photo${r.nbPhotos > 1 ? "s" : ""}` : ""}{r.auteur ? ` · ${r.auteur}` : ""}</p>
            {r.texte && <p className="st-texte" style={{ fontSize: 15 }}>{r.texte}</p>}
          </div>
        ))}
      <h3 className="st-libelle" style={{ marginTop: 14 }}>Factures</h3>
      {envois.factures.length === 0 ? <p className="st-meta">Aucune facture déposée sur ce chantier.</p>
        : envois.factures.map((f) => (
          <div key={f.id} className="st-ligne-envoi">
            <p className="st-texte" style={{ fontSize: 15, overflowWrap: "anywhere" }}>{f.nom}</p>
            <p className="st-meta">{f.date ? `Déposée le ${f.date} · ` : ""}{f.etat}</p>
          </div>
        ))}
      <h3 className="st-libelle" style={{ marginTop: 14 }}>Documents de votre entreprise</h3>
      {envois.documents.length === 0 ? <p className="st-meta">Aucun document déposé.</p>
        : envois.documents.map((d) => (
          <div key={d.id} className="st-ligne-envoi">
            <p className="st-texte" style={{ fontSize: 15 }}><strong>{d.type}</strong></p>
            <p className="st-meta" style={{ overflowWrap: "anywhere" }}>{d.nom}{d.date ? ` · déposé le ${d.date}` : ""}</p>
          </div>
        ))}
    </div>
  );
}

/**
 * Section « Envois » de la fiche chantier.
 * @param {{ fiche: object, actions: { lireEnvois, envoyerFichier, envoyerCompteRendu }, aujourdhui?: string }} p
 */
export default function EnvoisSousTraitant({ fiche, actions, aujourdhui = aujourdhuiParis() }) {
  const [envois, setEnvois] = useState(null);
  const charger = useCallback(async () => {
    setEnvois(null);
    setEnvois(await actions.lireEnvois(fiche.id));
  }, [actions, fiche.id]);
  useEffect(() => { charger(); }, [charger]);

  if (envois?.etat === "indisponible") {
    return (
      <div className="st-carte">
        <h2 className="st-h2">Photos, comptes rendus, factures et documents</h2>
        <Info>{MESSAGE_BIENTOT}</Info>
      </div>
    );
  }
  if (envois?.etat === "introuvable") return null;          // la fiche dit déjà « plus confié »
  return (
    <>
      {fiche.archive ? (
        <div className="st-carte"><Info>Ce chantier est archivé : les comptes rendus et les factures y sont fermés. Vous pouvez encore déposer les documents de votre entreprise.</Info></div>
      ) : (
        <>
          <CompteRendu chantierId={fiche.id} actions={actions} onEnvoye={charger} aujourdhui={aujourdhui} envois={envois} />
          <Depot titre="Vos factures" nature={NATURE_FACTURE} chantierId={fiche.id} actions={actions} onEnvoye={charger}
            aide="Déposez ici vos factures pour ce chantier. Profero les reçoit dans son rapprochement des factures, rattachées à vous et à ce chantier." />
        </>
      )}
      <Depot titre="Documents de votre entreprise" nature={NATURE_DOCUMENT} chantierId={fiche.id} actions={actions} onEnvoye={charger} avecType
        aide="Assurance décennale, attestation URSSAF, Kbis… Ils sont rattachés à votre entreprise chez Profero." />
      <HistoriqueEnvois envois={envois} onRecharger={charger} />
    </>
  );
}
