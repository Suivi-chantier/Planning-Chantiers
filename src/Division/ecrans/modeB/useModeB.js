// Écran Découpes — partie mode B (CutsInspector de Profero Plan) : copie de
// travail d'un scénario 3A (« Modifier la distribution ») et redécoupage
// automatique (générateur à gabarits, dans le Web Worker). Les variantes
// sont enregistrées par la couche donnees/ (division_creer_variante) ;
// le scénario et le plan source restent inchangés.
import { useRef, useState } from "react";
import { supabase } from "../../../supabase";
import { creerVariante, listerVariantes } from "../../donnees/scenariosDonnees.js";
import { creerVariantesLot } from "../../donnees/variantesDonnees.js";
import { lignesNouvelleVariante, parametresBDepuisSaisie, SAISIE_B_PAR_DEFAUT, vueVariante } from "./modeB.js";
import { lancerModeB } from "./lancerModeB.js";

const nouvelId = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : null);

export function useModeB({ etude, niveau, contexte }) {
  const [saisieB, setSaisieB] = useState(SAISIE_B_PAR_DEFAUT);
  const [lot, setLot] = useState(null); // { status, generator_version, diagnostics, variantes (vues) }
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState(null);
  const [enregistrees, setEnregistrees] = useState(null);
  const jeton = useRef(0);

  const ctx = async (numero) => {
    const c = await contexte.ctxPour(numero);
    if (c.erreur) throw new Error(c.erreur);
    return c.ctx;
  };
  const garde = async (fn) => {
    setMessage(null); setEnCours(true);
    try { return await fn(); } catch (e) { setMessage({ genre: "bloquant", texte: String(e?.message ?? e) }); return null; } finally { setEnCours(false); }
  };

  /** « Modifier la distribution » : copie de travail du scénario → identifiant de la variante créée (ou null). */
  const creerDepuis = (sc, run) => garde(async () => {
    const r = await lancerModeB("creer", { ctx: await ctx(run.plan_version), scenario: sc, parametresRecherche: run.params, base: contexte.baseDe(run.plan_version) });
    if (!r.ok) throw new Error(r.erreur);
    if (!r.resultat.ok) throw new Error(`${r.resultat.erreur.message} [${r.resultat.erreur.code}]`);
    const { variante, revision } = lignesNouvelleVariante(r.resultat.variante, etude.id);
    const e = await creerVariante(supabase, { ...variante, scenario_source_id: sc.id }, revision);
    if (e.erreur) throw new Error(`Variante non enregistrée : ${e.erreur}`);
    return e.varianteId;
  });

  /** Redécoupage (mode B) à partir du scénario affiché (sinon le plan sans affectation). */
  const redecouper = (generation, sc, run) => garde(async () => {
    const t = ++jeton.current;
    const numero = sc ? run.plan_version : contexte.versionCourante;
    const lotId = nouvelId();
    const r = await lancerModeB("generer", { ctx: await ctx(numero), scenario: sc, params: parametresBDepuisSaisie(generation, saisieB), base: contexte.baseDe(numero), lotId });
    if (t !== jeton.current) return null;
    if (!r.ok) throw new Error(r.erreur);
    if (!r.resultat.ok) { setMessage({ genre: "bloquant", texte: `${r.resultat.erreur.message} [${r.resultat.erreur.code}]` }); return null; }
    const res = r.resultat;
    const w = await creerVariantesLot(supabase, res.variantes.map((v) => lignesNouvelleVariante(v, etude.id)));
    const vues = res.variantes.map((v, i) => ({ ...vueVariante({ ...v, id: w.ids[i] ?? null }, contexte.baseActuelle), enregistree: !!w.ids[i] }));
    if (w.erreur) setMessage({ genre: "bloquant", texte: `${w.ids.length} variante(s) sur ${res.variantes.length} enregistrée(s) : ${w.erreur}` });
    setLot({ status: res.status, generator_version: res.generator_version, diagnostics: res.diagnostics, variantes: vues, lotId });
    setEnregistrees(null);
    return res;
  });

  /** Variantes enregistrées du niveau (chargées à la demande, comme l'original). */
  const chargerEnregistrees = async () => {
    const r = await listerVariantes(supabase, niveau.id);
    if (r.erreur) setMessage({ genre: "bloquant", texte: `Variantes illisibles : ${r.erreur}` });
    setEnregistrees(r.erreur ? [] : r.variantes);
  };

  return { saisieB, setSaisieB, lot, enCours, message, setMessage, creerDepuis, redecouper, enregistrees, chargerEnregistrees };
}
