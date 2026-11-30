// src/Invest/opportunites/PhotosOpportunite.jsx — section « Photos » de l'écran
// détail d'une opportunité (tâche 9) : choisir parmi les photos et plans du
// bien, ordonner, désigner la principale, cocher les droits de diffusion et
// noter l'origine. À la sélection, la photo est COPIÉE (2000 px max, JPEG) dans
// le bucket privé `invest-opportunites` ; l'affichage passe par des liens
// signés. Les règles sont dans photosOpportunite.mjs.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabase";
import {
  photosCandidates, photosDeSelection, normaliser, ajouterPhoto, retirerPhoto, deplacerPhoto, designerPrincipale, majPhoto,
  evaluerPhotos, peutAjouter, ORIGINES, MAX_PHOTOS,
} from "./photosOpportunite.js";
import { chargerFichiersBien, urlsSignees, urlsFichiersBien, copierPhoto, enregistrerPhotos, supprimerCopie } from "./photosSupabase.js";

const ROUGE = "#dc2626", VERT = "#16a34a";

export default function PhotosOpportunite({ T, opp, bien, modifiable, auteurId, onChange }) {
  const photos = useMemo(() => normaliser(photosDeSelection(opp.selection)), [opp.selection]);
  const [urls, setUrls] = useState({});
  const [fichiers, setFichiers] = useState(null); // null = pas encore chargés
  const [apercus, setApercus] = useState({});
  const [choix, setChoix] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");

  const cheminsKey = photos.map((p) => p.chemin).join("|");
  useEffect(() => {
    let vivant = true;
    urlsSignees(supabase, photos.map((p) => p.chemin)).then((u) => { if (vivant) setUrls(u); });
    return () => { vivant = false; };
  }, [cheminsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const ouvrirChoix = useCallback(async () => {
    setChoix(true);
    if (fichiers !== null) return;
    const noms = await chargerFichiersBien(supabase, bien.id);
    setFichiers(noms);
    setApercus(await urlsFichiersBien(supabase, bien.id, noms));
  }, [bien?.id, fichiers]);

  const candidates = useMemo(() => photosCandidates({ bien, fichiers: fichiers || [] }), [bien, fichiers]);
  const dejaPrises = new Set(photos.map((p) => p.source).filter(Boolean));
  const evaluation = evaluerPhotos(opp.selection);

  const sauver = async (suite, avant = opp) => {
    const r = await enregistrerPhotos(supabase, avant, suite, auteurId);
    if (!r.ok) setErreur(r.erreur);
    return r.ok;
  };
  const agir = async (f) => {
    setOccupe(true); setErreur("");
    try { await f(); } finally { setOccupe(false); }
    onChange?.();
  };

  const choisir = (c) => agir(async () => {
    if (!peutAjouter(photos)) { setErreur(`Au plus ${MAX_PHOTOS} photos.`); return; }
    const copie = await copierPhoto(supabase, { opportuniteId: opp.id, bienId: bien.id, candidate: c });
    if (copie.erreur) { setErreur(copie.erreur); return; }
    const ok = await sauver(ajouterPhoto(photos, { chemin: copie.chemin, source: c.cle }));
    if (!ok) await supprimerCopie(supabase, copie.chemin);
  });
  const modifier = (suite) => agir(() => sauver(suite));

  const bouton = { padding: "2px 8px" };
  return (
    <div style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "14px 16px", marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 10, alignItems: "center" }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: T.text }}>Photos</div>
        <span style={{ fontSize: 12, fontWeight: 800, color: evaluation.selectionnees.ok && evaluation.droits.ok ? VERT : ROUGE }}>
          {photos.length} sélectionnée(s){evaluation.droits.ok ? " · droits vérifiés" : evaluation.droits.detail ? ` · ${evaluation.droits.detail}` : ""}
        </span>
      </div>
      {erreur && <div role="alert" style={{ color: ROUGE, fontSize: 13, marginBottom: 8 }}>{erreur}</div>}
      {photos.length === 0 && <div style={{ fontSize: 13, color: T.textMuted, marginBottom: 8 }}>Aucune photo sélectionnée. Les photos choisies sont copiées (2000 px au plus) pour les supports de diffusion.</div>}

      <div style={{ display: "grid", gap: 10 }}>
        {photos.map((p, i) => (
          <div key={p.chemin} style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap", border: `1px solid ${T.border}`, borderRadius: 10, padding: 8 }}>
            {urls[p.chemin]
              ? <img src={urls[p.chemin]} alt={`Photo ${p.ordre}`} style={{ width: 120, height: 90, objectFit: "cover", borderRadius: 8 }} />
              : <div style={{ width: 120, height: 90, borderRadius: 8, background: T.input, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, color: T.textMuted }}>Chargement…</div>}
            <div style={{ flex: 1, minWidth: 220, display: "grid", gap: 6 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: T.text }}>#{p.ordre}{p.principale ? " · photo principale" : ""}</div>
              <label style={{ fontSize: 12.5, color: T.text, display: "flex", gap: 6, alignItems: "center" }}>
                <input type="checkbox" checked={p.droits_verifies} disabled={!modifiable || occupe} onChange={(e) => modifier(majPhoto(photos, p.chemin, { droits_verifies: e.target.checked }))} />
                Droits de diffusion vérifiés
              </label>
              <label style={{ fontSize: 12.5, color: T.textMuted, display: "flex", gap: 6, alignItems: "center" }}>
                Origine
                <select className="inv-sel" value={p.origine || ""} disabled={!modifiable || occupe} onChange={(e) => modifier(majPhoto(photos, p.chemin, { origine: e.target.value || null }))}>
                  <option value="">À noter</option>
                  {ORIGINES.map((o) => <option key={o.valeur} value={o.valeur}>{o.libelle}</option>)}
                </select>
              </label>
              {modifiable && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button className="inv-btn inv-btn-out inv-btn-sm" style={bouton} disabled={occupe || i === 0} aria-label="Monter" onClick={() => modifier(deplacerPhoto(photos, p.chemin, -1))}>↑</button>
                  <button className="inv-btn inv-btn-out inv-btn-sm" style={bouton} disabled={occupe || i === photos.length - 1} aria-label="Descendre" onClick={() => modifier(deplacerPhoto(photos, p.chemin, 1))}>↓</button>
                  <button className="inv-btn inv-btn-out inv-btn-sm" disabled={occupe || p.principale} onClick={() => modifier(designerPrincipale(photos, p.chemin))}>Photo principale</button>
                  <button className="inv-btn inv-btn-out inv-btn-sm" disabled={occupe} onClick={() => { if (window.confirm("Retirer cette photo de la sélection ? Sa copie sera supprimée, sauf si une version validée l'utilise (l'original du bien n'est jamais touché).")) modifier(retirerPhoto(photos, p.chemin)); }}>Retirer</button>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {modifiable ? (
        <div style={{ marginTop: 10 }}>
          {!choix
            ? <button className="inv-btn inv-btn-gold" disabled={occupe || !peutAjouter(photos)} onClick={ouvrirChoix}>Choisir parmi les photos du bien</button>
            : (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>Photos et plans du bien</div>
                  <button className="inv-btn inv-btn-out inv-btn-sm" onClick={() => setChoix(false)}>Fermer</button>
                </div>
                {fichiers === null && <div style={{ fontSize: 13, color: T.textMuted }}>Chargement…</div>}
                {fichiers !== null && candidates.length === 0 && <div style={{ fontSize: 13, color: T.textMuted }}>Le bien n'a aucune photo ni plan (dossier investisseur ou documents).</div>}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))", gap: 8 }}>
                  {candidates.map((c) => {
                    const prise = dejaPrises.has(c.cle);
                    const src = c.url || apercus[c.fichier];
                    return (
                      <button key={c.cle} type="button" disabled={occupe || prise} onClick={() => choisir(c)}
                        style={{ textAlign: "left", border: `1px solid ${T.border}`, borderRadius: 8, padding: 4, background: "transparent", cursor: prise ? "default" : "pointer", opacity: prise ? 0.5 : 1 }}>
                        {src ? <img src={src} alt="" loading="lazy" style={{ width: "100%", height: 80, objectFit: "cover", borderRadius: 6 }} />
                          : <div style={{ height: 80, borderRadius: 6, background: T.input }} />}
                        <div style={{ fontSize: 11.5, color: T.text, marginTop: 4, wordBreak: "break-word" }}>{c.libelle}{c.type === "plan" ? " (plan)" : ""}</div>
                        <div style={{ fontSize: 11, color: T.textMuted }}>{prise ? "Déjà sélectionnée" : occupe ? "…" : "Copier dans l'opportunité"}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
        </div>
      ) : <div style={{ fontSize: 12, color: T.textMuted, marginTop: 8 }}>La sélection est verrouillée à ce statut.</div>}
    </div>
  );
}
