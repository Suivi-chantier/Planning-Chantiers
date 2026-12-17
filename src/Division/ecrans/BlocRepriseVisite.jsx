// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — carte « Visite terrain du bien » d'une étude (tâche 5 du
// projet visite-terrain-plan-decoupe).
//
// Affichée quand l'étude est rattachée à un bien (avant l'achat), ou à une
// opération issue d'un bien (operations.invest_bien_id).
// « Reprendre la visite terrain » pré-remplit la fiche du bâtiment, crée les
// niveaux du relevé laser et propose d'importer le DXF de chaque niveau par
// l'import existant (le fichier est présélectionné, l'import part au clic sur
// « Lancer l'import »). Rien de ce qui est déjà saisi dans l'étude n'est
// remplacé ; un résumé dit ce qui a été repris.
// Projet plan-decoupe-premiers-retours, tâche 2 : le PDF iMapper du niveau, s'il
// a été déposé à la visite, est téléchargé avec le DXF (droits de l'utilisateur,
// lecture seule côté Invest) et joint à l'import ; il n'est pas recopié (son
// chemin dans le stockage du bien est noté), seules ses photos sont extraites.
// Lectures côté Invest : ../visite/lectureVisiteBien.js (lecture seule) ;
// écritures : ../donnees/repriseDonnees.js (chemins existants de Profero Plan).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useState } from "react";
import { ClipboardList, Download } from "lucide-react";
import { Icon } from "../../ui";
import { supabase } from "../../supabase";
import { lireApercuReprise, reprendreVisite } from "../donnees/repriseDonnees.js";
import { lireBienAvecVisite, bienDeOperation, telechargerFichierVisite } from "../visite/lectureVisiteBien.js";
import { libelleBien, resumeReprise } from "../visite/repriseVisite.js";

const pl = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

