// src/Renovation/PhotosMiseEnServiceClim.jsx — les 4 photos obligatoires de
// la fiche de mise en service clim (pôle Énergie, tâche 2.1 ;
// docs/projets/pole-energie.md). Affiché dans BlocMiseEnServiceClim.
//
// Une case par emplacement (PHOTOS_MISE_EN_SERVICE) : vignette, date du
// fichier et de dépôt, bouton « Prendre ou choisir la photo » (appareil
// photo du téléphone ou fichier). Le dépôt demande une fiche déjà
// enregistrée (la photo est rangée sous le dossier de la fiche) ; la
// référence est ensuite à enregistrer avec le brouillon. Fiche signée ou
// lecture seule : vignettes seulement.
// Stockage et lecture : miseEnServiceClimPhotos.js (aucun accès direct ici).
import React, { useEffect, useState } from "react";
import { Camera, AlertTriangle } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS } from "../constants";
import { PHOTOS_MISE_EN_SERVICE, photosNormalisees, photoDe } from "./miseEnServiceClim.js";
import { deposerPhotoMiseEnService, urlPhotoMiseEnService } from "./miseEnServiceClimPhotos.js";
import { dateHeureFr } from "./securitePdf.js";

function Vignette({ path, T }) {
  const [etat, setEtat] = useState({ url: null, erreur: null });
  useEffect(() => {
    let actif = true;
    setEtat({ url: null, erreur: null });
    urlPhotoMiseEnService(path).then((r) => { if (actif) setEtat(r); });
    return () => { actif = false; };
  }, [path]);
  if (etat.erreur) return <div style={{ fontSize: FONT.xs.size, color: "#e15a5a" }}>Photo illisible : {etat.erreur}</div>;
  if (!etat.url) return <div style={{ fontSize: FONT.xs.size, color: T?.textMuted }}>Chargement de la photo…</div>;
  return (
    <a href={etat.url} target="_blank" rel="noreferrer">
      <img src={etat.url} alt="" style={{ width: "100%", maxHeight: 160, objectFit: "cover", borderRadius: 8, display: "block" }}/>
    </a>
  );
}

export default function PhotosMiseEnServiceClim({ ficheId = null, photos = [], onChange, ro = false, T, acc = {} }) {
  const [envoi, setEnvoi] = useState(null);        // emplacement en cours d'envoi
  const [message, setMessage] = useState(null);    // { type, texte }
  const liste = photosNormalisees(photos);

  const deposer = async (emplacement, file) => {
    if (!file || ro || !ficheId) return;
    setEnvoi(emplacement); setMessage(null);
    const r = await deposerPhotoMiseEnService({ ficheId, emplacement, file });
    setEnvoi(null);
    if (r.erreur || !r.photo) { setMessage({ type: "err", texte: "Photo non déposée : " + (r.erreur || "erreur inconnue") }); return; }
    onChange?.([...liste.filter((p) => p.emplacement !== emplacement), r.photo]);
    setMessage({ type: "ok", texte: "Photo déposée : enregistrez le brouillon pour la garder sur la fiche." });
  };

  return (
    <div data-photos-mise-en-service>
      {!ficheId && !ro && (
        <div style={{ fontSize: FONT.xs.size + 1, color: T?.textMuted, marginBottom: 8 }}>
          Enregistrez d'abord le brouillon : les photos se déposent ensuite, une par case.
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
        {PHOTOS_MISE_EN_SERVICE.map((emp) => {
          const p = photoDe(liste, emp.id);
          return (
            <div key={emp.id} data-photo-emplacement={emp.id}
              style={{ border: `1px solid ${p ? T?.border : "#e0a100"}`, borderRadius: RADIUS.md, padding: 8, display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: FONT.xs.size + 1, fontWeight: 800, color: T?.text }}>{emp.label}</div>
              <div style={{ fontSize: FONT.xs.size, color: T?.textMuted }}>{emp.aide}</div>
              {p ? (<>
                <Vignette path={p.path} T={T}/>
                <div style={{ fontSize: FONT.xs.size, color: T?.textSub }}>
                  Prise le {p.prise_le ? dateHeureFr(p.prise_le) : "date inconnue"} (date du fichier) — déposée le {p.deposee_le ? dateHeureFr(p.deposee_le) : "date inconnue"}
                </div>
              </>) : (
                <div style={{ fontSize: FONT.xs.size, fontWeight: 700, color: "#e0a100", display: "flex", gap: 4, alignItems: "center" }}>
                  <Icon as={AlertTriangle} size={12}/> Photo obligatoire, pas encore déposée
                </div>
              )}
              {!ro && ficheId && (
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 10px", borderRadius: RADIUS.md,
                  border: `1px solid ${T?.border}`, fontSize: FONT.xs.size + 1, fontWeight: 700, color: T?.textSub,
                  cursor: envoi ? "wait" : "pointer", opacity: envoi && envoi !== emp.id ? 0.5 : 1, minHeight: 34 }}>
                  <Icon as={Camera} size={13}/> {envoi === emp.id ? "Envoi…" : p ? "Remplacer la photo" : "Prendre ou choisir la photo"}
                  <input type="file" accept="image/*" capture="environment" disabled={!!envoi} style={{ display: "none" }}
                    onChange={(e) => { const fichier = e.target.files?.[0]; e.target.value = ""; deposer(emp.id, fichier); }}/>
                </label>
              )}
            </div>
          );
        })}
      </div>
      {message && (
        <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, fontWeight: 600, color: message.type === "ok" ? (acc.ok || "#22c55e") : "#e15a5a" }}>{message.texte}</div>
      )}
    </div>
  );
}
