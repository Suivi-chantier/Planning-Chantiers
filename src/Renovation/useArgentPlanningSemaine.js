// Données de l'« argent prévu / réel » du Planning semaine (04/12/2026).
// Lecture seule. Calculs : argentPlanningSemaineV1 (prévu) et
// productionJourneeV1 (réel : MÊME chiffre que « Validation fin de journée »
// et le Bilan semaine). Lecture impossible : null → « inconnu », jamais 0 €.
// Projet « production sous-traitée à part », tâche 4a : la semaine porte sa
// séparation (separerProductionSemaineV1, même appel que la Validation) et
// chaque jour passé sa sous-traitance du jour (sousTraitanceJourneeV1, tâche
// 2b) ; les relevés sont lus avec `warnings` (marque « chantier sous-traité »).
import { useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import { JOURS } from "../constants";
import { loadPhasagesPourLiaison } from "./phasagePlanning";
import { lireToutParTranches } from "./lectureParTranches";
import { argentPrevuCases } from "./argentPlanningSemaineV1";
import { productionJourneeV1, productionSemaineV1, decalerJourProductionV1, joursWeekEndSemaineV1 } from "./productionJourneeV1";
import { etatLiaisonLigne, lignesDeCellule } from "./liaisonPlanningV1";
import { separerProductionSemaineV1, sousTraitanceJourneeV1 } from "./productionSousTraiteeV1";

const isoAujourdhui = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const isoVersFR = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const frVersIso = s => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(s || "").trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : String(s || "").slice(0, 10);
};

/**
 * @param {object}   p
 * @param {Array}    p.chantiers   chantiers affichés
 * @param {object}   p.cells       cases de la semaine { `${cId}_${jour}`: cell }
 * @param {Function} p.dateISODuJour jour → "AAAA-MM-JJ"
 * @param {string}   p.weekId
 */