// onNiveauxVisite([{ libelle, hspM }]) : niveaux de la visite (hauteur MESURÉE ou null), pour que le
// formulaire de niveau propose « Reprendre 2,62 m mesurés à la visite » (sans rien écrire d'office).
export default function BlocRepriseVisite({ T, s, etude, lectureSeule = false, revision = "", onRepris, onImporterPlan, onNiveauxVisite = null }) {
  const [bien, setBien] = useState({ charge: false, bien: null, erreur: null, absent: false });
  const [apercu, setApercu] = useState({ charge: false, apercu: null, erreur: null });
  const [reprise, setReprise] = useState({ enCours: false, lignes: null, erreur: null });
  const [import_, setImport] = useState({ cle: null, erreur: null });

  // Bien de l'étude : rattachement direct, sinon bien dont l'opération de l'étude est issue.
  useEffect(() => {
    let actif = true;
    (async () => {
      let bienId = etude.invest_bien_id || null;
      if (!bienId && etude.operation_id) {
        const o = await bienDeOperation(supabase, etude.operation_id);
        if (o.erreur) { if (actif) setBien({ charge: true, bien: null, erreur: o.erreur, absent: false }); return; }
        bienId = o.bienId;
      }
      if (!bienId) { if (actif) setBien({ charge: true, bien: null, erreur: null, absent: true }); return; }
      const r = await lireBienAvecVisite(supabase, bienId);
      if (actif) setBien({ charge: true, bien: r.bien, erreur: r.erreur || (r.bien ? null : "bien introuvable ou non autorisé (accès au Stock de biens de Profero Invest nécessaire)"), absent: false });
    })();
    return () => { actif = false; };
  }, [etude.invest_bien_id, etude.operation_id]);

  const chargerApercu = useCallback(async () => {
    if (!bien.bien) return;
    const r = await lireApercuReprise(supabase, { etude, bien: bien.bien });
    setApercu({ charge: true, apercu: r.apercu, erreur: r.erreur });
    onNiveauxVisite?.((r.apercu?.niveaux || []).map((n) => ({ libelle: n.libelle, hspM: n.hspM })));
  }, [bien.bien, etude]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { chargerApercu(); }, [chargerApercu, revision]);

  if (!bien.charge || bien.absent) return null;

  const reprendre = async () => {
    setReprise({ enCours: true, lignes: null, erreur: null });
    const r = await reprendreVisite(supabase, { etude, bien: bien.bien });
    if (r.erreur) { setReprise({ enCours: false, lignes: null, erreur: r.erreur }); return; }
    setReprise({ enCours: false, lignes: resumeReprise(r.bilan), erreur: null });
    onRepris?.();
    await chargerApercu();
  };

  const importer = async (n) => {
    setImport({ cle: n.cle, erreur: null });
    const r = await telechargerFichierVisite(supabase, { bienId: bien.bien.id, chemin: n.dxf.chemin, nom: n.dxf.nom });
    if (r.erreur || !r.fichier) { setImport({ cle: null, erreur: `Plan de la visite non téléchargé : ${r.erreur || "réponse vide"}` }); return; }
    let pdf = null, avis = null;
    if (n.pdf) {
      const p = await telechargerFichierVisite(supabase, { bienId: bien.bien.id, chemin: n.pdf.chemin, nom: n.pdf.nom });
      if (p.fichier) pdf = { fichier: p.fichier, existant: { nom: n.pdf.nom || p.fichier.name, bucket: "invest-documents", chemin: n.pdf.chemin, taille: p.fichier.size ?? null } };
      else avis = `PDF iMapper de la visite non téléchargé (${p.erreur || "réponse vide"}) : le plan est importé sans ses photos.`;
    }
    setImport({ cle: null, erreur: avis });
    onImporterPlan?.(n.niveauId, r.fichier, pdf);
  };

  const a = apercu.apercu;
  const aImporter = a ? a.niveaux.filter((n) => n.importPropose && n.niveauId) : [];
  return (
    <div style={s.card} data-plan-v2-reprise-visite="">
      <div style={s.titre}><Icon as={ClipboardList} size={15}/> Visite terrain du bien{bien.bien ? ` « ${libelleBien(bien.bien)} »` : ""}</div>
      {bien.erreur ? (
        <div style={s.erreur}>Visite du bien illisible : {bien.erreur}.</div>
      ) : !apercu.charge ? (
        <div style={s.vide}>Lecture de la visite…</div>
      ) : apercu.erreur ? (
        <div style={s.erreur}>État de l'étude illisible ({apercu.erreur}) : la reprise n'est pas proposée.</div>
      ) : (
        <>
          <div style={{ fontSize: 13, color: T.textSub, marginBottom: 8 }} data-plan-v2-reprise-apercu="">
            {a.vide ? "La visite terrain de ce bien ne contient encore ni relevé technique ni relevé laser." : (
              <>À reprendre : {pl(a.ficheBatiment.repris.length, "réponse")} de la fiche du bâtiment
                {a.ficheBatiment.conserves.length ? ` (${a.ficheBatiment.conserves.length} déjà saisie${a.ficheBatiment.conserves.length > 1 ? "s" : ""} dans l'étude, conservée${a.ficheBatiment.conserves.length > 1 ? "s" : ""})` : ""}
                {" · "}{pl(a.niveaux.filter((n) => n.action === "creer").length, "niveau")} à créer
                {a.niveaux.some((n) => n.action === "existant") ? ` · ${a.niveaux.filter((n) => n.action === "existant").length} déjà présent(s)` : ""}
                {" · "}{pl(a.niveaux.filter((n) => n.dxf).length, "plan DXF")} dans la visite.
                {" "}Rien de ce qui est déjà saisi dans l'étude n'est remplacé ; une hauteur sous plafond non mesurée reste inconnue.</>
            )}
          </div>
          {!lectureSeule && !a.vide && (
            <button onClick={reprendre} disabled={reprise.enCours} style={s.boutonPrincipal(!reprise.enCours)} data-plan-v2-reprendre-visite="">
              {reprise.enCours ? "Reprise en cours…" : "Reprendre la visite terrain"}
            </button>
          )}
          {lectureSeule && <div style={{ fontSize: 13, color: T.textSub }}>Étude archivée : consultation seule.</div>}
          {reprise.erreur && <div style={{ ...s.erreur, marginTop: 8 }}>Reprise impossible : {reprise.erreur}</div>}
          {reprise.lignes && (
            <div data-plan-v2-reprise-resume="" style={{ marginTop: 8, padding: "8px 12px", border: `1px solid ${T.border}`, borderRadius: 12, fontSize: 13 }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>Ce qui a été repris de la visite</div>
              {reprise.lignes.map((l, i) => <div key={i}>• {l}</div>)}
            </div>
          )}
          {!lectureSeule && aImporter.length > 0 && (
            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }} data-plan-v2-reprise-plans="">
              {aImporter.map((n) => (
                <div key={n.cle} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 13 }}>
                  <span>Niveau « {n.libelle} » : {n.dxf.nom}{n.pdf ? ` + PDF iMapper ${n.pdf.nom}` : ""}</span>
                  <button onClick={() => importer(n)} disabled={!!import_.cle} style={s.bouton(!import_.cle)} data-plan-v2-importer-plan-visite={n.niveauId}>
                    <Icon as={Download} size={14}/> {import_.cle === n.cle ? "Téléchargement…" : "Importer le plan de la visite"}
                  </button>
                </div>
              ))}
              <div style={{ fontSize: 12, color: T.textSub }}>Le plan du niveau s'ouvre avec le fichier de la visite présélectionné : vérifiez, puis « Lancer l'import ».</div>
            </div>
          )}
          {import_.erreur && <div style={{ ...s.erreur, marginTop: 8 }}>{import_.erreur}</div>}
        </>
      )}
    </div>
  );
}
