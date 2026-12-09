// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — une étude ouverte : en-tête (nom, adresse, notes),
// archivage, bâtiments et niveaux (BlocBatiments), étapes à venir.
// On n'efface jamais une étude : on l'archive (elle reste consultable avec
// « Afficher les études archivées »).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from "react";
import { ArrowLeft, Archive, ArchiveRestore, Clock } from "lucide-react";
import { Icon } from "../../ui";
import { supabase } from "../../supabase";
import { archiverEtude } from "../donnees/etudesDonnees.js";
import { ETAPES_A_VENIR } from "./saisieNiveau.js";
import { stylesPlanV2 } from "./stylesPlanV2.js";
import BlocBatiments from "./BlocBatiments.jsx";

const dateFr = (d) => (d ? new Date(d).toLocaleDateString("fr-FR") : "");

export default function EcranEtude({ T, acc, etudeInitiale, chantier, onRetour }) {
  const s = stylesPlanV2(T, acc);
  const [etude, setEtude] = useState(etudeInitiale);
  const [archivage, setArchivage] = useState({ enCours: false, erreur: null });
  const archivee = !!etude.archivee_le;

  const basculerArchive = async () => {
    const question = archivee
      ? `Ressortir l'étude « ${etude.nom} » des archives ?`
      : `Archiver l'étude « ${etude.nom} » ?\nRien n'est supprimé : elle disparaît de la liste des études en cours et reste consultable avec « Afficher les études archivées ».`;
    if (!window.confirm(question)) return;
    setArchivage({ enCours: true, erreur: null });
    const r = await archiverEtude(supabase, etude.id, !archivee);
    if (r.erreur) { setArchivage({ enCours: false, erreur: `${archivee ? "Désarchivage" : "Archivage"} impossible : ${r.erreur}` }); return; }
    setEtude(r.etude);
    setArchivage({ enCours: false, erreur: null });
  };

  return (
    <>
      <div style={{ marginBottom: 10 }}>
        <button onClick={onRetour} style={s.bouton()}><Icon as={ArrowLeft} size={14}/> Toutes les études{chantier?.nom ? ` de « ${chantier.nom} »` : ""}</button>
      </div>

      <div style={s.card}>
        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, color: T.textMuted, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.5 }}>
              Étude{chantier?.nom ? ` · chantier « ${chantier.nom} »` : ""}
            </div>
            <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2 }}>{etude.nom}</div>
            <div style={{ fontSize: 12.5, color: T.textSub, marginTop: 4 }}>
              Adresse : {etude.adresse ? etude.adresse : <span style={s.inconnu}>non renseignée</span>} · créée le {dateFr(etude.created_at)}
            </div>
            {etude.notes && <div style={{ fontSize: 13, color: T.textSub, marginTop: 6, whiteSpace: "pre-wrap" }}>{etude.notes}</div>}
            {archivee && (
              <div style={{ marginTop: 8, fontSize: 12.5, fontWeight: 700, color: T.textSub }}>
                <Icon as={Archive} size={12}/> Étude archivée le {dateFr(etude.archivee_le)}.
              </div>
            )}
          </div>
          <button onClick={basculerArchive} disabled={archivage.enCours} style={s.boutonDiscret}>
            <Icon as={archivee ? ArchiveRestore : Archive} size={12}/> {archivage.enCours ? "…" : archivee ? "Ressortir des archives" : "Archiver l'étude"}
          </button>
        </div>
        {archivage.erreur && <div style={{ ...s.erreur, marginTop: 8 }}>{archivage.erreur}</div>}
      </div>

      <BlocBatiments T={T} acc={acc} etudeId={etude.id} lectureSeule={archivee}/>

      <div style={s.card}>
        <div style={s.titre}>Étapes suivantes de l'étude</div>
        <div style={{ fontSize: 12.5, color: T.textSub, marginBottom: 10 }}>
          Ces étapes ne sont pas encore disponibles dans l'application : elles arrivent au fil des prochaines mises à jour.
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {ETAPES_A_VENIR.map((e) => (
            <div key={e.cle} data-plan-v2-etape-a-venir={e.cle}
              style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 12px", border: `1px dashed ${T.border}`, borderRadius: 12, color: T.textMuted }}>
              <Icon as={Clock} size={15} style={{ marginTop: 2, flexShrink: 0 }}/>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>{e.titre} <span style={{ fontWeight: 600, fontSize: 11.5, marginLeft: 6, padding: "1px 8px", borderRadius: 999, border: `1px solid ${T.border}` }}>à venir</span></div>
                <div style={{ fontSize: 12.5 }}>{e.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