export function useArgentPlanningSemaine({ chantiers, chantiersTous, cells, dateISODuJour, weekId }) {
  // ── Phasages des chantiers qui ont des lignes liées cette semaine ─────────
  const idsLies = useMemo(() => {
    const s = new Set();
    for (const [k, cell] of Object.entries(cells || {})) {
      if (lignesDeCellule(cell).some(l => etatLiaisonLigne(l) === "liee")) s.add(k.slice(0, k.lastIndexOf("_")));
    }
    return [...s].sort();
  }, [cells]);
  const cleIds = idsLies.join(",");
  const [phasages, setPhasages] = useState({ cle: null, data: undefined });
  useEffect(() => {
    let annule = false;
    if (idsLies.length === 0) { setPhasages({ cle: cleIds, data: {} }); return undefined; }
    loadPhasagesPourLiaison(idsLies)
      .then(data => { if (!annule) setPhasages({ cle: cleIds, data }); })
      .catch(() => { if (!annule) setPhasages({ cle: cleIds, data: null }); });
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleIds]);
  const phasagesPrets = phasages.cle === cleIds && phasages.data !== undefined;

  const casesDuJour = jour => (chantiers || []).map(c => {
    const cell = cells?.[`${c.id}_${jour}`];
    return cell ? { chantierId: String(c.id), ouvriers: cell.ouvriers || [], taches: cell.taches, planifie: cell.planifie } : null;
  }).filter(Boolean);

  const prevu = useMemo(() => {
    if (!phasagesPrets) return null;
    const parJour = {};
    for (const j of JOURS) parJour[j] = argentPrevuCases({ cases: casesDuJour(j), phasages: phasages.data });
    const semaine = argentPrevuCases({ cases: JOURS.flatMap(casesDuJour), phasages: phasages.data });
    return { parJour, semaine };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phasagesPrets, phasages, cells, chantiers]);

  // ── Réel : comptes rendus validés et relevés des jours déjà passés ────────
  const lundi = dateISODuJour(JOURS[0]);
  const aujourdhui = isoAujourdhui();
  const joursPasses = JOURS.filter(j => dateISODuJour(j) <= aujourdhui);
  const [reelData, setReelData] = useState({ weekId: null, data: undefined });
  useEffect(() => {
    let annule = false;
    if (!lundi || lundi > aujourdhui) { setReelData({ weekId, data: { rapports: [], releves: [], joursTravailles: [] } }); return undefined; }
    const dates = JOURS.map(dateISODuJour);
    const dimanche = decalerJourProductionV1(lundi, 6);
    const debutFenetre = decalerJourProductionV1(lundi, -3);
    const col = "chantier_id, date_releve, avancement, production_cumulee, calcule_le, warnings";
    (async () => {
      const [rap, semaine, weekEnd] = await Promise.all([
        supabase.from("rapports").select("chantier_id, date_rapport, valide_le, statut")
          .in("date_rapport", [...dates, ...dates.map(isoVersFR)]).eq("statut", "valide"),
        lireToutParTranches((a, z) => supabase.from("chantier_releves_journaliers").select(col)
          .gte("date_releve", debutFenetre).lte("date_releve", dimanche).order("date_releve").order("id").range(a, z)),
        lireToutParTranches((a, z) => supabase.from("pointages").select("date")
          .in("date", joursWeekEndSemaineV1(lundi)).gt("heures", 0).order("id").range(a, z)),
      ]);
      if (rap.error || semaine.error || weekEnd.error) {
        console.warn("Planning — argent réel :", rap.error?.message || semaine.error?.message || weekEnd.error?.message);
        if (!annule) setReelData({ weekId, data: null });
        return;
      }
      const ids = [...new Set([...semaine.data.map(r => String(r.chantier_id)), ...(rap.data || []).map(r => String(r.chantier_id))])].filter(Boolean);
      let releves = semaine.data;
      if (ids.length > 0) {
        const avant = await lireToutParTranches((a, z) => supabase.from("chantier_releves_journaliers").select(col)
          .in("chantier_id", ids).lt("date_releve", debutFenetre).gte("date_releve", decalerJourProductionV1(lundi, -365))
          .order("date_releve").order("id").range(a, z));
        if (avant.error) {
          console.warn("Planning — relevés avant la semaine :", avant.error.message || avant.error);
          if (!annule) setReelData({ weekId, data: null });
          return;
        }
        releves = [...avant.data, ...releves];
      }
      const rapports = (rap.data || []).map(r => ({ ...r, date: frVersIso(r.date_rapport) }));
      if (!annule) setReelData({ weekId, data: { rapports, releves, joursTravailles: (weekEnd.data || []).map(p => p.date) } });
    })().catch(e => { console.warn("Planning — argent réel :", e?.message || e); if (!annule) setReelData({ weekId, data: null }); });
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekId, lundi, aujourdhui]);

  const reel = useMemo(() => {
    if (reelData.weekId !== weekId || reelData.data === undefined) return { charge: false };
    if (reelData.data === null) return { charge: true, erreur: true, parJour: {}, sousTraitanceParJour: {}, semaine: null };
    const { rapports, releves, joursTravailles } = reelData.data;
    const parJour = {}, sousTraitanceParJour = {};
    for (const j of joursPasses) {
      const d = dateISODuJour(j);
      parJour[j] = productionJourneeV1({ date: d, releves, rapportsValides: rapports.filter(r => r.date === d) });
      // À côté du chiffre de nos équipes, qui reste inchangé (décision de la tâche 2b).
      sousTraitanceParJour[j] = sousTraitanceJourneeV1({ date: d, releves, chantiers: chantiersTous });
    }
    const dateSemaine = joursPasses.length === 0 ? null
      : (aujourdhui > decalerJourProductionV1(lundi, 6) ? decalerJourProductionV1(lundi, 6) : aujourdhui);
    const totalSemaine = dateSemaine ? productionSemaineV1({ date: dateSemaine, releves, chantiers: chantiersTous, joursTravailles }) : null;
    // Total inchangé ; la part sous-traitée est rangée par le module, sur les mêmes montants.
    const semaine = totalSemaine && { ...totalSemaine, separation: separerProductionSemaineV1({ productionSemaine: totalSemaine, releves }) };
    return { charge: true, erreur: false, parJour, sousTraitanceParJour, semaine };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reelData, weekId, chantiersTous]);

  // Argent prévu du jour sur les AUTRES chantiers (fenêtre d'une case, qui
  // ajoute sa propre case en cours d'édition) ; undefined tant que les
  // phasages ne sont pas lus, null s'ils sont illisibles.
  const prevuJourSans = (jour, chantierId) => {
    if (!phasagesPrets) return undefined;
    return argentPrevuCases({ cases: casesDuJour(jour).filter(c => c.chantierId !== String(chantierId)), phasages: phasages.data });
  };

  // Argent prévu de la SEMAINE sans la case (jour, chantier) ouverte dans la
  // fenêtre, qui ajoute son brouillon. Même convention que prevuJourSans.
  const prevuSemaineSans = (jour, chantierId) => {
    if (!phasagesPrets) return undefined;
    const cases = JOURS.flatMap(j => casesDuJour(j).filter(c => !(j === jour && c.chantierId === String(chantierId))));
    return argentPrevuCases({ cases, phasages: phasages.data });
  };

  return { prevu, reel, joursPasses, prevuJourSans, prevuSemaineSans };
}
