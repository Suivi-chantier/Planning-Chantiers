// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — bloc « PDF iMapper (photos des pièces) » de l'onglet Plan et
// import (projet plan-decoupe-premiers-retours, tâche 2).
//   - PDF à traiter (`aEnregistrer` : joint au DXF, ajouté après coup, ou repris
//     de la visite terrain) : lecture par la page Plans de Rénovation
//     (lecturePdfImapper.js), puis envoi des photos et de la fiche du PDF dans
//     le stockage privé (pdfImapperDonnees.js), avec l'avancement ;
//   - contrôle : chaque pièce du PDF retrouvée (ou non) dans le plan par sa
//     surface, écarts de surface, pièces du plan absentes du PDF
//     (pdfImapperPlan.mjs) ; photos de chaque pièce du PDF consultables ici,
//     même quand la pièce n'est pas retrouvée.
// Une lecture impossible reste visible : « PDF illisible » n'est jamais « aucun PDF ».
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useRef, useState } from "react";
import { FileText } from "lucide-react";
import { Icon } from "../../../ui";
import { enregistrerPdfImapper } from "../../donnees/pdfImapperDonnees.js";
import { lireFichierPdfImapper } from "./lecturePdfImapper.js";
import { TITRE_PDF, MSG_POSITIONS_PHOTOS, resumeRapprochement } from "./pdfImapperPlan.js";
import { VAR } from "../couleursPlan.js";
import PhotosPiece from "./PhotosPiece.jsx";

const PASTILLE = { retrouvee: ["succes", "retrouvée"], modifiee: ["info", "modifiée dans l'application"], ecart: ["reserve", "écart de surface"], ambigue: ["bloquant", "non retrouvée"], non_retrouvee: ["bloquant", "non retrouvée"] };

/** pdf : { charge, fiche, erreur } ; rapprochement : rapprocherPdfPlan ; aEnregistrer : { fichier, existant, n } ; onFiche(fiche). */
export default function BlocPdfImapper({ T, s, etude, niveau, pdf, rapprochement, aEnregistrer = null, onFiche }) {
  const [travail, setTravail] = useState({ etape: "repos" });
  const [ouverte, setOuverte] = useState(null); // numéro de la pièce du PDF dont les photos sont dépliées
  const vu = useRef(null);
  useEffect(() => {
    if (!aEnregistrer || vu.current === aEnregistrer.n) return;
    vu.current = aEnregistrer.n;
    (async () => {
      const { fichier, existant } = aEnregistrer;
      setTravail({ etape: "lecture", nom: fichier?.name || existant?.nom });
      let entrees;
      try { entrees = await lireFichierPdfImapper(fichier); } catch (e) { setTravail({ etape: "erreur", message: `PDF illisible : ${e?.message || e}` }); return; }
      const total = entrees.reduce((n, e) => n + (e.images?.length || 0), 0);
      setTravail({ etape: "envoi", fait: 0, total });
      const r = await enregistrerPdfImapper({ etudeId: etude.id, niveauId: niveau.id, entrees, fichierPdf: existant ? null : fichier, pdfExistant: existant,
        source: existant ? "visite" : "depot", date: new Date().toISOString(), onProgres: (fait) => setTravail((t) => ({ ...t, fait })) });
      if (r.erreur) { setTravail({ etape: "erreur", message: r.erreur }); return; }
      setTravail({ etape: "fini", echecs: r.echecs });
      onFiche?.(r.fiche);
    })();
  }, [aEnregistrer?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const r = rapprochement;
  const pastille = (statut) => {
    const [cle, texte] = PASTILLE[statut];
    const c = VAR.etat[cle];
    return <span style={{ fontSize: 12, fontWeight: 700, padding: "0 8px", borderRadius: 999, border: `1px solid ${c.bord}`, background: c.fond, color: c.texte, whiteSpace: "nowrap" }}>{texte}</span>;
  };
  return (
    <div data-plan-v2-pdf-imapper={pdf.fiche ? "present" : pdf.erreur ? "illisible" : "absent"} style={{ marginTop: 12, padding: "8px 12px", border: `1px solid ${T.border}`, borderRadius: 12 }}>
      <div style={{ fontWeight: 700, fontSize: 14 }}><Icon as={FileText} size={14}/> {TITRE_PDF}</div>
      {travail.etape === "lecture" && <div style={{ fontSize: 13, marginTop: 4 }} role="status">Lecture du PDF « {travail.nom} » (pages des pièces, photos)…</div>}
      {travail.etape === "envoi" && <div style={{ fontSize: 13, marginTop: 4 }} role="status">Envoi des photos dans le stockage privé : {travail.fait} / {travail.total}…</div>}
      {travail.etape === "erreur" && <div style={{ ...s.erreur, marginTop: 4 }} data-plan-v2-pdf-erreur="">{travail.message}</div>}
      {travail.etape === "fini" && travail.echecs.length > 0 && (
        <div style={{ ...s.erreur, marginTop: 4 }}>{travail.echecs.length} photo(s) non enregistrée(s) : {travail.echecs.join(", ")}. Rejoignez le PDF pour réessayer.</div>
      )}
      {!pdf.charge ? <div style={{ ...s.vide, marginTop: 4 }}>Lecture du PDF du niveau…</div>
        : pdf.erreur ? <div style={{ ...s.erreur, marginTop: 4 }}>PDF du niveau illisible ({pdf.erreur}) : noms et photos du PDF inconnus pour l'instant.</div>
          : !pdf.fiche ? (
            <div style={{ fontSize: 13, color: T.textSub, marginTop: 4 }}>
              Aucun PDF iMapper pour ce niveau : les pièces gardent « Pièce à définir N » et n'ont pas de photos. Joignez le PDF « pour les devis » avec « Joindre le PDF iMapper ».
            </div>
          ) : (<>
            <div style={{ fontSize: 13, marginTop: 4 }} data-plan-v2-pdf-resume="">
              <b>{pdf.fiche.pdf?.nom}</b>{pdf.fiche.source === "visite" ? " (visite terrain)" : ""} — {resumeRapprochement(r)}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 8 }}>
              {r.lignes.map((l) => (
                <div key={l.num} data-plan-v2-pdf-piece={l.num} data-statut={l.statut} style={{ fontSize: 13 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    {pastille(l.statut)}<span style={{ flex: "1 1 220px" }}>{l.texte}</span>
                    {l.photos.length > 0 && (
                      <button type="button" onClick={() => setOuverte(ouverte === l.num ? null : l.num)} style={s.boutonDiscret} aria-expanded={ouverte === l.num}>
                        {ouverte === l.num ? "Masquer les photos" : `Photos (${l.photos.length})`}
                      </button>
                    )}
                  </div>
                  {ouverte === l.num && <PhotosPiece T={T} s={s} titre={`${l.nom} du PDF`} photos={l.photos}/>}
                </div>
              ))}
              {r.sansPdf.map((p) => (
                <div key={p.id} data-plan-v2-pdf-absente={p.id} style={{ fontSize: 13, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12, fontWeight: 700, padding: "0 8px", borderRadius: 999, border: `1px solid ${T.border}`, color: T.textSub }}>{p.creee ? "créée dans l'application" : "absente du PDF"}</span>
                  <span>{p.texte}</span>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 12, color: T.textSub, marginTop: 8 }}>{MSG_POSITIONS_PHOTOS} Pièce retrouvée : cliquez-la sur le plan ou dans la liste pour voir ses photos.</div>
          </>)}
    </div>
  );
}
