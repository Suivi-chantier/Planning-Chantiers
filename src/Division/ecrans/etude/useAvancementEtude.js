// Profero Plan — lectures de l'avancement d'une étude (projet design-profero-plan,
// tâche 4). Pour chaque niveau qui a un plan : entrées du bilan de préparation
// (les mêmes que l'onglet Relevé technique, bilan calculé par le même
// calculerBilan), scénario retenu, recherches et variantes. Lecture seule, par
// la couche donnees/. Une lecture impossible est rendue comme telle ({ erreur }),
// jamais comme « aucune donnée ». La déduction des étapes est dans
// avancementEtude.mjs (module pur).
// Relu quand `cle` change (onglet ouvert, plan modifié, statuts) : les actions
// faites dans un onglet se voient dans l'avancement en changeant d'onglet.
import { useEffect, useRef, useState } from "react";
import { supabase } from "../../../supabase";
import { lireEntreesBilan, lireFichesNiveaux } from "../../donnees/releveDonnees.js";
import { listerGenerations, listerVariantes, lireSelection } from "../../donnees/scenariosDonnees.js";
import { calculerBilan } from "../releve/ecranReleve.js";
import { lirePdfNiveau } from "../../donnees/pdfImapperDonnees.js";
import { rapprocherPdfPlan } from "../plan/pdfImapperPlan.js";

async function lireNiveau(etudeId, niveau, niveaux, fiches) {
  const [b, sel, gen, va, pdf] = await Promise.all([
    lireEntreesBilan(supabase, { etudeId, niveauId: niveau.id, batimentId: niveau.batiment_id }),
    lireSelection(supabase, niveau.id), listerGenerations(supabase, niveau.id), listerVariantes(supabase, niveau.id),
    lirePdfNiveau({ etudeId, niveauId: niveau.id }),
  ]);
  const erreur = [fiches, b, sel, gen, va].map((x) => x.erreur).filter(Boolean)[0] || null;
  if (erreur) return { charge: true, erreur };
  let calcul;
  try {
    calcul = calculerBilan({ niveau, nbNiveaux: niveaux.length || 1, fiches: b.fiches, version: b.version, validations: b.validations,
      configGammes: b.configGammes, modeB: b.modeB, niveaux, fichesNiveaux: fiches.parNiveau || {} });
  } catch (x) {
    calcul = { bilan: null, erreurPreparation: String(x?.message ?? x) };
  }
  // preparation et plan : pièces en cause d'un blocage nommées dans la barre (blocagesActions.mjs) ;
  // noms : « Pièce N » du PDF iMapper du niveau (PDF illisible ou absent : noms du plan).
  const r = b.version?.etat && pdf.fiche ? rapprocherPdfPlan(b.version.etat, pdf.fiche) : null;
  return { noms: r?.avecPdf ? r.noms : null, charge: true, erreur: null, bilan: calcul.bilan, erreurPreparation: calcul.erreurPreparation || null,
    preparation: calcul.preparation || null, plan: b.version?.etat ?? null,
    selection: sel.selection, generations: gen.generations, variantes: va.variantes,
    usages: { variante: b.modeB?.variante ?? null, revision: b.modeB?.revision ?? null } };
}

/** → { [niveauId]: lecture } pour les niveaux qui ont un plan (les autres n'en ont pas besoin). */
export function useAvancementEtude(etudeId, niveaux, plans, cle) {
  const [lectures, setLectures] = useState({});
  const tour = useRef(0);
  const avecPlan = niveaux.charge && !niveaux.erreur && plans.charge && !plans.erreur ? niveaux.liste.filter((n) => plans.parNiveau[n.id]) : [];
  const ids = avecPlan.map((n) => `${n.id}:${plans.parNiveau[n.id].version}`).join(",");
  useEffect(() => {
    if (!avecPlan.length) return undefined;
    const moi = ++tour.current;
    let actif = true;
    // Les valeurs déjà lues restent affichées pendant la relecture ; un niveau jamais lu est « non lu ».
    setLectures((l) => Object.fromEntries(avecPlan.map((n) => [n.id, l[n.id] || { charge: false, erreur: null }])));
    lireFichesNiveaux(supabase, etudeId).then((fiches) => Promise.all(avecPlan.map(async (n) => {
      const r = await lireNiveau(etudeId, n, niveaux.liste, fiches).catch((x) => ({ charge: true, erreur: String(x?.message ?? x) }));
      if (actif && moi === tour.current) setLectures((l) => ({ ...l, [n.id]: r }));
    })));
    return () => { actif = false; };
  }, [etudeId, ids, cle]); // eslint-disable-line react-hooks/exhaustive-deps
  return lectures;
}
