import React, { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "../supabase";
import { COULEURS_PALETTE, THEMES, DEFAULT_CHANTIERS, FONT, RADIUS, SPACING, getBranchAccent } from "../constants";
import { Icon, InputNombre } from "../ui";
import { cssLisibiliteMobile } from "./lisibiliteMobile";
import {
  Ruler, Plus, Copy, Trash2, FolderOpen, Building2, ImageOff, Search,
  Layers, AlertTriangle,
} from "lucide-react";
import { getBounds, calcSurface, drawLibSym, pointDansPolygone } from "./planDessin";
import { imprimerPlanA4 } from "./planPdf";
import { LOGO_RENO_H } from "../constants";
import { dessinerReleve } from "./releveRendu";
import {
  pointsAValider, emprisesReleve, appliquerCheminsPhotos, detecterOuvertures, ouvertureSousPoint,
  abscisseSurMur, glisserOuverture, coteLePlusProche, nouvelleOuverture, prochainCode,
  traiterPointAValider, geometrieOuverture, pointDansPoly as pointDansPolyReleve,
  piecesAnalysables, budgetIARestant, contexteAnalysePhotos, integrerAnalysePhotos, noterEchecAnalyse,
  appliquerCheminsIA, PLAFOND_IA_RELEVE_EUR, ESTIMATION_IA_PIECE_EUR,
} from "./releveImapper";
import { PanneauMetresReleve, PanneauPieceReleve, PanneauOuvertureReleve } from "./PanneauxReleve";
import { convertirEnElementsEditeur } from "./releveVersEditeur";
import { urlDocumentChantier } from "./storageChantier";

// ─── PAGE PLANS ───────────────────────────────────────────────────────────────

// ─── DXF PARSER ───────────────────────────────────────────────────────────────
function parseDXF(text) {
  const lines = text.split('\n').map(l => l.trim());
  const points = [], segments = [];
  const DXF_COLORS = {
    1:'#ff0000',2:'#ffff00',3:'#00ff00',4:'#00ffff',5:'#0000ff',
    6:'#ff00ff',7:'#ffffff',30:'#ff8000',40:'#80ff00',50:'#00ff80',
    60:'#0080ff',70:'#8000ff',80:'#ff0080',90:'#c0c0c0',100:'#808080',
    110:'#ffd700',113:'#a0c0ff',130:'#90ee90',150:'#ffb6c1',
  };
  const getColor = (c) => DXF_COLORS[c] || '#7090c0';
  let i = 0;
  while (i < lines.length) {
    const tok = lines[i];
    if (tok === 'POINT') {
      let x=null,y=null,color=7,layer='0';
      let j=i+1;
      while (j < Math.min(i+30, lines.length)) {
        const code = lines[j], val = lines[j+1];
        if (code==='10') x=parseFloat(val);
        else if (code==='20') y=parseFloat(val);
        else if (code==='62') color=parseInt(val)||7;
        else if (code==='8') layer=val||'0';
        else if (code==='0' && j>i+1) break;
        j+=2;
      }
      if (x!=null && y!=null) points.push({x,y,color:getColor(color),layer});
    } else if (tok==='LINE') {
      let x1=null,y1=null,x2=null,y2=null,color=7,layer='0';
      let j=i+1;
      while (j < Math.min(i+40, lines.length)) {
        const code=lines[j], val=lines[j+1];
        if (code==='10') x1=parseFloat(val);
        else if (code==='20') y1=parseFloat(val);
        else if (code==='11') x2=parseFloat(val);
        else if (code==='21') y2=parseFloat(val);
        else if (code==='62') color=parseInt(val)||7;
        else if (code==='8') layer=val||'0';
        else if (code==='0' && j>i+1) break;
        j+=2;
      }
      if (x1!=null&&y1!=null&&x2!=null&&y2!=null) segments.push({x1,y1,x2,y2,color:getColor(color),layer,id:Math.random()});
    } else if (tok==='LWPOLYLINE') {
      let verts=[],color=7,layer='0',closed=false;
      let j=i+1;
      while (j < Math.min(i+500, lines.length)) {
        const code=lines[j], val=lines[j+1];
        if (code==='10') verts.push({x:parseFloat(val),y:null});
        else if (code==='20' && verts.length) verts[verts.length-1].y=parseFloat(val);
        else if (code==='62') color=parseInt(val)||7;
        else if (code==='8') layer=val||'0';
        else if (code==='70') closed=!!(parseInt(val)&1);
        else if (code==='0' && j>i+1) break;
        j+=2;
      }
      const c=getColor(color);
      for (let k=0;k<verts.length-1;k++) {
        if (verts[k].y!=null&&verts[k+1].y!=null)
          segments.push({x1:verts[k].x,y1:verts[k].y,x2:verts[k+1].x,y2:verts[k+1].y,color:c,layer,id:Math.random()});
      }
      if (closed&&verts.length>1&&verts[0].y!=null&&verts[verts.length-1].y!=null)
        segments.push({x1:verts[verts.length-1].x,y1:verts[verts.length-1].y,x2:verts[0].x,y2:verts[0].y,color:c,layer,id:Math.random()});
    }
    i++;
  }
  let maxY = -Infinity;
  points.forEach(p  => { if (p.y  > maxY) maxY = p.y; });
  segments.forEach(s => { if (s.y1 > maxY) maxY = s.y1; if (s.y2 > maxY) maxY = s.y2; });
  if (!isFinite(maxY)) maxY = 0;
  points.forEach(p   => { p.y  = maxY - p.y; });
  segments.forEach(s => { s.y1 = maxY - s.y1; s.y2 = maxY - s.y2; });
  return {points, segments};
}

function autoConnect(points, threshold) {
  if (points.length === 0) return [];
  const groups = {};
  points.forEach(p => {
    const k = p.color+'_'+p.layer;
    if (!groups[k]) groups[k] = [];
    groups[k].push(p);
  });
  const segs = [];
  Object.values(groups).forEach(grp => {
    if (grp.length < 2) return;
    const bucket = {};
    const bsize = threshold;
    grp.forEach((p,idx) => {
      const bx = Math.floor(p.x/bsize), by = Math.floor(p.y/bsize);
      for (let dx=-1;dx<=1;dx++) for (let dy=-1;dy<=1;dy++) {
        const key = `${bx+dx}_${by+dy}`;
        if (!bucket[key]) continue;
        bucket[key].forEach(j => {
          if (j >= idx) return;
          const q = grp[j];
          const d = Math.sqrt((p.x-q.x)**2+(p.y-q.y)**2);
          if (d < threshold && d > 0.001) {
            segs.push({x1:p.x,y1:p.y,x2:q.x,y2:q.y,color:p.color,layer:p.layer,id:Math.random()});
          }
        });
      }
      const bk = `${bx}_${by}`;
      if (!bucket[bk]) bucket[bk] = [];
      bucket[bk].push(idx);
    });
  });
  return segs;
}


const SYMBOL_TYPES = [
  {id:'door',  icon:'🚪', label:'Porte'},
  {id:'window',icon:'⬜', label:'Fenêtre'},
  {id:'stair', icon:'🪜', label:'Escalier'},
  {id:'wc',    icon:'🚽', label:'WC'},
  {id:'text',  icon:'T',  label:'Texte'},
];

const TOOL_LIST = [
  {id:'pan',    icon:'✋', label:'Déplacer'},
  {id:'select', icon:'↖',  label:'Sélectionner / Supprimer'},
  {id:'line',   icon:'╱',  label:'Tracer une ligne'},
  {id:'door',   icon:'🚪', label:'Ajouter une porte'},
  {id:'window', icon:'⬜', label:'Ajouter une fenêtre'},
  {id:'text',   icon:'T',  label:'Ajouter un texte'},
  {id:'measure',icon:'📏', label:'Mesurer'},
];

// ─── ERROR BOUNDARY pour PlanEditor ─────────────────────────────────────────
class PlanEditorErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { hasError: false, error: null }; }
  static getDerivedStateFromError(error) { return { hasError: true, error }; }
  componentDidCatch(error, info) { console.error('PlanEditor crash:', error, info); }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{flex:1,display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',
          background:'#12151f',color:'#e8eaf0',padding:40,gap:16}}>
          <div style={{fontSize:48}}>⚠️</div>
          <div style={{fontSize:20,fontWeight:700}}>Une erreur est survenue dans l'éditeur</div>
          <div style={{fontSize:14,color:'#5b6a8a',maxWidth:400,textAlign:'center'}}>
            {this.state.error?.message || 'Erreur inconnue'}
          </div>
          <button onClick={this.props.onClose} style={{background:'#5b8af5',color:'#fff',border:'none',
            borderRadius:10,padding:'12px 28px',fontSize:15,fontWeight:700,cursor:'pointer',marginTop:8}}>
            ← Retour à la liste
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ─── COULEURS LIGNES ──────────────────────────────────────────────────────────
const LINE_COLORS = [
  { label:'Blanc',    value:'#e8eaf0' },
  { label:'Bleu',     value:'#5b8af5' },
  { label:'Rouge',    value:'#e05c5c' },
  { label:'Vert',     value:'#50c878' },
  { label:'Jaune',    value:'#FFC200' },
  { label:'Orange',   value:'#f5a623' },
  { label:'Violet',   value:'#b060ff' },
  { label:'Cyan',     value:'#40d0e0' },
  { label:'Rose',     value:'#ff80c0' },
  { label:'Gris',     value:'#7090c0' },
];

const SURFACE_COLORS = [
  { label:'Bleu clair',  value:'#3b82f6', alpha:0.15 },
  { label:'Vert',        value:'#22c55e', alpha:0.15 },
  { label:'Jaune',       value:'#eab308', alpha:0.15 },
  { label:'Orange',      value:'#f97316', alpha:0.15 },
  { label:'Rouge',       value:'#ef4444', alpha:0.15 },
  { label:'Violet',      value:'#a855f7', alpha:0.15 },
  { label:'Rose',        value:'#ec4899', alpha:0.15 },
  { label:'Cyan',        value:'#06b6d4', alpha:0.15 },
  { label:'Gris',        value:'#94a3b8', alpha:0.15 },
];


// ─── BIBLIOTHÈQUE DXF ────────────────────────────────────────────────────────
// Schéma de porte battante : seuil, vantail ouvert à 90° (ép. 4 cm) et arc de
// débattement (quart de cercle approximé). sens = côté des charnières.
function porteBattante(w, sens) {
  const ep = 0.04, N = 16, segs = [];
  const mx = x => sens === 'droit' ? w - x : x;
  // Seuil (ouverture dans le mur)
  segs.push({x1:0, y1:0, x2:w, y2:0});
  // Vantail ouvert à 90° (rectangle fin côté charnières)
  segs.push(
    {x1:mx(0),  y1:0, x2:mx(ep), y2:0},
    {x1:mx(ep), y1:0, x2:mx(ep), y2:w},
    {x1:mx(ep), y1:w, x2:mx(0),  y2:w},
    {x1:mx(0),  y1:w, x2:mx(0),  y2:0},
  );
  // Arc de débattement, du bord fermé au bout du vantail ouvert
  for (let i = 0; i < N; i++) {
    const a1 = (Math.PI/2) * (i/N), a2 = (Math.PI/2) * ((i+1)/N);
    segs.push({
      x1: mx(w*Math.cos(a1)), y1: w*Math.sin(a1),
      x2: mx(w*Math.cos(a2)), y2: w*Math.sin(a2),
    });
  }
  return segs;
}

// Porte double : deux vantaux battants qui se rejoignent au centre
function porteDouble(w) {
  const half = w/2;
  return [
    ...porteBattante(half, 'gauche'),
    ...porteBattante(half, 'droit').map(s => ({x1:s.x1+half, y1:s.y1, x2:s.x2+half, y2:s.y2})),
  ];
}

// ─── DOUBLAGES & CLOISONS ────────────────────────────────────────────────────
// Outils de tracé rapide : deux parements + BA13 + isolant en zigzag.
// L'axe tracé au clic est l'axe central du mur.
const WALL_TYPES = {
  wall_d120: { label:'Doublage 120', short:'D120', thickness:0.12,  kind:'doublage' },
  wall_d160: { label:'Doublage 160', short:'D160', thickness:0.16,  kind:'doublage' },
  wall_c70:  { label:'Cloison 70',   short:'C70',  thickness:0.07,  kind:'cloison'  },
  wall_c45:  { label:'Cloison 45',   short:'C45',  thickness:0.045, kind:'cloison'  },
};

function buildWallSegments(p1, p2, def) {
  const segs = [];
  const dx = p2.x-p1.x, dy = p2.y-p1.y;
  const len = Math.sqrt(dx*dx+dy*dy);
  if (len < 0.01) return segs;
  const ux = dx/len, uy = dy/len;
  const px = -uy, py = ux;               // perpendiculaire au tracé
  const h = def.thickness/2;
  const off = (pt,d) => ({x:pt.x+px*d, y:pt.y+py*d});
  const addLine = (d) => {
    const a = off(p1,d), b = off(p2,d);
    segs.push({x1:a.x,y1:a.y,x2:b.x,y2:b.y});
  };
  // Parements extérieurs + fermetures aux extrémités
  addLine(h); addLine(-h);
  const A1=off(p1,h), B1=off(p1,-h), A2=off(p2,h), B2=off(p2,-h);
  segs.push({x1:A1.x,y1:A1.y,x2:B1.x,y2:B1.y});
  segs.push({x1:A2.x,y1:A2.y,x2:B2.x,y2:B2.y});
  // Plaques BA13 (13 mm) : 2 côtés pour une cloison, 1 côté pour un doublage
  const ba = 0.013;
  let cavA = h, cavB = -h;               // bornes de la cavité isolant
  if (def.kind === 'cloison') {
    addLine(h-ba); addLine(-h+ba);
    cavA = h-ba; cavB = -h+ba;
  } else {
    addLine(-h+ba);
    cavB = -h+ba;
  }
  // Isolant : zigzag (symbole laine minérale) dans la cavité
  const mid = (cavA+cavB)/2;
  const amp = (cavA-cavB)/2*0.75;
  const step = Math.max(def.thickness*1.5, 0.08);
  const n = Math.max(2, Math.round(len/step));
  let prev = off(p1, mid);
  for (let i=1; i<=n; i++) {
    const base = {x:p1.x+dx*(i/n), y:p1.y+dy*(i/n)};
    const pt = i===n ? off(base, mid) : off(base, mid + (i%2 ? amp : -amp));
    segs.push({x1:prev.x,y1:prev.y,x2:pt.x,y2:pt.y});
    prev = pt;
  }
  return segs;
}

// Paramètre t (sur le segment a) de l'intersection a×b, ou null si pas de croisement
function segIntersectParam(a, b) {
  const d1x=a.x2-a.x1, d1y=a.y2-a.y1, d2x=b.x2-b.x1, d2y=b.y2-b.y1;
  const den = d1x*d2y - d1y*d2x;
  if (Math.abs(den) < 1e-12) return null;
  const t = ((b.x1-a.x1)*d2y - (b.y1-a.y1)*d2x)/den;
  const u = ((b.x1-a.x1)*d1y - (b.y1-a.y1)*d1x)/den;
  if (t < 1e-4 || t > 1-1e-4 || u < -1e-6 || u > 1+1e-6) return null;
  return t;
}

const DXF_LIBRARY = [
  // ── SANITAIRES ──────────────────────────────────────────────────────────────
  { id:'receveur_90x90', name:'Receveur douche 90×90 cm', icon:'🚿', category:'Sanitaires',
    segments:[
      // Bordure extérieure 0.90×0.90
      {x1:0,y1:0,x2:0.9,y2:0},{x1:0.9,y1:0,x2:0.9,y2:0.9},{x1:0.9,y1:0.9,x2:0,y2:0.9},{x1:0,y1:0.9,x2:0,y2:0},
      // Rebord intérieur 3 cm
      {x1:0.03,y1:0.03,x2:0.87,y2:0.03},{x1:0.87,y1:0.03,x2:0.87,y2:0.87},{x1:0.87,y1:0.87,x2:0.03,y2:0.87},{x1:0.03,y1:0.87,x2:0.03,y2:0.03},
      // Bonde centrale (croix)
      {x1:0.42,y1:0.45,x2:0.48,y2:0.45},{x1:0.45,y1:0.42,x2:0.45,y2:0.48},
    ]},

  { id:'receveur_80x80', name:'Receveur douche 80×80 cm', icon:'🚿', category:'Sanitaires',
    segments:[
      // Bordure extérieure 0.80×0.80
      {x1:0,y1:0,x2:0.8,y2:0},{x1:0.8,y1:0,x2:0.8,y2:0.8},{x1:0.8,y1:0.8,x2:0,y2:0.8},{x1:0,y1:0.8,x2:0,y2:0},
      // Rebord intérieur 3 cm
      {x1:0.03,y1:0.03,x2:0.77,y2:0.03},{x1:0.77,y1:0.03,x2:0.77,y2:0.77},{x1:0.77,y1:0.77,x2:0.03,y2:0.77},{x1:0.03,y1:0.77,x2:0.03,y2:0.03},
      // Bonde centrale
      {x1:0.37,y1:0.40,x2:0.43,y2:0.40},{x1:0.40,y1:0.37,x2:0.40,y2:0.43},
    ]},

  { id:'wc_365x60', name:'WC 36.5×60 cm', icon:'🚽', category:'Sanitaires',
    segments:[
      // Réservoir (partie haute) : 36.5 cm large × 15 cm haut
      {x1:0,y1:0,x2:0.365,y2:0},{x1:0.365,y1:0,x2:0.365,y2:0.15},{x1:0.365,y1:0.15,x2:0,y2:0.15},{x1:0,y1:0.15,x2:0,y2:0},
      // Intérieur réservoir
      {x1:0.02,y1:0.02,x2:0.345,y2:0.02},{x1:0.345,y1:0.02,x2:0.345,y2:0.13},{x1:0.345,y1:0.13,x2:0.02,y2:0.13},{x1:0.02,y1:0.13,x2:0.02,y2:0.02},
      // Cuvette : 36.5 cm large × 45 cm profond (total 60 cm)
      {x1:0,y1:0.15,x2:0.365,y2:0.15},
      {x1:0,y1:0.15,x2:0,y2:0.60},{x1:0.365,y1:0.15,x2:0.365,y2:0.60},
      // Avant arrondi (simplifié)
      {x1:0,y1:0.60,x2:0.18,y2:0.63},{x1:0.18,y1:0.63,x2:0.365,y2:0.60},
      // Contour intérieur cuvette
      {x1:0.03,y1:0.18,x2:0.335,y2:0.18},{x1:0.335,y1:0.18,x2:0.335,y2:0.55},{x1:0.335,y1:0.55,x2:0.18,y2:0.60},{x1:0.18,y1:0.60,x2:0.03,y2:0.55},{x1:0.03,y1:0.55,x2:0.03,y2:0.18},
      // Bouton chasse (centre réservoir)
      {x1:0.155,y1:0.06,x2:0.21,y2:0.06},{x1:0.21,y1:0.06,x2:0.21,y2:0.10},{x1:0.21,y1:0.10,x2:0.155,y2:0.10},{x1:0.155,y1:0.10,x2:0.155,y2:0.06},
    ]},

  { id:'vasque_25x35', name:'Vasque à poser 25×35 cm', icon:'🪣', category:'Sanitaires',
    segments:[
      // Contour extérieur 0.25×0.35
      {x1:0,y1:0,x2:0.25,y2:0},{x1:0.25,y1:0,x2:0.25,y2:0.35},{x1:0.25,y1:0.35,x2:0,y2:0.35},{x1:0,y1:0.35,x2:0,y2:0},
      // Rebord intérieur 2 cm
      {x1:0.02,y1:0.02,x2:0.23,y2:0.02},{x1:0.23,y1:0.02,x2:0.23,y2:0.33},{x1:0.23,y1:0.33,x2:0.02,y2:0.33},{x1:0.02,y1:0.33,x2:0.02,y2:0.02},
      // Bonde (centre)
      {x1:0.11,y1:0.165,x2:0.14,y2:0.165},{x1:0.125,y1:0.15,x2:0.125,y2:0.18},
    ]},

  { id:'lavabo', name:'Lavabo 60×50 cm', icon:'🪣', category:'Sanitaires',
    segments:[
      {x1:0,y1:0,x2:0.6,y2:0},{x1:0.6,y1:0,x2:0.6,y2:0.5},{x1:0.6,y1:0.5,x2:0,y2:0.5},{x1:0,y1:0.5,x2:0,y2:0},
      {x1:0.05,y1:0.05,x2:0.55,y2:0.05},{x1:0.55,y1:0.05,x2:0.55,y2:0.45},{x1:0.55,y1:0.45,x2:0.05,y2:0.45},{x1:0.05,y1:0.45,x2:0.05,y2:0.05},
      {x1:0.27,y1:0.18,x2:0.33,y2:0.18},{x1:0.33,y1:0.18,x2:0.33,y2:0.32},{x1:0.33,y1:0.32,x2:0.27,y2:0.32},{x1:0.27,y1:0.32,x2:0.27,y2:0.18},
    ]},

  { id:'baignoire', name:'Baignoire 170×75 cm', icon:'🛁', category:'Sanitaires',
    segments:[
      {x1:0,y1:0,x2:1.7,y2:0},{x1:1.7,y1:0,x2:1.7,y2:0.75},{x1:1.7,y1:0.75,x2:0,y2:0.75},{x1:0,y1:0.75,x2:0,y2:0},
      {x1:0.05,y1:0.05,x2:1.65,y2:0.05},{x1:1.65,y1:0.05,x2:1.65,y2:0.7},{x1:1.65,y1:0.7,x2:0.05,y2:0.7},{x1:0.05,y1:0.7,x2:0.05,y2:0.05},
      {x1:1.45,y1:0.25,x2:1.6,y2:0.25},{x1:1.6,y1:0.25,x2:1.6,y2:0.5},{x1:1.6,y1:0.5,x2:1.45,y2:0.5},{x1:1.45,y1:0.5,x2:1.45,y2:0.25},
    ]},

  { id:'douche_italienne', name:'Douche italienne 120×90 cm', icon:'🚿', category:'Sanitaires',
    segments:[
      {x1:0,y1:0,x2:1.2,y2:0},{x1:1.2,y1:0,x2:1.2,y2:0.9},{x1:1.2,y1:0.9,x2:0,y2:0.9},{x1:0,y1:0.9,x2:0,y2:0},
      {x1:0.05,y1:0.05,x2:1.15,y2:0.05},{x1:1.15,y1:0.05,x2:1.15,y2:0.85},{x1:1.15,y1:0.85,x2:0.05,y2:0.85},{x1:0.05,y1:0.85,x2:0.05,y2:0.05},
      {x1:0.9,y1:0.1,x2:1.1,y2:0.1},{x1:1.1,y1:0.1,x2:1.1,y2:0.4},{x1:1.1,y1:0.4,x2:0.9,y2:0.4},{x1:0.9,y1:0.4,x2:0.9,y2:0.1},
    ]},

  { id:'evier_2bacs', name:'Évier 2 bacs 120×60 cm', icon:'🪣', category:'Sanitaires',
    segments:[
      {x1:0,y1:0,x2:1.2,y2:0},{x1:1.2,y1:0,x2:1.2,y2:0.6},{x1:1.2,y1:0.6,x2:0,y2:0.6},{x1:0,y1:0.6,x2:0,y2:0},
      {x1:0.05,y1:0.05,x2:0.57,y2:0.05},{x1:0.57,y1:0.05,x2:0.57,y2:0.55},{x1:0.57,y1:0.55,x2:0.05,y2:0.55},{x1:0.05,y1:0.55,x2:0.05,y2:0.05},
      {x1:0.63,y1:0.05,x2:1.15,y2:0.05},{x1:1.15,y1:0.05,x2:1.15,y2:0.55},{x1:1.15,y1:0.55,x2:0.63,y2:0.55},{x1:0.63,y1:0.55,x2:0.63,y2:0.05},
      {x1:0.59,y1:0.25,x2:0.61,y2:0.25},
    ]},

  // ── OUVERTURES ──────────────────────────────────────────────────────────────
  { id:'porte_70_g', name:'Porte 70 poussant gauche', icon:'🚪', category:'Ouvertures',
    segments: porteBattante(0.7, 'gauche') },
  { id:'porte_70_d', name:'Porte 70 poussant droit',  icon:'🚪', category:'Ouvertures',
    segments: porteBattante(0.7, 'droit') },
  { id:'porte_80_g', name:'Porte 80 poussant gauche', icon:'🚪', category:'Ouvertures',
    segments: porteBattante(0.8, 'gauche') },
  { id:'porte_80_d', name:'Porte 80 poussant droit',  icon:'🚪', category:'Ouvertures',
    segments: porteBattante(0.8, 'droit') },
  { id:'porte_90_g', name:'Porte 90 poussant gauche', icon:'🚪', category:'Ouvertures',
    segments: porteBattante(0.9, 'gauche') },
  { id:'porte_90_d', name:'Porte 90 poussant droit',  icon:'🚪', category:'Ouvertures',
    segments: porteBattante(0.9, 'droit') },

  { id:'porte_double', name:'Porte double 140 cm', icon:'🚪', category:'Ouvertures',
    segments: porteDouble(1.4) },

  { id:'porte_coulissante', name:'Porte coulissante 90 cm', icon:'🚪', category:'Ouvertures',
    segments:[
      {x1:0,y1:0,x2:0.9,y2:0},{x1:0,y1:0,x2:0,y2:0.1},{x1:0.9,y1:0,x2:0.9,y2:0.1},
      {x1:0.05,y1:0.02,x2:0.85,y2:0.02},{x1:0.05,y1:0.08,x2:0.85,y2:0.08},
    ]},

  { id:'fenetre_std', name:'Fenêtre standard 120 cm', icon:'⬜', category:'Ouvertures',
    segments:[
      {x1:0,y1:0,x2:1.2,y2:0},
      {x1:0,y1:-0.1,x2:1.2,y2:-0.1},
      {x1:0,y1:0,x2:0,y2:-0.1},
      {x1:1.2,y1:0,x2:1.2,y2:-0.1},
      {x1:0.6,y1:0,x2:0.6,y2:-0.1},
    ]},

  { id:'fenetre_angle', name:'Fenêtre en angle 90+90 cm', icon:'⬜', category:'Ouvertures',
    segments:[
      {x1:0,y1:0,x2:0.9,y2:0},{x1:0,y1:-0.1,x2:0.9,y2:-0.1},{x1:0,y1:0,x2:0,y2:-0.1},{x1:0.9,y1:0,x2:0.9,y2:-0.1},
      {x1:0.9,y1:0,x2:0.9,y2:-0.9},{x1:1.0,y1:0,x2:1.0,y2:-0.9},{x1:0.9,y1:0,x2:1.0,y2:0},{x1:0.9,y1:-0.9,x2:1.0,y2:-0.9},
    ]},

  // ── STRUCTURE ───────────────────────────────────────────────────────────────
  { id:'escalier', name:'Escalier 12 marches (1m × 2m)', icon:'🪜', category:'Structure',
    segments: Array.from({length:12},(_,i)=>[
      {x1:0,y1:i*0.17,x2:1,y2:i*0.17},
    ]).flat().concat([{x1:0,y1:0,x2:0,y2:2},{x1:1,y1:0,x2:1,y2:2},{x1:0,y1:2,x2:1,y2:2}])},

  // ── MOBILIER ────────────────────────────────────────────────────────────────
  { id:'cuisine_180x60', name:'Cuisine droite 180×60 cm', icon:'🍳', category:'Mobilier',
    segments:[
      // Plan de travail extérieur : 1.80 m × 0.60 m
      {x1:0,y1:0,x2:1.8,y2:0},{x1:1.8,y1:0,x2:1.8,y2:0.6},{x1:1.8,y1:0.6,x2:0,y2:0.6},{x1:0,y1:0.6,x2:0,y2:0},
      // Façade avant (épaisseur de porte 4 cm)
      {x1:0,y1:0.04,x2:1.8,y2:0.04},
      // Séparations de caissons (3 caissons de 60 cm)
      {x1:0.60,y1:0.04,x2:0.60,y2:0.6},
      {x1:1.20,y1:0.04,x2:1.20,y2:0.6},
      // Évier intégré (caisson de droite, centré)
      {x1:1.27,y1:0.07,x2:1.73,y2:0.07},{x1:1.73,y1:0.07,x2:1.73,y2:0.50},{x1:1.73,y1:0.50,x2:1.27,y2:0.50},{x1:1.27,y1:0.50,x2:1.27,y2:0.07},
      {x1:1.28,y1:0.08,x2:1.50,y2:0.08},{x1:1.50,y1:0.08,x2:1.50,y2:0.49},{x1:1.50,y1:0.49,x2:1.28,y2:0.49},{x1:1.28,y1:0.49,x2:1.28,y2:0.08},
      {x1:1.51,y1:0.08,x2:1.72,y2:0.08},{x1:1.72,y1:0.08,x2:1.72,y2:0.49},{x1:1.72,y1:0.49,x2:1.51,y2:0.49},{x1:1.51,y1:0.49,x2:1.51,y2:0.08},
      // Robinet évier
      {x1:1.495,y1:0.22,x2:1.505,y2:0.22},{x1:1.50,y1:0.10,x2:1.50,y2:0.22},
      // Plaque de cuisson (caisson central)
      {x1:0.68,y1:0.10,x2:1.12,y2:0.10},{x1:1.12,y1:0.10,x2:1.12,y2:0.50},{x1:1.12,y1:0.50,x2:0.68,y2:0.50},{x1:0.68,y1:0.50,x2:0.68,y2:0.10},
      // 4 feux
      {x1:0.75,y1:0.20,x2:0.83,y2:0.20},{x1:0.83,y1:0.20,x2:0.83,y2:0.30},{x1:0.83,y1:0.30,x2:0.75,y2:0.30},{x1:0.75,y1:0.30,x2:0.75,y2:0.20},
      {x1:0.97,y1:0.20,x2:1.05,y2:0.20},{x1:1.05,y1:0.20,x2:1.05,y2:0.30},{x1:1.05,y1:0.30,x2:0.97,y2:0.30},{x1:0.97,y1:0.30,x2:0.97,y2:0.20},
      {x1:0.75,y1:0.36,x2:0.83,y2:0.36},{x1:0.83,y1:0.36,x2:0.83,y2:0.46},{x1:0.83,y1:0.46,x2:0.75,y2:0.46},{x1:0.75,y1:0.46,x2:0.75,y2:0.36},
      {x1:0.97,y1:0.36,x2:1.05,y2:0.36},{x1:1.05,y1:0.36,x2:1.05,y2:0.46},{x1:1.05,y1:0.46,x2:0.97,y2:0.46},{x1:0.97,y1:0.46,x2:0.97,y2:0.36},
    ]},

  { id:'cuisine_L', name:'Cuisine en L (300×240 cm)', icon:'🍳', category:'Mobilier',
    segments:[
      {x1:0,y1:0,x2:3,y2:0},{x1:3,y1:0,x2:3,y2:0.6},{x1:3,y1:0.6,x2:0,y2:0.6},{x1:0,y1:0.6,x2:0,y2:0},
      {x1:0,y1:0.6,x2:0,y2:2.4},{x1:0,y1:2.4,x2:0.6,y2:2.4},{x1:0.6,y1:2.4,x2:0.6,y2:0.6},
      {x1:0.5,y1:0.1,x2:2.5,y2:0.1},{x1:2.5,y1:0.1,x2:2.5,y2:0.5},{x1:2.5,y1:0.5,x2:0.5,y2:0.5},{x1:0.5,y1:0.5,x2:0.5,y2:0.1},
    ]},

  { id:'lit_2p', name:'Lit 2 personnes 160×200 cm', icon:'🛏', category:'Mobilier',
    segments:[
      {x1:0,y1:0,x2:1.6,y2:0},{x1:1.6,y1:0,x2:1.6,y2:2},{x1:1.6,y1:2,x2:0,y2:2},{x1:0,y1:2,x2:0,y2:0},
      {x1:0,y1:1.7,x2:1.6,y2:1.7},
      {x1:0.1,y1:1.75,x2:0.75,y2:1.75},{x1:0.75,y1:1.75,x2:0.75,y2:1.95},{x1:0.75,y1:1.95,x2:0.1,y2:1.95},{x1:0.1,y1:1.95,x2:0.1,y2:1.75},
      {x1:0.85,y1:1.75,x2:1.5,y2:1.75},{x1:1.5,y1:1.75,x2:1.5,y2:1.95},{x1:1.5,y1:1.95,x2:0.85,y2:1.95},{x1:0.85,y1:1.95,x2:0.85,y2:1.75},
    ]},

  { id:'lit_1p', name:'Lit 1 personne 90×200 cm', icon:'🛏', category:'Mobilier',
    segments:[
      {x1:0,y1:0,x2:0.9,y2:0},{x1:0.9,y1:0,x2:0.9,y2:2},{x1:0.9,y1:2,x2:0,y2:2},{x1:0,y1:2,x2:0,y2:0},
      {x1:0,y1:1.7,x2:0.9,y2:1.7},
      {x1:0.1,y1:1.75,x2:0.8,y2:1.75},{x1:0.8,y1:1.75,x2:0.8,y2:1.95},{x1:0.8,y1:1.95,x2:0.1,y2:1.95},{x1:0.1,y1:1.95,x2:0.1,y2:1.75},
    ]},

  { id:'table_rect', name:'Table rectangulaire 160×90 cm', icon:'🪑', category:'Mobilier',
    segments:[
      {x1:0,y1:0,x2:1.6,y2:0},{x1:1.6,y1:0,x2:1.6,y2:0.9},{x1:1.6,y1:0.9,x2:0,y2:0.9},{x1:0,y1:0.9,x2:0,y2:0},
      {x1:0.05,y1:0.05,x2:1.55,y2:0.05},{x1:1.55,y1:0.05,x2:1.55,y2:0.85},{x1:1.55,y1:0.85,x2:0.05,y2:0.85},{x1:0.05,y1:0.85,x2:0.05,y2:0.05},
    ]},

  // ── ÉQUIPEMENTS GÉNÉRAUX ─────────────────────────────────────────────────────
  { id:'radiateur', name:'Radiateur 120×20 cm', icon:'🔥', category:'Équipements généraux',
    segments:[
      {x1:0,y1:0,x2:1.2,y2:0},{x1:1.2,y1:0,x2:1.2,y2:0.2},{x1:1.2,y1:0.2,x2:0,y2:0.2},{x1:0,y1:0.2,x2:0,y2:0},
      ...Array.from({length:7},(_,i)=>[{x1:0.05+i*0.17,y1:0,x2:0.05+i*0.17,y2:0.2}]).flat(),
    ]},
  { id:'radiateur_60', name:'Radiateur 60×20 cm', icon:'🔥', category:'Équipements généraux',
    segments:[
      {x1:0,y1:0,x2:0.6,y2:0},{x1:0.6,y1:0,x2:0.6,y2:0.2},{x1:0.6,y1:0.2,x2:0,y2:0.2},{x1:0,y1:0.2,x2:0,y2:0},
      ...Array.from({length:4},(_,i)=>[{x1:0.05+i*0.17,y1:0,x2:0.05+i*0.17,y2:0.2}]).flat(),
    ]},

  // Radiateurs & sèche-serviettes comme libSym (taille fixe écran)
  { id:'rad_elec_60',   name:'Radiateur électrique 60cm',   icon:'🔥', category:'Équipements généraux', libSym:true, symType:'rad_elec',   label:'RAD',  color:'#f5a623' },
  { id:'rad_elec_120',  name:'Radiateur électrique 120cm',  icon:'🔥', category:'Équipements généraux', libSym:true, symType:'rad_elec_l', label:'RAD',  color:'#f5a623' },
  { id:'rad_eau_60',    name:'Radiateur eau chaude 60cm',   icon:'🔥', category:'Équipements généraux', libSym:true, symType:'rad_eau',    label:'RAD',  color:'#e05c5c' },
  { id:'rad_eau_120',   name:'Radiateur eau chaude 120cm',  icon:'🔥', category:'Équipements généraux', libSym:true, symType:'rad_eau_l',  label:'RAD',  color:'#e05c5c' },
  { id:'ss_electrique', name:'Sèche-serviettes électrique', icon:'🛁', category:'Équipements généraux', libSym:true, symType:'ss_elec',    label:'SS',   color:'#5b8af5' },
  { id:'ss_eau_chaude', name:'Sèche-serviettes eau chaude', icon:'🛁', category:'Équipements généraux', libSym:true, symType:'ss_eau',     label:'SS',   color:'#e05c5c' },
  { id:'ss_mixte',      name:'Sèche-serviettes mixte',      icon:'🛁', category:'Équipements généraux', libSym:true, symType:'ss_mixte',   label:'SS',   color:'#b060ff' },

  // ── LÉGENDE ──────────────────────────────────────────────────────────────────
  // Éléments spéciaux : génèrent un bloc légende complet dans le plan
  { id:'legende_elec',   name:'Légende Électricité',  icon:'📋', category:'Légende', libSym:true, symType:'legende_elec',   label:'LGD', color:'#FFC200', legendeType:'elec'   },
  { id:'legende_plomb',  name:'Légende Plomberie',    icon:'📋', category:'Légende', libSym:true, symType:'legende_plomb',  label:'LGD', color:'#40d0e0', legendeType:'plomb'  },
  { id:'legende_chauff', name:'Légende Chauffage',    icon:'📋', category:'Légende', libSym:true, symType:'legende_chauff', label:'LGD', color:'#f5a623', legendeType:'chauff' },
  { id:'legende_globale',name:'Légende complète',     icon:'📋', category:'Légende', libSym:true, symType:'legende_globale',label:'LGD', color:'#50c878', legendeType:'global' },
  // Ces éléments sont insérés comme des symbols (pas des segments)
  // Le rendu est géré dans drawLibSym() — taille constante quel que soit le zoom

  { id:'elec_inter_simple',   name:'Interrupteur simple',        icon:'💡', category:'Électricité', libSym:true, symType:'elec_inter_simple',   label:'INT',   color:'#FFC200' },
  { id:'elec_inter_double',   name:'Interrupteur double',        icon:'💡', category:'Électricité', libSym:true, symType:'elec_inter_double',   label:'INT×2', color:'#FFC200' },
  { id:'elec_va_vient',       name:'Va-et-vient',                icon:'💡', category:'Électricité', libSym:true, symType:'elec_va_vient',       label:'VV',    color:'#FFC200' },
  { id:'elec_minuterie',      name:'Minuterie',                  icon:'⏱', category:'Électricité', libSym:true, symType:'elec_minuterie',      label:'MIN',   color:'#FFC200' },
  { id:'elec_variateur',      name:'Variateur',                  icon:'🔆', category:'Électricité', libSym:true, symType:'elec_variateur',      label:'VAR',   color:'#FFC200' },
  { id:'elec_prise_16a',      name:'Prise 2P+T 16A',             icon:'🔌', category:'Électricité', libSym:true, symType:'elec_prise',          label:'16A',   color:'#5b8af5' },
  { id:'elec_prise_20a',      name:'Prise 20A spécialisée',      icon:'🔌', category:'Électricité', libSym:true, symType:'elec_prise',          label:'20A',   color:'#5b8af5' },
  { id:'elec_prise_double',   name:'Prise double 2P+T',          icon:'🔌', category:'Électricité', libSym:true, symType:'elec_prise_double',   label:'×2',    color:'#5b8af5' },
  { id:'elec_prise_rj45',     name:'Prise RJ45 / Ethernet',      icon:'🌐', category:'Électricité', libSym:true, symType:'elec_prise_data',     label:'RJ45',  color:'#40d0e0' },
  { id:'elec_prise_tv',       name:'Prise TV / Antenne',         icon:'📺', category:'Électricité', libSym:true, symType:'elec_prise_data',     label:'TV',    color:'#40d0e0' },
  { id:'elec_plafonnier',     name:'Plafonnier',                 icon:'💡', category:'Électricité', libSym:true, symType:'elec_luminaire',      label:'PL',    color:'#f5d08a' },
  { id:'elec_spot',           name:'Spot encastré',              icon:'💡', category:'Électricité', libSym:true, symType:'elec_spot',           label:'SP',    color:'#f5d08a' },
  { id:'elec_applique',       name:'Applique murale',            icon:'💡', category:'Électricité', libSym:true, symType:'elec_applique',       label:'AP',    color:'#f5d08a' },
  { id:'elec_hublot',         name:'Hublot IP (SDB/ext.)',       icon:'💡', category:'Électricité', libSym:true, symType:'elec_hublot',         label:'IP',    color:'#f5d08a' },
  { id:'elec_tableau',        name:'Tableau électrique / TGBT',  icon:'⚡', category:'Électricité', libSym:true, symType:'elec_tableau',        label:'TBL',   color:'#e05c5c' },
  { id:'elec_disjoncteur',    name:'Disjoncteur',                icon:'⚡', category:'Électricité', libSym:true, symType:'elec_disjoncteur',    label:'DJ',    color:'#e05c5c' },
  { id:'elec_differentiel',   name:'Différentiel 30mA',          icon:'⚡', category:'Électricité', libSym:true, symType:'elec_differentiel',   label:'30mA',  color:'#e05c5c' },
  { id:'elec_detecteur_fumee',name:'Détecteur de fumée',         icon:'🔴', category:'Électricité', libSym:true, symType:'elec_detecteur',      label:'FUM',   color:'#e05c5c' },
  { id:'elec_sonnette',       name:'Sonnette',                   icon:'🔔', category:'Électricité', libSym:true, symType:'elec_sonnette',       label:'SON',   color:'#f5a623' },

  // ── PLOMBERIE — symboles taille écran fixe (libSym:true) ────────────────────
  { id:'plomb_robinet',       name:'Robinet',                    icon:'🚰', category:'Plomberie',   libSym:true, symType:'plomb_robinet',       label:'ROB',   color:'#5b8af5' },
  { id:'plomb_robinet_eq',    name:'Robinet équerre',            icon:'🚰', category:'Plomberie',   libSym:true, symType:'plomb_robinet_eq',    label:'EQ',    color:'#5b8af5' },
  { id:'plomb_clapet',        name:'Clapet anti-retour',         icon:'🚰', category:'Plomberie',   libSym:true, symType:'plomb_clapet',        label:'CAR',   color:'#5b8af5' },
  { id:'plomb_vanne',         name:'Vanne papillon',             icon:'🔧', category:'Plomberie',   libSym:true, symType:'plomb_vanne',         label:'VAN',   color:'#5b8af5' },
  { id:'plomb_siphon',        name:'Siphon / Bonde de sol',      icon:'🕳', category:'Plomberie',   libSym:true, symType:'plomb_siphon',        label:'SIP',   color:'#7090c0' },
  { id:'plomb_compteur',      name:"Compteur d'eau",             icon:'💧', category:'Plomberie',   libSym:true, symType:'plomb_compteur',      label:'CPT',   color:'#40d0e0' },
  { id:'plomb_chauffe_eau',   name:'Chauffe-eau électrique',     icon:'🔥', category:'Plomberie',   libSym:true, symType:'plomb_chauffe_eau',   label:'CE',    color:'#f5a623' },
  { id:'plomb_chaudiere',     name:'Chaudière gaz / fioul',      icon:'🔥', category:'Plomberie',   libSym:true, symType:'plomb_chaudiere',     label:'CHD',   color:'#f5a623' },
  { id:'plomb_colonne',       name:'Colonne de chute EU/EV',     icon:'⬇', category:'Plomberie',   libSym:true, symType:'plomb_colonne',       label:'EU',    color:'#7090c0' },
  { id:'plomb_ep',            name:'Descente EP (eaux pluviales)',icon:'🌧', category:'Plomberie',   libSym:true, symType:'plomb_colonne',       label:'EP',    color:'#40d0e0' },
  { id:'plomb_regard',        name:'Regard / Boîte branchement', icon:'🔲', category:'Plomberie',   libSym:true, symType:'plomb_regard',        label:'RG',    color:'#7090c0' },
  { id:'plomb_pompe',         name:'Pompe / Circulateur',        icon:'🔄', category:'Plomberie',   libSym:true, symType:'plomb_pompe',         label:'PMP',   color:'#50c878' },
  { id:'plomb_nourrice',      name:'Nourrice / Collecteur',      icon:'🔧', category:'Plomberie',   libSym:true, symType:'plomb_nourrice',      label:'NOU',   color:'#50c878' },
  { id:'plomb_vase',          name:"Vase d'expansion",           icon:'⭕', category:'Plomberie',   libSym:true, symType:'plomb_vase',          label:'VE',    color:'#50c878' },
];

// ─── PLAN EDITOR ──────────────────────────────────────────────────────────────
function PlanEditor({plan, onSave, onClose, T, chantiers}) {
  const canvasRef = useRef(null);
  const [segments,  setSegments]  = useState(plan.data?.segments || []);
  const [symbols,   setSymbols]   = useState(plan.data?.symbols  || []);
  const [cotes,     setCotes]     = useState(plan.data?.cotes    || []);
  const [surfaces,  setSurfaces]  = useState(plan.data?.surfaces || []);
  // Couche sémantique du relevé iMapper (pièces, murs, photos…) — null si
  // le plan n'en a pas : il fonctionne alors exactement comme avant.
  const [releve,    setReleve]    = useState(plan.data?.releve || null);
  const releveRef = useRef(releve);
  releveRef.current = releve;
  // Sélection dans le relevé (pièce ou ouverture), mur surligné (photo
  // survolée) et onglet du panneau des métrés.
  const [selReleve, setSelReleve] = useState(null);
  const selReleveRef = useRef(null);
  selReleveRef.current = selReleve;
  const [murSurligne, setMurSurligne] = useState(null);
  const murSurligneRef = useRef(null);
  murSurligneRef.current = murSurligne;
  const [ongletMetres, setOngletMetres] = useState('metres');
  const dragOuvRef = useRef(null);   // ouverture qu'on glisse le long de son mur
  // URL signées des photos (stockage privé) : demandées à l'affichage, gardées
  // le temps de la session, jamais enregistrées dans le plan.
  const [urlsPhotos, setUrlsPhotos] = useState({});
  const urlsDemandeesRef = useRef(new Set());
  const demanderUrls = useCallback(async (chemins) => {
    const manquants = (chemins || []).filter(c => c && !urlsDemandeesRef.current.has(c));
    if (!manquants.length) return;
    manquants.forEach(c => urlsDemandeesRef.current.add(c));
    const res = await Promise.all(manquants.map(async c => [c, await urlDocumentChantier(c, 3600)]));
    setUrlsPhotos(u => ({ ...u, ...Object.fromEntries(res.filter(([, url]) => url)) }));
  }, []);
  // Objet sélectionné disparu (suppression, annuler) : on désélectionne.
  useEffect(() => {
    if (!selReleve) return;
    const existe = selReleve.type === 'piece'
      ? releve?.pieces?.some(p => p.id === selReleve.id)
      : releve?.ouvertures?.some(o => o.id === selReleve.id);
    if (!existe) { setSelReleve(null); setMurSurligne(null); }
  }, [releve, selReleve]);
  const [surfaceColor, setSurfaceColor] = useState('#3b82f6');
  const [polyPoints, setPolyPoints]     = useState([]);

  const historyRef = useRef([]);
  const futureRef  = useRef([]);
  const [historyLen, setHistoryLen] = useState(0);
  const [futureLen,  setFutureLen]  = useState(0);

  const pushHistory = useCallback((segs, syms, cots) => {
    historyRef.current = [...historyRef.current.slice(-29), { segments:segs, symbols:syms, cotes:cots, surfaces: Array.isArray(surfacesRef.current) ? [...surfacesRef.current] : [], releve: releveRef.current }];
    futureRef.current  = [];
    setHistoryLen(historyRef.current.length);
    setFutureLen(0);
  }, []);

  const undo = useCallback(() => {
    if (!historyRef.current.length) return;
    const prev = historyRef.current[historyRef.current.length-1];
    setSegments(cur => { setSymbols(cs => { setCotes(cc => {
      futureRef.current = [{ segments:cur, symbols:cs, cotes:cc, surfaces:surfacesRef.current, releve:releveRef.current }, ...futureRef.current.slice(0,29)];
      setFutureLen(futureRef.current.length);
      if(prev.surfaces) setSurfaces(prev.surfaces);
      if('releve' in prev) setReleve(prev.releve);
      return prev.cotes;
    }); return prev.symbols; }); return prev.segments; });
    historyRef.current = historyRef.current.slice(0,-1);
    setHistoryLen(historyRef.current.length);
  }, []);

  const redo = useCallback(() => {
    if (!futureRef.current.length) return;
    const next = futureRef.current[0];
    setSegments(cur => { setSymbols(cs => { setCotes(cc => {
      historyRef.current = [...historyRef.current, { segments:cur, symbols:cs, cotes:cc, surfaces:surfacesRef.current, releve:releveRef.current }];
      setHistoryLen(historyRef.current.length);
      if(next.surfaces) setSurfaces(next.surfaces);
      if('releve' in next) setReleve(next.releve);
      return next.cotes;
    }); return next.symbols; }); return next.segments; });
    futureRef.current = futureRef.current.slice(1);
    setFutureLen(futureRef.current.length);
  }, []);

  const [vp, setVp] = useState(plan.data?.viewport || {x:0,y:0,scale:1});
  const [tool, setTool]             = useState('pan');
  const [lineColor, setLineColor]   = useState('#e8eaf0');
  const [lineStart, setLineStart]   = useState(null);
  const [mousePos, setMousePos]     = useState(null);
  const [saving, setSaving]         = useState(false);
  const [measurePts, setMeasurePts] = useState([]);
  const [measureDist, setMeasureDist] = useState(null);
  const [threshold, setThreshold]   = useState(plan.data?.threshold || 0.5);
  const [showThreshold, setShowThreshold] = useState(false);
  const [showHelp, setShowHelp]     = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [orthoMode, setOrthoMode]   = useState(false);
  const [rectSel, setRectSel]       = useState(null);
  const clipboardRef = useRef(null);
  const [printMode, setPrintMode] = useState(false);
  const printModeRef = useRef(false);
  const [bgLight, setBgLight] = useState(plan.data?.bgLight || false);
  const bgLightRef = useRef(plan.data?.bgLight || false);
  const [typedLen, setTypedLen] = useState('');   // longueur saisie au clavier (outil ligne/cloison)
  const typedLenRef = useRef('');
  const [coteFontSize, setCoteFontSize] = useState(12);
  const coteFontRef = useRef(12);
  const [showLibrary, setShowLibrary] = useState(false);
  const [autoClose, setAutoClose] = useState(true);
  const autoCloseRef = useRef(true);
  const movingSelRef = useRef(null);
  const movingCoteRef = useRef(null);
  const [planRotation, setPlanRotation] = useState(plan.data?.planRotation || 0);
  const [layers, setLayers] = useState({ segments:true, points:false, symbols:true, surfaces:true, cotes:true,
    // Plan converti : le dessin, ce sont les éléments de l'éditeur ; le relevé
    // d'origine ne s'affiche dessous que si on le demande (comparaison).
    releve: !plan.data?.releve?.converti });
  const [legendePdf, setLegendePdf] = useState(true); // colonne de légende dans le PDF A4
  const [symProps, setSymProps] = useState(null);
  const [groupProps, setGroupProps] = useState(null); // {groupId, angle, cx, cy}

  // Rotation d'un groupe de segments autour de leur centroïde
  const rotateGroup = useCallback((groupId, angleDeg) => {
    const rad = angleDeg * Math.PI / 180;
    const cosA = Math.cos(rad), sinA = Math.sin(rad);
    setSegments(prev => {
      const grpSegs = prev.filter(s => s.groupId === groupId && !s.deleted);
      if (!grpSegs.length) return prev;
      // Centroïde du groupe
      let cx = 0, cy = 0, n = 0;
      grpSegs.forEach(s => { cx+=s.x1+s.x2; cy+=s.y1+s.y2; n+=2; });
      cx /= n; cy /= n;
      return prev.map(s => {
        if (s.groupId !== groupId || s.deleted) return s;
        const rot = (x, y) => ({
          rx: cx + (x-cx)*cosA - (y-cy)*sinA,
          ry: cy + (x-cx)*sinA + (y-cy)*cosA,
        });
        const {rx:x1,ry:y1} = rot(s.x1, s.y1);
        const {rx:x2,ry:y2} = rot(s.x2, s.y2);
        return {...s, x1, y1, x2, y2};
      });
    });
  }, []);

  const vpRef         = useRef(vp);
  const segmentsRef   = useRef(segments);
  const symbolsRef    = useRef(symbols);
  const cotesRef      = useRef(cotes);
  const surfacesRef   = useRef(surfaces);
  const polyPtsRef    = useRef(polyPoints);
  const surfColorRef  = useRef(surfaceColor);
  const toolRef       = useRef(tool);
  const lineStartRef  = useRef(lineStart);
  const mousePosRef   = useRef(mousePos);
  const selectedRef   = useRef(selectedIds);
  const measurePtsRef = useRef(measurePts);
  const measureDistRef= useRef(measureDist);
  const snapRef       = useRef(snapEnabled);
  const orthoRef      = useRef(orthoMode);
  const rectSelRef    = useRef(rectSel);
  const lineColorRef  = useRef(lineColor);
  const layersRef       = useRef(layers);
  const planRotRef      = useRef(planRotation);
  const thresholdRef    = useRef(threshold);
  const onSaveRef       = useRef(onSave);

  vpRef.current         = vp;
  segmentsRef.current   = segments;
  symbolsRef.current    = symbols;
  cotesRef.current      = cotes;
  surfacesRef.current   = surfaces;
  polyPtsRef.current    = polyPoints;
  surfColorRef.current  = surfaceColor;
  toolRef.current       = tool;
  lineStartRef.current  = lineStart;
  mousePosRef.current   = mousePos;
  selectedRef.current   = selectedIds;
  measurePtsRef.current = measurePts;
  measureDistRef.current= measureDist;
  snapRef.current       = snapEnabled;
  orthoRef.current      = orthoMode;
  rectSelRef.current    = rectSel;
  lineColorRef.current  = lineColor;
  layersRef.current     = layers;
  planRotRef.current    = planRotation;
  thresholdRef.current  = threshold;
  onSaveRef.current     = onSave;
  printModeRef.current  = printMode;
  coteFontRef.current   = coteFontSize;
  autoCloseRef.current  = autoClose;
  bgLightRef.current    = bgLight;
  typedLenRef.current   = typedLen;

  const toWorld = (cx, cy) => {
    const vp = vpRef.current;
    const rot = planRotRef.current * Math.PI / 180;
    const cosR = Math.cos(-rot), sinR = Math.sin(-rot);
    const W = canvasRef.current ? canvasRef.current.width  : 800;
    const H = canvasRef.current ? canvasRef.current.height : 600;
    const cx0 = W/2, cy0 = H/2;
    const dx = cx - cx0, dy = cy - cy0;
    const rx = cx0 + dx*cosR - dy*sinR;
    const ry = cy0 + dx*sinR + dy*cosR;
    return { wx: rx / vp.scale + vp.x, wy: ry / vp.scale + vp.y };
  };

  const snapToPoint = useCallback((wx, wy) => {
    if (!snapRef.current) return { wx, wy, snapped: false };
    const baseSnap = autoCloseRef.current ? 20 : 8;
    const snapDist = baseSnap / vpRef.current.scale;
    let best = null, bestD = snapDist;
    segmentsRef.current.filter(s=>!s.deleted).forEach(s => {
      [[s.x1,s.y1],[s.x2,s.y2]].forEach(([px,py]) => {
        const d = Math.sqrt((wx-px)**2+(wy-py)**2);
        if (d < bestD) { bestD=d; best={wx:px,wy:py}; }
      });
    });
    return best ? { ...best, snapped:true } : { wx, wy, snapped:false };
  }, []);

  const applyOrtho = (startX, startY, wx, wy) => {
    if (!orthoRef.current || startX==null) return {wx,wy};
    const dx = wx-startX, dy = wy-startY;
    const angle = Math.atan2(dy,dx) * 180/Math.PI;
    const snap45 = Math.round(angle/45)*45;
    const len = Math.sqrt(dx*dx+dy*dy);
    return {
      wx: startX + len*Math.cos(snap45*Math.PI/180),
      wy: startY + len*Math.sin(snap45*Math.PI/180),
    };
  };

  // Interprétation de la longueur tapée : entier = cm, décimal = mètres
  const parseTypedLen = (raw) => {
    const num = parseFloat((raw||'').replace(',','.'));
    if (!num || num <= 0) return 0;
    return /[.,]/.test(raw) ? num : num/100;
  };

  // Valide la longueur tapée au clavier : crée le segment (ou la cloison)
  // dans la direction de la souris, à la longueur exacte demandée.
  const commitTypedLen = useCallback(() => {
    const meters = parseTypedLen(typedLenRef.current);
    const ls = lineStartRef.current;
    if (!meters || !ls) { setTypedLen(''); return; }
    let dirX = 1, dirY = 0;
    const mp = mousePosRef.current;
    if (mp) {
      let {wx,wy} = toWorld(mp.cx, mp.cy);
      const o = applyOrtho(ls.x, ls.y, wx, wy);
      const d = Math.sqrt((o.wx-ls.x)**2+(o.wy-ls.y)**2);
      if (d > 0.0001) { dirX=(o.wx-ls.x)/d; dirY=(o.wy-ls.y)/d; }
    }
    const end = {x: ls.x+dirX*meters, y: ls.y+dirY*meters};
    pushHistory(segmentsRef.current, symbolsRef.current, cotesRef.current);
    const def = WALL_TYPES[toolRef.current];
    if (def) {
      const groupId = 'grp_'+Date.now();
      const newSegs = buildWallSegments(ls, end, def).map(sg=>({
        ...sg, color:lineColorRef.current, layer:'wall', user:true,
        id:Date.now()+Math.random(), groupId,
      }));
      setSegments(s=>[...s, ...newSegs]);
    } else {
      setSegments(s=>[...s, {x1:ls.x,y1:ls.y,x2:end.x,y2:end.y,
        color:lineColorRef.current, layer:'user', user:true, id:Date.now()+Math.random()}]);
    }
    setLineStart(end);
    setTypedLen('');
  }, []);

  // Étirement d'un groupe le long de son grand axe (largeur fenêtre/porte…)
  const stretchGroup = useCallback((groupId, factor) => {
    if (!factor || !isFinite(factor) || factor <= 0) return;
    setSegments(prev => {
      const grp = prev.filter(s => s.groupId === groupId && !s.deleted);
      if (!grp.length) return prev;
      // Axe principal = direction du segment le plus long du groupe
      let best = grp[0], bl = 0;
      grp.forEach(s => { const l=(s.x2-s.x1)**2+(s.y2-s.y1)**2; if (l>bl) {bl=l; best=s;} });
      const l = Math.sqrt(bl) || 1;
      const ux=(best.x2-best.x1)/l, uy=(best.y2-best.y1)/l;
      let cx=0, cy=0, n=0;
      grp.forEach(s => { cx+=s.x1+s.x2; cy+=s.y1+s.y2; n+=2; });
      cx/=n; cy/=n;
      const tr = (x,y) => {
        const vx=x-cx, vy=y-cy;
        const a = vx*ux+vy*uy;               // composante le long de l'axe
        const px = vx-a*ux, py = vy-a*uy;    // composante perpendiculaire (conservée)
        return {x: cx+a*factor*ux+px, y: cy+a*factor*uy+py};
      };
      return prev.map(s => {
        if (s.groupId !== groupId || s.deleted) return s;
        const p1=tr(s.x1,s.y1), p2=tr(s.x2,s.y2);
        return {...s, x1:p1.x, y1:p1.y, x2:p2.x, y2:p2.y};
      });
    });
  }, []);

  // Étendue du groupe le long de son grand axe (en mètres)
  const getGroupLen = (groupId) => {
    const grp = segmentsRef.current.filter(s => s.groupId === groupId && !s.deleted);
    if (!grp.length) return 0;
    let best = grp[0], bl = 0;
    grp.forEach(s => { const l=(s.x2-s.x1)**2+(s.y2-s.y1)**2; if (l>bl) {bl=l; best=s;} });
    const l = Math.sqrt(bl) || 1;
    const ux=(best.x2-best.x1)/l, uy=(best.y2-best.y1)/l;
    let min=Infinity, max=-Infinity;
    grp.forEach(s => {
      [[s.x1,s.y1],[s.x2,s.y2]].forEach(([x,y]) => {
        const a = x*ux+y*uy;
        if (a<min) min=a; if (a>max) max=a;
      });
    });
    return max-min;
  };


  const render = useCallback(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    if (!W || !H) return;

    try {
      ctx.clearRect(0,0,W,H);
      // Fond clair : même palette que le mode impression, mais on garde la grille
      const isPrint = printModeRef.current || bgLightRef.current;
      // Désactive l'effet d'ombre quand beaucoup d'éléments sont sélectionnés
      // (shadowBlur = compositing hors-écran très coûteux en multi-sélection)
      const useShadow = !isPrint && selectedRef.current.size <= 30;
      ctx.fillStyle = isPrint ? '#ffffff' : '#12151f';
      ctx.fillRect(0,0,W,H);
      const C = {
        seg:    isPrint ? (col) => {
          if (!col || col==='#7090c0' || col==='#c8d0e0') return '#1a1f2e';
          const r=parseInt(col.slice(1,3),16),g=parseInt(col.slice(3,5),16),b=parseInt(col.slice(5,7),16);
          const lum=(r*299+g*587+b*114)/1000;
          return lum>180?'#1a1f2e':col;
        } : (col) => col||'#7090c0',
        cote:   isPrint ? '#333333' : '#f5d08a',
        selC:   isPrint ? '#c05000' : '#f5a623',
        symC:   isPrint ? '#1a1f2e' : '#f5a623',
        symW:   isPrint ? '#1a4080' : '#60a0ff',
        symG:   isPrint ? '#206040' : '#80ff80',
        symA:   isPrint ? '#204060' : '#a0c0ff',
        symT:   isPrint ? '#604000' : '#f5d08a',
        txt:    isPrint ? '#1a1f2e' : '#e8eaf0',
        surfFg: isPrint ? '#333333' : null,
        grid:   isPrint ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.04)',
      };

      const vp = vpRef.current;
      const rot = planRotRef.current * Math.PI / 180;
      const cosR = Math.cos(rot), sinR = Math.sin(rot);
      const cx0 = W/2, cy0 = H/2;
      const toC = (wx, wy) => {
        const sx = (wx - vp.x) * vp.scale;
        const sy = (wy - vp.y) * vp.scale;
        const dx = sx - cx0, dy = sy - cy0;
        return {
          cx: cx0 + dx*cosR - dy*sinR,
          cy: cy0 + dx*sinR + dy*cosR,
        };
      };
      const lyrs = layersRef.current;

      const gridSize = Math.max(0.1, 1/vp.scale);
      const gStep = gridSize * vp.scale;
      if (!printModeRef.current && gStep > 15 && isFinite(gStep)) {
        ctx.strokeStyle = C.grid;
        ctx.lineWidth = 0.5;
        const ox = (-vp.x % gridSize) * vp.scale;
        const oy = (-vp.y % gridSize) * vp.scale;
        for (let x=ox;x<W;x+=gStep) { ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x,H);ctx.stroke(); }
        for (let y=oy;y<H;y+=gStep) { ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke(); }
      }

      // Relevé iMapper : même dessin que la visionneuse et l'export PDF
      // (releveRendu.js), sous les outils de dessin qui se posent par-dessus.
      if (releveRef.current && (lyrs.releve || releveRef.current.converti)) {
        dessinerReleve(ctx, releveRef.current, (x,y)=>{ const p=toC(x,y); return [p.cx,p.cy]; },
          { sombre: !isPrint, points: lyrs.points,
            contourSeul: !!releveRef.current.converti && !lyrs.releve,
            ...(printModeRef.current ? {} : {
              pieceSurlignee: selReleveRef.current?.type==='piece' ? selReleveRef.current.id : null,
              ouvertureSelectionnee: selReleveRef.current?.type==='ouverture' ? selReleveRef.current.id : null,
              murSurligne: murSurligneRef.current,
            }) });
      }

      if (lyrs.surfaces) surfacesRef.current.forEach(surf => {
        if (surf.deleted || surf.points.length < 3) return;
        const pts = surf.points;
        const sel = selectedRef.current.has(surf.id);
        ctx.save();
        ctx.beginPath();
        const {cx:fx,cy:fy}=toC(pts[0].x,pts[0].y);
        ctx.moveTo(fx,fy);
        for(let i=1;i<pts.length;i++){
          const{cx,cy}=toC(pts[i].x,pts[i].y);
          ctx.lineTo(cx,cy);
        }
        ctx.closePath();
        const col = surf.color||'#3b82f6';
        const r=parseInt(col.slice(1,3),16)||59,g=parseInt(col.slice(3,5),16)||130,b=parseInt(col.slice(5,7),16)||246;
        ctx.fillStyle = sel ? 'rgba(245,166,35,0.2)' : `rgba(${r},${g},${b},${surf.alpha||0.15})`;
        ctx.fill();
        ctx.strokeStyle = sel ? C.selC : (isPrint ? (C.surfFg||col) : col);
        ctx.lineWidth = sel ? 2.5 : 1.5;
        ctx.setLineDash([5,3]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
        const cx_c = pts.reduce((a,p)=>a+p.x,0)/pts.length;
        const cy_c = pts.reduce((a,p)=>a+p.y,0)/pts.length;
        // Même règle qu'à l'impression : si la pièce porte un nom (symbole
        // texte posé dedans), l'aire se range juste dessous au lieu de se
        // superposer au nom.
        const nomZone = symbolsRef.current
          .filter(sy => !sy.deleted && sy.type==='text' && (sy.text||'').trim() && pointDansPolygone(sy.x, sy.y, pts))
          .sort((a,b) => ((a.x-cx_c)**2+(a.y-cy_c)**2) - ((b.x-cx_c)**2+(b.y-cy_c)**2))[0];
        const ancreZone = nomZone ? toC(nomZone.x, nomZone.y) : toC(cx_c, cy_c);
        const lx = ancreZone.cx, ly = ancreZone.cy + (nomZone ? 13*(nomZone.size||1) + 8 : 0);
        const area = calcSurface(pts);
        const label = area>=1 ? `${area.toFixed(2)} m²` : `${(area*10000).toFixed(0)} cm²`;
        const fontSize = 12;   // ancrée au papier : ne dépend PAS du zoom
        ctx.font=`bold ${fontSize}px sans-serif`;
        ctx.textAlign='center';
        const tw=ctx.measureText(label).width+10;
        ctx.fillStyle= isPrint ? 'rgba(245,245,240,0.9)' : 'rgba(18,21,31,0.75)';
        ctx.beginPath();
        if (ctx.roundRect) { ctx.roundRect(lx-tw/2,ly-fontSize-2,tw,fontSize+8,4); }
        else { ctx.rect(lx-tw/2,ly-fontSize-2,tw,fontSize+8); }
        ctx.fill();
        ctx.fillStyle= sel ? C.selC : (isPrint ? '#333' : col);
        ctx.fillText(label,lx,ly+2);
      });

      if (lyrs.points) {
        const ptMap = new Map();
        segmentsRef.current.filter(s=>!s.deleted).forEach(s=>{
          [[s.x1,s.y1],[s.x2,s.y2]].forEach(([px,py])=>{
            const k=`${px.toFixed(4)}_${py.toFixed(4)}`;
            if(!ptMap.has(k)) ptMap.set(k,{x:px,y:py,color:s.color||'#7090c0'});
          });
        });
        ptMap.forEach(p=>{
          const {cx,cy}=toC(p.x,p.y);
          if(!isFinite(cx)||!isFinite(cy)) return;
          const r=Math.min(3, Math.max(1.5, vp.scale*0.015));
          ctx.fillStyle=p.color;
          ctx.beginPath(); ctx.arc(cx,cy,r,0,Math.PI*2); ctx.fill();
        });
      }

      if (lyrs.segments) segmentsRef.current.forEach(s => {
        if (s.deleted) return;
        const {cx:x1,cy:y1}=toC(s.x1,s.y1);
        const {cx:x2,cy:y2}=toC(s.x2,s.y2);
        if (!isFinite(x1)||!isFinite(y1)||!isFinite(x2)||!isFinite(y2)) return;
        const sel = selectedRef.current.has(s.id);
        ctx.strokeStyle = sel ? C.selC : C.seg(s.color);
        ctx.lineWidth   = sel ? 3 : (s.user ? 2 : 1.5);
        if (sel && useShadow) { ctx.shadowColor='#f5a623'; ctx.shadowBlur=6; }
        ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
        if (sel && useShadow) ctx.shadowBlur=0;
      });

      if (lyrs.cotes) cotesRef.current.forEach(c => {
        if (c.deleted) return;
        const {cx:x1,cy:y1}=toC(c.x1,c.y1);
        const {cx:x2,cy:y2}=toC(c.x2,c.y2);
        if (!isFinite(x1)||!isFinite(y1)||!isFinite(x2)||!isFinite(y2)) return;
        const sel = selectedRef.current.has(c.id);
        const dist = Math.sqrt((c.x2-c.x1)**2+(c.y2-c.y1)**2);
        const label = dist >= 1 ? `${dist.toFixed(2)} m` : `${(dist*100).toFixed(0)} cm`;
        const mx=(x1+x2)/2, my=(y1+y2)/2;
        const angle=Math.atan2(y2-y1,x2-x1);
        const perp=angle-Math.PI/2;
        const offset=(c.offset||0)+24;
        const ox=Math.cos(perp)*offset, oy=Math.sin(perp)*offset;
        ctx.strokeStyle = sel ? C.selC : C.cote;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x1+ox,y1+oy); ctx.lineTo(x2+ox,y2+oy); ctx.stroke();
        const aw=10;
        [0,1].forEach(end => {
          const [bx,by] = end===0 ? [x1+ox,y1+oy] : [x2+ox,y2+oy];
          const dir = end===0 ? 1 : -1;
          ctx.beginPath();
          ctx.moveTo(bx,by);
          ctx.lineTo(bx+Math.cos(angle)*aw*dir, by+Math.sin(angle)*aw*dir);
          ctx.stroke();
        });
        [[x1,y1],[x2,y2]].forEach(([px,py]) => {
          ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(px+ox*1.2,py+oy*1.2); ctx.stroke();
        });
        ctx.save();
        ctx.translate(mx+ox, my+oy-8);
        ctx.rotate(Math.abs(angle) > Math.PI/2 ? angle+Math.PI : angle);
        const fs = coteFontRef.current;
        ctx.fillStyle = sel ? C.selC : C.cote;
        ctx.font = `bold ${fs}px sans-serif`;
        ctx.textAlign='center';
        ctx.fillStyle= isPrint ? '#f5f5f0' : '#12151f';
        const tw = ctx.measureText(label).width + 8;
        if (ctx.roundRect) { ctx.roundRect(-tw/2,-fs-2,tw,fs+6,3); } else { ctx.rect(-tw/2,-fs-2,tw,fs+6); }
        ctx.fill();
        ctx.fillStyle = sel ? C.selC : C.cote;
        ctx.fillText(label, 0, 0);
        ctx.restore();
      });

      if (lyrs.symbols) symbolsRef.current.forEach(sym => {
        if (sym.deleted) return;
        const {cx,cy}=toC(sym.x,sym.y);
        if (!isFinite(cx)||!isFinite(cy)) return;
        const sz = Math.max(12, vp.scale*0.6) * (sym.size||1);

        // ── Symboles bibliothèque élec/plomb (taille fixe écran) ──
        if (sym.libSym) {
          const sel = selectedRef.current.has(sym.id);

          // ── Rendu spécial : LÉGENDE ──────────────────────────────────────────
          if (sym.symType && sym.symType.startsWith('legende_')) {
            const ltype = sym.legendeType || sym.symType.replace('legende_','');
            // Définir les lignes selon le type
            const ROWS = {
              elec: [
                {symType:'elec_inter_simple', color:'#FFC200', label:'INT',  name:'Interrupteur simple'},
                {symType:'elec_inter_double', color:'#FFC200', label:'INT×2',name:'Interrupteur double'},
                {symType:'elec_va_vient',     color:'#FFC200', label:'VV',   name:'Va-et-vient'},
                {symType:'elec_minuterie',    color:'#FFC200', label:'MIN',  name:'Minuterie'},
                {symType:'elec_variateur',    color:'#FFC200', label:'VAR',  name:'Variateur'},
                {symType:'elec_prise',        color:'#5b8af5', label:'16A',  name:'Prise 2P+T 16A'},
                {symType:'elec_prise',        color:'#5b8af5', label:'20A',  name:'Prise 20A spécialisée'},
                {symType:'elec_prise_double', color:'#5b8af5', label:'×2',   name:'Prise double 2P+T'},
                {symType:'elec_prise_data',   color:'#40d0e0', label:'RJ45', name:'Prise RJ45'},
                {symType:'elec_prise_data',   color:'#40d0e0', label:'TV',   name:'Prise TV / Antenne'},
                {symType:'elec_luminaire',    color:'#f5d08a', label:'PL',   name:'Plafonnier'},
                {symType:'elec_spot',         color:'#f5d08a', label:'SP',   name:'Spot encastré'},
                {symType:'elec_applique',     color:'#f5d08a', label:'AP',   name:'Applique murale'},
                {symType:'elec_hublot',       color:'#f5d08a', label:'IP',   name:'Hublot IP'},
                {symType:'elec_tableau',      color:'#e05c5c', label:'TBL',  name:'Tableau / TGBT'},
                {symType:'elec_disjoncteur',  color:'#e05c5c', label:'DJ',   name:'Disjoncteur'},
                {symType:'elec_differentiel', color:'#e05c5c', label:'30mA', name:'Différentiel 30mA'},
                {symType:'elec_detecteur',    color:'#e05c5c', label:'FUM',  name:'Détecteur fumée'},
                {symType:'elec_sonnette',     color:'#f5a623', label:'SON',  name:'Sonnette'},
              ],
              plomb: [
                {symType:'plomb_robinet',    color:'#5b8af5', label:'ROB',  name:'Robinet'},
                {symType:'plomb_robinet_eq', color:'#5b8af5', label:'EQ',   name:'Robinet équerre'},
                {symType:'plomb_clapet',     color:'#5b8af5', label:'CAR',  name:'Clapet anti-retour'},
                {symType:'plomb_vanne',      color:'#5b8af5', label:'VAN',  name:'Vanne papillon'},
                {symType:'plomb_siphon',     color:'#7090c0', label:'SIP',  name:'Siphon / Bonde'},
                {symType:'plomb_compteur',   color:'#40d0e0', label:'CPT',  name:"Compteur d'eau"},
                {symType:'plomb_chauffe_eau',color:'#f5a623', label:'CE',   name:'Chauffe-eau élec.'},
                {symType:'plomb_chaudiere',  color:'#f5a623', label:'CHD',  name:'Chaudière'},
                {symType:'plomb_colonne',    color:'#7090c0', label:'EU',   name:'Colonne EU/EV'},
                {symType:'plomb_colonne',    color:'#40d0e0', label:'EP',   name:'Eaux pluviales'},
                {symType:'plomb_regard',     color:'#7090c0', label:'RG',   name:'Regard'},
                {symType:'plomb_pompe',      color:'#50c878', label:'PMP',  name:'Pompe / Circulateur'},
                {symType:'plomb_nourrice',   color:'#50c878', label:'NOU',  name:'Nourrice'},
                {symType:'plomb_vase',       color:'#50c878', label:'VE',   name:"Vase d'expansion"},
              ],
              chauff: [
                {symType:'rad_elec',   color:'#f5a623', label:'RAD', name:'Radiateur élec. 60cm'},
                {symType:'rad_elec_l', color:'#f5a623', label:'RAD', name:'Radiateur élec. 120cm'},
                {symType:'rad_eau',    color:'#e05c5c', label:'RAD', name:'Radiateur eau ch. 60cm'},
                {symType:'rad_eau_l',  color:'#e05c5c', label:'RAD', name:'Radiateur eau ch. 120cm'},
                {symType:'ss_elec',    color:'#5b8af5', label:'SS',  name:'Sèche-serviettes élec.'},
                {symType:'ss_eau',     color:'#e05c5c', label:'SS',  name:'Sèche-serviettes eau ch.'},
                {symType:'ss_mixte',   color:'#b060ff', label:'SS',  name:'Sèche-serviettes mixte'},
                {symType:'plomb_chauffe_eau',color:'#f5a623',label:'CE', name:'Chauffe-eau électrique'},
                {symType:'plomb_chaudiere',  color:'#f5a623',label:'CHD',name:'Chaudière gaz/fioul'},
              ],
            };
            const allRows = [...(ROWS.elec||[]),...(ROWS.plomb||[]),...(ROWS.chauff||[])];
            const rows = ltype==='global' ? allRows : (ROWS[ltype]||[]);

            const colSym = 34, colLabel = 44, colName = 160;
            const rowH = 22, headerH = 26, padX = 10, padY = 8;
            const totalW = colSym + colLabel + colName + padX*2;
            const totalH = headerH + rows.length * rowH + padY*2;

            ctx.save();
            ctx.translate(cx, cy);
            if ((sym.angle||0)) ctx.rotate((sym.angle||0)*Math.PI/180);

            // Fond
            const bgCol = isPrint ? 'rgba(248,248,245,0.97)' : 'rgba(20,25,40,0.95)';
            ctx.fillStyle = bgCol;
            if (ctx.roundRect) ctx.roundRect(0, 0, totalW, totalH, 6);
            else ctx.rect(0, 0, totalW, totalH);
            ctx.fill();
            ctx.strokeStyle = sel ? '#f5a623' : (sym.color||'#50c878');
            ctx.lineWidth = sel ? 2 : 1;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(0, 0, totalW, totalH, 6);
            else ctx.rect(0, 0, totalW, totalH);
            ctx.stroke();

            // En-tête
            ctx.fillStyle = sel ? 'rgba(245,166,35,0.2)' : `${sym.color||'#50c878'}22`;
            ctx.fillRect(0, 0, totalW, headerH);
            ctx.fillStyle = isPrint ? '#1a1f2e' : (sym.color||'#50c878');
            ctx.font = `bold 11px sans-serif`;
            ctx.textAlign = 'left';
            const titles = {elec:'LÉGENDE ÉLECTRICITÉ', plomb:'LÉGENDE PLOMBERIE', chauff:'LÉGENDE CHAUFFAGE', global:'LÉGENDE GÉNÉRALE'};
            ctx.fillText(titles[ltype]||'LÉGENDE', padX, headerH*0.68);

            // Ligne séparatrice en-tête
            ctx.strokeStyle = isPrint ? '#ccc' : 'rgba(255,255,255,0.1)';
            ctx.lineWidth = 0.5;
            ctx.beginPath(); ctx.moveTo(0, headerH); ctx.lineTo(totalW, headerH); ctx.stroke();

            // En-têtes colonnes
            ctx.fillStyle = isPrint ? '#666' : '#5b6a8a';
            ctx.font = '9px sans-serif';
            ctx.fillText('SYM', padX, headerH + padY*0.8);
            ctx.fillText('CODE', padX + colSym, headerH + padY*0.8);
            ctx.fillText('DÉSIGNATION', padX + colSym + colLabel, headerH + padY*0.8);

            // Ligne séparatrice sous colonnes
            ctx.beginPath(); ctx.moveTo(0, headerH+padY+2); ctx.lineTo(totalW, headerH+padY+2); ctx.stroke();

            // Lignes
            rows.forEach((row, i) => {
              const ry = headerH + padY + 4 + i * rowH;
              // Zébrure
              if (i%2===0) {
                ctx.fillStyle = isPrint ? 'rgba(0,0,0,0.02)' : 'rgba(255,255,255,0.03)';
                ctx.fillRect(0, ry-2, totalW, rowH);
              }
              // Mini symbole (16px)
              ctx.save();
              ctx.translate(padX + colSym*0.45, ry + rowH*0.38);
              drawLibSym(ctx, row.symType, '', row.color, 16, isPrint);
              ctx.restore();
              // Code
              ctx.fillStyle = isPrint ? '#1a1f2e' : row.color;
              ctx.font = `bold 9px sans-serif`;
              ctx.textAlign = 'left';
              ctx.fillText(row.label, padX + colSym, ry + rowH*0.62);
              // Nom
              ctx.fillStyle = isPrint ? '#1a1f2e' : '#c8d0e0';
              ctx.font = '9px sans-serif';
              ctx.fillText(row.name, padX + colSym + colLabel, ry + rowH*0.62);
              // Séparateur ligne
              ctx.strokeStyle = isPrint ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)';
              ctx.lineWidth = 0.5;
              ctx.beginPath(); ctx.moveTo(0, ry+rowH-2); ctx.lineTo(totalW, ry+rowH-2); ctx.stroke();
            });

            // Cadre sélection
            if (sel) {
              ctx.strokeStyle='#f5a623'; ctx.lineWidth=1.5; ctx.setLineDash([4,3]);
              ctx.strokeRect(-4, -4, totalW+8, totalH+8);
              ctx.setLineDash([]);
            }
            ctx.restore();
            return;
          }

          // ── Rendu standard libSym ────────────────────────────────────────────
          const fixedSz = 22 * (sym.size||1); // taille fixe en px écran
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate((sym.angle||0)*Math.PI/180);
          if (sel && useShadow) { ctx.shadowColor='#f5a623'; ctx.shadowBlur=8; }
          drawLibSym(ctx, sym.symType, sym.label||'', sym.color||'#e8eaf0', fixedSz, isPrint);
          if (sel && useShadow) ctx.shadowBlur=0;
          ctx.restore();
          // Cadre sélection
          if (sel) {
            const ssz = 14 * (sym.size||1);
            ctx.save();
            ctx.strokeStyle='#f5a623'; ctx.lineWidth=1.5; ctx.setLineDash([4,3]);
            ctx.strokeRect(cx-ssz-2, cy-ssz-2, ssz*2+4, ssz*2+16);
            ctx.setLineDash([]);
            ctx.fillStyle='#f5a623';
            ctx.beginPath(); ctx.arc(cx, cy-ssz-12, 5, 0, Math.PI*2); ctx.fill();
            ctx.restore();
          }
          return;
        }
        ctx.save();
        ctx.translate(cx,cy);
        ctx.rotate((sym.angle||0)*Math.PI/180);
        if (sym.type==='door') {
          ctx.strokeStyle=C.symC; ctx.lineWidth=2;
          // Seuil + vantail ouvert à 90°
          ctx.beginPath(); ctx.moveTo(sz,0); ctx.lineTo(0,0); ctx.lineTo(0,sz); ctx.stroke();
          // Arc de débattement en pointillés
          ctx.setLineDash([5,4]);
          ctx.beginPath(); ctx.arc(0,0,sz,0,Math.PI/2); ctx.stroke();
          ctx.setLineDash([]);
        } else if (sym.type==='window') {
          ctx.strokeStyle=C.symW; ctx.lineWidth=2;
          ctx.strokeRect(-sz/2,-sz/4,sz,sz/2);
          ctx.beginPath(); ctx.moveTo(-sz/2,0); ctx.lineTo(sz/2,0); ctx.stroke();
        } else if (sym.type==='stair') {
          ctx.strokeStyle=C.symG; ctx.lineWidth=1.5;
          for (let k=0;k<4;k++) ctx.strokeRect(-sz/2+k*sz/4,-sz/2,sz/4,sz);
        } else if (sym.type==='wc') {
          ctx.strokeStyle=C.symA; ctx.lineWidth=1.5;
          ctx.beginPath(); ctx.ellipse(0,0,sz/2,sz/3,0,0,Math.PI*2); ctx.stroke();
        }
        // Textes : taille ANCRÉE AU PAPIER, identique au moteur d'impression
        // (planRendu). Elle ne suit plus `sz` — qui vaut 0,60 m de dessin —
        // donc un libellé ne grossit plus quand on zoome : ce qu'on place ici
        // sort à la même taille relative sur la planche A4.
        const szTxt = 13 * (sym.size||1);
        const texteAvecFond = (t, fs, y, couleur) => {
          ctx.font=`bold ${fs}px sans-serif`;
          ctx.textAlign='center';
          if (isPrint) {   // même fond clair qu'à l'impression
            const tw = ctx.measureText(t).width + 8;
            ctx.fillStyle='rgba(250,250,247,0.88)';
            ctx.beginPath();
            if (ctx.roundRect) { ctx.roundRect(-tw/2, y-fs*0.82, tw, fs*1.08, 3); }
            else { ctx.rect(-tw/2, y-fs*0.82, tw, fs*1.08); }
            ctx.fill();
          }
          ctx.fillStyle=couleur;
          ctx.fillText(t,0,y);
        };
        if (sym.text && sym.type!=='text') texteAvecFond(sym.text, Math.max(9,szTxt*0.8), sz+12, C.txt);
        if (sym.type==='text') texteAvecFond(sym.text||'', Math.max(10,szTxt), 4, C.symT);
        if (selectedRef.current.has(sym.id)) {
          ctx.restore();
          const {cx:scx,cy:scy}=toC(sym.x,sym.y);
          const ssz=Math.max(12,vp.scale*0.6);
          ctx.save();
          ctx.strokeStyle='#f5a623'; ctx.lineWidth=1.5; ctx.setLineDash([4,3]);
          ctx.strokeRect(scx-ssz-4,scy-ssz-4,ssz*2+8,ssz*2+8);
          ctx.setLineDash([]);
          ctx.fillStyle='#f5a623';
          ctx.beginPath(); ctx.arc(scx,scy-ssz-14,5,0,Math.PI*2); ctx.fill();
          ctx.strokeStyle='#f5a623'; ctx.lineWidth=1;
          ctx.beginPath(); ctx.moveTo(scx,scy-ssz-4); ctx.lineTo(scx,scy-ssz-10); ctx.stroke();
          ctx.fillStyle='#5b8af5';
          ctx.fillRect(scx+ssz,scy+ssz,8,8);
          ctx.restore();
        } else {
          ctx.restore();
        }
      });

      const ls=lineStartRef.current, mp=mousePosRef.current;
      const wallDef = WALL_TYPES[toolRef.current];
      if ((toolRef.current==='line' || wallDef) && ls && mp) {
        let {wx,wy}=toWorld(mp.cx,mp.cy);
        const ortho=applyOrtho(ls.x,ls.y,wx,wy);
        wx=ortho.wx; wy=ortho.wy;
        const snapped=snapToPoint(wx,wy);
        const ex=(snapped.wx-vp.x)*vp.scale, ey=(snapped.wy-vp.y)*vp.scale;
        const sx=(ls.x-vp.x)*vp.scale, sy=(ls.y-vp.y)*vp.scale;
        const previewColor = C.seg(lineColorRef.current);
        ctx.strokeStyle=previewColor; ctx.lineWidth=2; ctx.setLineDash([6,4]);
        ctx.beginPath(); ctx.moveTo(sx,sy); ctx.lineTo(ex,ey); ctx.stroke();
        // Aperçu des deux parements de la cloison/du doublage
        if (wallDef) {
          const ddx=ex-sx, ddy=ey-sy, dl=Math.sqrt(ddx*ddx+ddy*ddy);
          if (dl>1) {
            const hw = wallDef.thickness*vp.scale/2;
            const hpx=-ddy/dl*hw, hpy=ddx/dl*hw;
            ctx.lineWidth=1.5;
            ctx.beginPath(); ctx.moveTo(sx+hpx,sy+hpy); ctx.lineTo(ex+hpx,ey+hpy); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(sx-hpx,sy-hpy); ctx.lineTo(ex-hpx,ey-hpy); ctx.stroke();
          }
        }
        ctx.setLineDash([]);
        // Longueur en cours de saisie au clavier
        if (typedLenRef.current) {
          const typed=typedLenRef.current;
          const m=parseFloat(typed.replace(',','.'))||0;
          const meters=/[.,]/.test(typed)?m:m/100;
          const tLabel=`⌨ ${typed} → ${meters.toFixed(2).replace('.',',')} m — Entrée`;
          ctx.save();
          ctx.font='bold 13px sans-serif'; ctx.textAlign='center';
          const tw2=ctx.measureText(tLabel).width+12;
          ctx.fillStyle='rgba(80,200,120,0.92)';
          ctx.beginPath();
          if(ctx.roundRect)ctx.roundRect(mp.cx-tw2/2,mp.cy+14,tw2,20,4);else ctx.rect(mp.cx-tw2/2,mp.cy+14,tw2,20);
          ctx.fill();
          ctx.fillStyle='#fff';
          ctx.fillText(tLabel, mp.cx, mp.cy+28);
          ctx.restore();
        }
        if (snapped.snapped) {
          ctx.strokeStyle='#50c878'; ctx.lineWidth=2;
          ctx.beginPath(); ctx.arc(ex,ey,7,0,Math.PI*2); ctx.stroke();
        }
        ctx.fillStyle='#5b8af5';
        ctx.beginPath(); ctx.arc(sx,sy,4,0,Math.PI*2); ctx.fill();
        const {wx:lwx,wy:lwy}=toWorld(ex,ey);
        const lineDist=Math.sqrt((lwx-ls.x)**2+(lwy-ls.y)**2);
        if(lineDist>0.001){
          const dimLabel=lineDist>=1?`${lineDist.toFixed(3)} m`:`${(lineDist*100).toFixed(1)} cm`;
          const midCx=(sx+ex)/2, midCy=(sy+ey)/2;
          ctx.save();
          ctx.font='bold 13px sans-serif'; ctx.textAlign='center';
          const dw=ctx.measureText(dimLabel).width+10;
          ctx.fillStyle='rgba(91,138,245,0.85)';
          ctx.beginPath(); ctx.roundRect?ctx.roundRect(midCx-dw/2,midCy-22,dw,18,4):ctx.rect(midCx-dw/2,midCy-22,dw,18); ctx.fill();
          ctx.fillStyle='#ffffff';
          ctx.fillText(dimLabel, midCx, midCy-8);
          ctx.restore();
        }
      }

      const mpts=measurePtsRef.current;
      if (toolRef.current==='cote' && mpts.length===1 && mp) {
        const {cx:x1,cy:y1}=toC(mpts[0].x,mpts[0].y);
        ctx.strokeStyle='#f5d08a'; ctx.lineWidth=2; ctx.setLineDash([4,4]);
        ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(mp.cx,mp.cy); ctx.stroke();
        ctx.setLineDash([]);
        const {wx,wy}=toWorld(mp.cx,mp.cy);
        const d=Math.sqrt((wx-mpts[0].x)**2+(wy-mpts[0].y)**2);
        const dLabel=d>=1?`${d.toFixed(3)} m`:`${(d*100).toFixed(1)} cm`;
        const midCx=(x1+mp.cx)/2, midCy=(y1+mp.cy)/2;
        ctx.save();
        ctx.font='bold 13px sans-serif'; ctx.textAlign='center';
        const dw2=ctx.measureText(dLabel).width+10;
        ctx.fillStyle='rgba(245,208,138,0.9)';
        ctx.beginPath(); if(ctx.roundRect)ctx.roundRect(midCx-dw2/2,midCy-22,dw2,18,4);else ctx.rect(midCx-dw2/2,midCy-22,dw2,18); ctx.fill();
        ctx.fillStyle='#1a1f2e';
        ctx.fillText(dLabel, midCx, midCy-8);
        ctx.restore();
      }

      const rs=rectSelRef.current;
      if (rs) {
        const rx=Math.min(rs.x1,rs.x2), ry=Math.min(rs.y1,rs.y2);
        const rw=Math.abs(rs.x2-rs.x1), rh=Math.abs(rs.y2-rs.y1);
        ctx.strokeStyle='#5b8af5'; ctx.lineWidth=1.5; ctx.setLineDash([5,3]);
        ctx.fillStyle='rgba(91,138,245,0.08)';
        ctx.fillRect(rx,ry,rw,rh);
        ctx.strokeRect(rx,ry,rw,rh);
        ctx.setLineDash([]);
      }

      const ppts = polyPtsRef.current, mp2 = mousePosRef.current;
      if (toolRef.current==='surface' && ppts.length>0) {
        if (mp2 && ppts.length>=1) {
          const lastPt=ppts[ppts.length-1];
          const {wx:mpwx,wy:mpwy}=toWorld(mp2.cx,mp2.cy);
          const segD=Math.sqrt((mpwx-lastPt.x)**2+(mpwy-lastPt.y)**2);
          if (segD>0.001) {
            const sLabel=segD>=1?`${segD.toFixed(3)} m`:`${(segD*100).toFixed(1)} cm`;
            ctx.save();
            ctx.font='bold 12px sans-serif'; ctx.textAlign='center';
            const sw=ctx.measureText(sLabel).width+10;
            ctx.fillStyle='rgba(80,200,120,0.85)';
            ctx.beginPath(); if(ctx.roundRect)ctx.roundRect(mp2.cx-sw/2+12,mp2.cy-32,sw,18,4);else ctx.rect(mp2.cx-sw/2+12,mp2.cy-32,sw,18); ctx.fill();
            ctx.fillStyle='#fff';
            ctx.fillText(sLabel,mp2.cx+12,mp2.cy-18);
            ctx.restore();
          }
        }
        ctx.save();
        ctx.strokeStyle=surfColorRef.current; ctx.lineWidth=2; ctx.setLineDash([4,3]);
        ctx.beginPath();
        const{cx:px0,cy:py0}=toC(ppts[0].x,ppts[0].y);
        ctx.moveTo(px0,py0);
        for(let i=1;i<ppts.length;i++){const{cx,cy}=toC(ppts[i].x,ppts[i].y);ctx.lineTo(cx,cy);}
        if(mp2) ctx.lineTo(mp2.cx,mp2.cy);
        ctx.stroke();
        ctx.setLineDash([]);
        ppts.forEach((p,i)=>{
          const{cx,cy}=toC(p.x,p.y);
          ctx.fillStyle=i===0?'#f5a623':surfColorRef.current;
          ctx.beginPath(); ctx.arc(cx,cy,i===0?6:4,0,Math.PI*2); ctx.fill();
          if(i===0&&ppts.length>=3){
            ctx.strokeStyle='#f5a623'; ctx.lineWidth=2;
            ctx.beginPath(); ctx.arc(cx,cy,10,0,Math.PI*2); ctx.stroke();
          }
        });
        if(ppts.length>=2){
          const r=parseInt(surfColorRef.current.slice(1,3),16);
          const g=parseInt(surfColorRef.current.slice(3,5),16);
          const b=parseInt(surfColorRef.current.slice(5,7),16);
          ctx.beginPath();
          ctx.moveTo(px0,py0);
          for(let i=1;i<ppts.length;i++){const{cx,cy}=toC(ppts[i].x,ppts[i].y);ctx.lineTo(cx,cy);}
          ctx.closePath();
          ctx.fillStyle=`rgba(${r},${g},${b},0.08)`;
          ctx.fill();
          const area=calcSurface(ppts);
          if(area>0.001&&mp2){
            const areaLabel=area>=1?`${area.toFixed(2)} m²`:`${(area*10000).toFixed(0)} cm²`;
            ctx.fillStyle=surfColorRef.current; ctx.font='bold 13px sans-serif'; ctx.textAlign='left';
            ctx.fillText(`≈ ${areaLabel}`, mp2.cx+12, mp2.cy-8);
          }
        }
        ctx.restore();
      }

      if (movingSelRef.current && mousePosRef.current) {
        ctx.fillStyle='rgba(91,138,245,0.7)';
        ctx.font='bold 11px sans-serif'; ctx.textAlign='center';
        ctx.fillText('⊹ Déplacement en cours — relâcher pour poser', W/2, 22);
      }

      if (orthoRef.current) {
        ctx.fillStyle='rgba(80,200,120,0.85)';
        ctx.font='bold 11px sans-serif';
        ctx.textAlign='left';
        ctx.fillText('ORTHO', 10, H-10);
      }
      if (snapRef.current) {
        ctx.fillStyle='rgba(91,138,245,0.85)';
        ctx.font='bold 11px sans-serif';
        ctx.textAlign='left';
        ctx.fillText('SNAP', orthoRef.current ? 70 : 10, H-10);
      }

    } catch(e) { console.error('Render error:',e); }
  }, []);

  // Coalesce les redraws : un seul render par frame, même si plusieurs
  // changements d'état React s'enchaînent (sélection, viewport, etc.)
  useEffect(() => {
    const rafId = requestAnimationFrame(() => render());
    return () => cancelAnimationFrame(rafId);
  });

  useEffect(() => {
    const handler = (e) => {
      if (e.target.tagName==='INPUT'||e.target.tagName==='TEXTAREA'||e.target.tagName==='SELECT') return;
      if (selReleveRef.current && e.key==='Escape') { setSelReleve(null); setMurSurligne(null); return; }
      if (selReleveRef.current?.type==='ouverture' && (e.key==='Delete'||e.key==='Backspace')) {
        e.preventDefault();
        const id = selReleveRef.current.id;
        modifierReleve(r => ({ ...r, ouvertures: (r.ouvertures || []).filter(o => o.id !== id) }));
        setSelReleve(null);
        return;
      }
      if ((e.ctrlKey||e.metaKey) && e.key==='z' && !e.shiftKey) { e.preventDefault(); undo(); }
      if (((e.ctrlKey||e.metaKey)&&e.key==='y')||((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key==='z')) { e.preventDefault(); redo(); }
      // Saisie clavier de la longueur pendant le tracé (ligne / doublage / cloison)
      if (!e.ctrlKey && !e.metaKey && (toolRef.current==='line'||WALL_TYPES[toolRef.current]) && lineStartRef.current) {
        if (/^[0-9]$/.test(e.key)) { setTypedLen(v=>v+e.key); return; }
        if (e.key==='.'||e.key===',') { setTypedLen(v=>v.includes('.')?v:v+'.'); return; }
        if (e.key==='Backspace' && typedLenRef.current) { e.preventDefault(); setTypedLen(v=>v.slice(0,-1)); return; }
        if (e.key==='Enter' && typedLenRef.current) { e.preventDefault(); commitTypedLen(); return; }
      }
      if (e.key==='Delete'||e.key==='Backspace') {
        if (selectedRef.current.size>0) {
          pushHistory(segmentsRef.current, symbolsRef.current, cotesRef.current);
          const ids=selectedRef.current;
          setSegments(s=>s.map(x=>ids.has(x.id)?{...x,deleted:true}:x));
          setSymbols(s=>s.map(x=>ids.has(x.id)?{...x,deleted:true}:x));
          setCotes(s=>s.map(x=>ids.has(x.id)?{...x,deleted:true}:x));
          setSurfaces(s=>s.map(x=>ids.has(x.id)?{...x,deleted:true}:x));
          setSelectedIds(new Set());
        }
      }
      if (e.key==='Escape') { setSelectedIds(new Set()); setLineStart(null); setMeasurePts([]); setMeasureDist(null); setRectSel(null); setPolyPoints([]); setGroupProps(null); setTypedLen(''); }
      if (e.key==='o'||e.key==='O') setOrthoMode(v=>!v);
      if (e.key==='r'||e.key==='R') setPlanRotation(v=>(v+15)%360);
      if ((e.ctrlKey||e.metaKey)&&e.key==='p') { e.preventDefault(); setPrintMode(v=>!v); }
      if (e.key==='R'&&e.shiftKey)  setPlanRotation(0);
      if (e.key==='s'||e.key==='S') setSnapEnabled(v=>!v);
      if ((e.ctrlKey||e.metaKey)&&e.key==='c') {
        e.preventDefault();
        if (selectedRef.current.size>0) {
          const ids=selectedRef.current;
          clipboardRef.current = {
            segments: segmentsRef.current.filter(s=>ids.has(s.id)&&!s.deleted),
            symbols:  symbolsRef.current.filter(s=>ids.has(s.id)&&!s.deleted),
            cotes:    cotesRef.current.filter(s=>ids.has(s.id)&&!s.deleted),
            surfaces: surfacesRef.current.filter(s=>ids.has(s.id)&&!s.deleted),
          };
        }
      }
      if ((e.ctrlKey||e.metaKey)&&e.key==='v') {
        e.preventDefault();
        const cb=clipboardRef.current;
        if (cb) {
          const offset=30/vpRef.current.scale;
          const newSegs  = cb.segments.map(s=>({...s,x1:s.x1+offset,y1:s.y1+offset,x2:s.x2+offset,y2:s.y2+offset,id:Date.now()+Math.random()}));
          const newSyms  = cb.symbols.map(s=>({...s,x:s.x+offset,y:s.y+offset,id:Date.now()+Math.random()}));
          const newCotes = cb.cotes.map(s=>({...s,x1:s.x1+offset,y1:s.y1+offset,x2:s.x2+offset,y2:s.y2+offset,id:Date.now()+Math.random()}));
          const newSurfs = cb.surfaces.map(s=>({...s,points:s.points.map(p=>({x:p.x+offset,y:p.y+offset})),id:Date.now()+Math.random()}));
          pushHistory(segmentsRef.current,symbolsRef.current,cotesRef.current);
          setSegments(s=>[...s,...newSegs]);
          setSymbols(s=>[...s,...newSyms]);
          setCotes(s=>[...s,...newCotes]);
          setSurfaces(s=>[...s,...newSurfs]);
          setSelectedIds(new Set([...newSegs,...newSyms,...newCotes,...newSurfs].map(x=>x.id)));
          clipboardRef.current = { segments:newSegs, symbols:newSyms, cotes:newCotes, surfaces:newSurfs };
        }
      }
      if ((e.ctrlKey||e.metaKey)&&e.key==='d') {
        e.preventDefault();
        if (selectedRef.current.size>0) {
          const offset=20/vpRef.current.scale;
          const ids=selectedRef.current;
          const newSegs  = segmentsRef.current.filter(s=>ids.has(s.id)&&!s.deleted).map(s=>({...s,x1:s.x1+offset,y1:s.y1+offset,x2:s.x2+offset,y2:s.y2+offset,id:Date.now()+Math.random()}));
          const newSyms  = symbolsRef.current.filter(s=>ids.has(s.id)&&!s.deleted).map(s=>({...s,x:s.x+offset,y:s.y+offset,id:Date.now()+Math.random()}));
          const newCotes = cotesRef.current.filter(s=>ids.has(s.id)&&!s.deleted).map(s=>({...s,x1:s.x1+offset,y1:s.y1+offset,x2:s.x2+offset,y2:s.y2+offset,id:Date.now()+Math.random()}));
          const newSurfs = surfacesRef.current.filter(s=>ids.has(s.id)&&!s.deleted).map(s=>({...s,points:s.points.map(p=>({x:p.x+offset,y:p.y+offset})),id:Date.now()+Math.random()}));
          pushHistory(segmentsRef.current,symbolsRef.current,cotesRef.current);
          setSegments(s=>[...s,...newSegs]);
          setSymbols(s=>[...s,...newSyms]);
          setCotes(s=>[...s,...newCotes]);
          setSurfaces(s=>[...s,...newSurfs]);
          setSelectedIds(new Set([...newSegs,...newSyms,...newCotes,...newSurfs].map(x=>x.id)));
        }
      }
      if (e.key==='a'&&(e.ctrlKey||e.metaKey)) {
        e.preventDefault();
        const allIds=new Set([
          ...segmentsRef.current.filter(s=>!s.deleted).map(s=>s.id),
          ...symbolsRef.current.filter(s=>!s.deleted).map(s=>s.id),
          ...cotesRef.current.filter(s=>!s.deleted).map(s=>s.id),
        ]);
        setSelectedIds(allIds);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const container = canvas.parentElement; if (!container) return;
    let rafId = null;
    const resize = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const w=container.clientWidth, h=container.clientHeight;
        if (w>0&&h>0&&(canvas.width!==w||canvas.height!==h)) {
          canvas.width=w; canvas.height=h; render();
        }
      });
    };
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();
    return () => { observer.disconnect(); if(rafId) cancelAnimationFrame(rafId); };
  }, []);

  const fitView = useCallback(() => {
    const canvas = canvasRef.current; if (!canvas) return;
    const segs  = segmentsRef.current.filter(s=>!s.deleted);
    const syms  = symbolsRef.current.filter(s=>!s.deleted);
    let bounds = getBounds(segs, syms);
    // Relevé iMapper : il fait partie du dessin à cadrer.
    const er = releveRef.current ? emprisesReleve(releveRef.current) : null;
    if (er) {
      const u = (segs.length||syms.length)
        ? { minX:Math.min(bounds.minX,er.minX), maxX:Math.max(bounds.maxX,er.maxX), minY:Math.min(bounds.minY,er.minY), maxY:Math.max(bounds.maxY,er.maxY) }
        : er;
      bounds = { ...u, w:u.maxX-u.minX, h:u.maxY-u.minY };
    }
    if (bounds.w===0&&bounds.h===0) return;
    const pad=0.1;
    const scaleX=canvas.width/(bounds.w*(1+pad*2));
    const scaleY=canvas.height/(bounds.h*(1+pad*2));
    const scale=Math.min(scaleX,scaleY);
    if (!isFinite(scale)||scale<=0) return;
    setVp({ x:bounds.minX-bounds.w*pad, y:bounds.minY-bounds.h*pad, scale });
  }, []);

  useEffect(() => { if (segments.length>0 || releve) fitView(); }, []);

  const dragRef    = useRef(null);
  const rectRef    = useRef(null);
  const midDragRef = useRef(null);

  const getEventPos = (e) => {
    const canvas=canvasRef.current;
    if (!canvas) return {cx:0,cy:0};
    const rect=canvas.getBoundingClientRect();
    const clientX=e.touches?e.touches[0].clientX:e.clientX;
    const clientY=e.touches?e.touches[0].clientY:e.clientY;
    return { cx:clientX-rect.left, cy:clientY-rect.top };
  };

  const onMouseDown = (e) => {
    if (!canvasRef.current) return;
    if (e.button===1) {
      e.preventDefault();
      const pos=getEventPos(e);
      const v=vpRef.current;
      midDragRef.current={startCx:pos.cx,startCy:pos.cy,startVx:v.x,startVy:v.y};
      return;
    }
    const pos=getEventPos(e);
    const {wx,wy}=toWorld(pos.cx,pos.cy);

    // Relevé : sélection d'une ouverture (et début du glissé) ou d'une pièce.
    if (tool==='releve' && releveRef.current) {
      const R = releveRef.current;
      const o = R.converti ? null : ouvertureSousPoint(R, [wx,wy], 10/vpRef.current.scale);
      if (o) {
        setSelReleve({ type:'ouverture', id:o.id }); setMurSurligne(null);
        dragOuvRef.current = { id:o.id, t:abscisseSurMur(R, o.piece, o.mur, [wx,wy]), t0:o.t0, pousse:false };
        return;
      }
      const piece = R.pieces.find(p => pointDansPolyReleve([wx,wy], p.polygone));
      setSelReleve(piece ? { type:'piece', id:piece.id } : null); setMurSurligne(null);
      return;
    }
    // Ouverture sur mur : 83 cm centrés sur le clic, « à vérifier ».
    if (tool==='ouverture' && releveRef.current) {
      const R = releveRef.current;
      const cp = coteLePlusProche(R, [wx,wy]);
      if (!cp || cp.distance > 25/vpRef.current.scale) return;
      const id = 'om' + Date.now();
      const n = nouvelleOuverture(R, cp.piece, cp.k, cp.t, { id });
      if (!n) return;
      modifierReleve(r => ({ ...r, ouvertures: [...(r.ouvertures || []), { ...n, code: prochainCode(r.ouvertures, n.type) }] }));
      setSelReleve({ type:'ouverture', id }); setTool('releve');
      return;
    }

    if (tool==='pan') {
      const v=vpRef.current;
      dragRef.current={startCx:pos.cx,startCy:pos.cy,startVx:v.x,startVy:v.y};

    } else if (tool==='select') {
      const hitThresh=10/vpRef.current.scale;
      let hitExisting=false;
      if (selectedRef.current.size>0) {
        const ids=selectedRef.current;
        for (const s of segmentsRef.current.filter(x=>!x.deleted&&ids.has(x.id))) {
          const dx=s.x2-s.x1,dy=s.y2-s.y1,len2=dx*dx+dy*dy;
          if(!len2) continue;
          const t=Math.max(0,Math.min(1,((wx-s.x1)*dx+(wy-s.y1)*dy)/len2));
          if(Math.sqrt((s.x1+t*dx-wx)**2+(s.y1+t*dy-wy)**2)<hitThresh){hitExisting=true;break;}
        }
        if(!hitExisting) for (const s of symbolsRef.current.filter(x=>!x.deleted&&ids.has(x.id))) {
          const isLeg = s.symType && s.symType.startsWith('legende_');
          const hr = isLeg ? Math.max(1.5,120/vpRef.current.scale) : Math.max(0.8,(12/vpRef.current.scale)*(s.size||1));
          if(Math.sqrt((wx-s.x)**2+(wy-s.y)**2)<hr){hitExisting=true;break;}
        }
        if(!hitExisting) for (const s of cotesRef.current.filter(x=>!x.deleted&&ids.has(x.id))) {
          const dx=s.x2-s.x1,dy=s.y2-s.y1,len2=dx*dx+dy*dy;
          if(!len2) continue;
          const t=Math.max(0,Math.min(1,((wx-s.x1)*dx+(wy-s.y1)*dy)/len2));
          if(Math.sqrt((s.x1+t*dx-wx)**2+(s.y1+t*dy-wy)**2)<hitThresh){hitExisting=true;break;}
        }
        if(!hitExisting) for (const s of surfacesRef.current.filter(x=>!x.deleted&&ids.has(x.id))) {
          const pts=s.points; let inside=false;
          for(let i=0,j=pts.length-1;i<pts.length;j=i++){
            if(((pts[i].y>wy)!=(pts[j].y>wy))&&(wx<(pts[j].x-pts[i].x)*(wy-pts[i].y)/(pts[j].y-pts[i].y)+pts[i].x)) inside=!inside;
          }
          if(inside){hitExisting=true;break;}
        }
      }
      let coteDragHit = null;
      if (selectedRef.current.size === 1) {
        const selId = [...selectedRef.current][0];
        const selCote = cotesRef.current.find(c=>c.id===selId&&!c.deleted);
        if (selCote) {
          const angle = Math.atan2(selCote.y2-selCote.y1, selCote.x2-selCote.x1);
          const perp = angle - Math.PI/2;
          const offset = (selCote.offset||0)+24;
          const midX = (selCote.x1+selCote.x2)/2 + Math.cos(perp)*offset;
          const midY = (selCote.y1+selCote.y2)/2 + Math.sin(perp)*offset;
          const hitR = 20/vpRef.current.scale;
          if (Math.sqrt((wx-midX)**2+(wy-midY)**2) < hitR) {
            coteDragHit = { id:selId, origOffset:selCote.offset||0,
              startWx:wx, startWy:wy,
              perpX:Math.cos(perp), perpY:Math.sin(perp) };
          }
        }
      }
      if (coteDragHit) {
        movingCoteRef.current = coteDragHit;
        return;
      }
      if (hitExisting) {
        movingSelRef.current = {
          startWx: wx, startWy: wy,
          origSegs:  segmentsRef.current.map(s=>({...s})),
          origSyms:  symbolsRef.current.map(s=>({...s})),
          origCotes: cotesRef.current.map(s=>({...s})),
          origSurfs: surfacesRef.current.map(s=>({...s,points:s.points?[...s.points.map(p=>({...p}))]:[]})),
        };
        return;
      }
      rectRef.current={ cx:pos.cx, cy:pos.cy, moved:false };
      let hit=null;
      for (const c of cotesRef.current.filter(x=>!x.deleted)) {
        const dx=c.x2-c.x1,dy=c.y2-c.y1,len2=dx*dx+dy*dy;
        if (!len2) continue;
        const t=Math.max(0,Math.min(1,((wx-c.x1)*dx+(wy-c.y1)*dy)/len2));
        const px=c.x1+t*dx-wx,py=c.y1+t*dy-wy;
        if (Math.sqrt(px*px+py*py)<hitThresh) { hit=c.id; break; }
      }
      if (!hit) for (const s of segmentsRef.current.filter(x=>!x.deleted)) {
        const dx=s.x2-s.x1,dy=s.y2-s.y1,len2=dx*dx+dy*dy;
        if (!len2) continue;
        const t=Math.max(0,Math.min(1,((wx-s.x1)*dx+(wy-s.y1)*dy)/len2));
        const px=s.x1+t*dx-wx,py=s.y1+t*dy-wy;
        if (Math.sqrt(px*px+py*py)<hitThresh) { hit=s.id; break; }
      }
      if (!hit) for (const sym of symbolsRef.current.filter(x=>!x.deleted)) {
        // Les légendes ont une grande boîte — on utilise une hitbox plus large
        const isLegend = sym.symType && sym.symType.startsWith('legende_');
        const hitR = isLegend
          ? Math.max(1.5, 120/vpRef.current.scale)  // ~120px écran → monde
          : Math.max(0.8, (12 / vpRef.current.scale) * (sym.size||1));
        const d = Math.sqrt((wx-sym.x)**2+(wy-sym.y)**2);
        if (d < hitR) { hit=sym.id; break; }
      }
      if (!hit) for (const surf of surfacesRef.current.filter(x=>!x.deleted)) {
        const pts=surf.points; let inside=false;
        for(let i=0,j=pts.length-1;i<pts.length;j=i++){
          if(((pts[i].y>wy)!=(pts[j].y>wy))&&(wx<(pts[j].x-pts[i].x)*(wy-pts[i].y)/(pts[j].y-pts[i].y)+pts[i].x))
            inside=!inside;
        }
        if(inside){hit=surf.id;break;}
      }
      if (hit) {
        setSelectedIds(prev => {
          const n=new Set(prev);
          if (e.shiftKey) { n.has(hit)?n.delete(hit):n.add(hit); }
          else { n.clear(); n.add(hit); }
          return n;
        });
        const hitSym = symbolsRef.current.find(s=>s.id===hit&&!s.deleted);
        if (hitSym) {
          setSymProps({id:hitSym.id,x:hitSym.x,y:hitSym.y,
            angle:hitSym.angle||0, size:hitSym.size||1,
            type:hitSym.type, text:hitSym.text||''});
          setGroupProps(null);
        } else {
          setSymProps(null);
          // Détecter si le segment appartient à un groupe bibliothèque
          const hitSeg = segmentsRef.current.find(s=>s.id===hit&&!s.deleted);
          if (hitSeg?.groupId) {
            // Sélectionner tout le groupe
            const grpIds = new Set(segmentsRef.current.filter(s=>s.groupId===hitSeg.groupId&&!s.deleted).map(s=>s.id));
            setSelectedIds(grpIds);
            setGroupProps({groupId:hitSeg.groupId, angle:0, name:''});
          } else {
            setGroupProps(null);
          }
        }
        rectRef.current=null;
      } else {
        setSymProps(null);
        setGroupProps(null);
      }

    } else if (tool==='delete') {
      const hitThresh=10/vpRef.current.scale;
      let bestSeg=null,bestSegT=0,bestId=null,bestDist=Infinity;
      segmentsRef.current.filter(s=>!s.deleted).forEach(s=>{
        const dx=s.x2-s.x1,dy=s.y2-s.y1,len2=dx*dx+dy*dy;
        if(!len2) return;
        const t=Math.max(0,Math.min(1,((wx-s.x1)*dx+(wy-s.y1)*dy)/len2));
        const px=s.x1+t*dx-wx,py=s.y1+t*dy-wy;
        const d=Math.sqrt(px*px+py*py);
        if(d<hitThresh&&d<bestDist){bestDist=d;bestSeg=s;bestSegT=t;bestId=null;}
      });
      cotesRef.current.filter(s=>!s.deleted).forEach(s=>{
        const dx=s.x2-s.x1,dy=s.y2-s.y1,len2=dx*dx+dy*dy;
        if(!len2) return;
        const t=Math.max(0,Math.min(1,((wx-s.x1)*dx+(wy-s.y1)*dy)/len2));
        const px=s.x1+t*dx-wx,py=s.y1+t*dy-wy;
        const d=Math.sqrt(px*px+py*py);
        if(d<hitThresh&&d<bestDist){bestDist=d;bestId=s.id;bestSeg=null;}
      });
      if(bestSeg){
        // Suppression partielle : on n'efface que le tronçon compris entre les
        // intersections avec les autres lignes (comme la gomme d'un logiciel CAO)
        const s=bestSeg;
        const cuts=[];
        segmentsRef.current.forEach(o=>{
          if(o.deleted||o.id===s.id) return;
          const t=segIntersectParam(s,o);
          if(t!=null) cuts.push(t);
        });
        let lo=0,hi=1;
        cuts.forEach(t=>{ if(t<=bestSegT&&t>lo)lo=t; if(t>=bestSegT&&t<hi)hi=t; });
        pushHistory(segmentsRef.current,symbolsRef.current,cotesRef.current);
        const segLen=Math.sqrt((s.x2-s.x1)**2+(s.y2-s.y1)**2);
        const mkPt=t=>({x:s.x1+(s.x2-s.x1)*t,y:s.y1+(s.y2-s.y1)*t});
        const newSegs=[[0,lo],[hi,1]]
          .filter(([a,b])=>(b-a)*segLen>0.002)
          .map(([a,b])=>{
            const pA=mkPt(a),pB=mkPt(b);
            return {...s,x1:pA.x,y1:pA.y,x2:pB.x,y2:pB.y,id:Date.now()+Math.random()};
          });
        setSegments(arr=>[...arr.map(x=>x.id===s.id?{...x,deleted:true}:x),...newSegs]);
        return;
      }
      if(!bestId){
        for(const sym of symbolsRef.current.filter(s=>!s.deleted)){
          const hitR=Math.max(0.8,(12/vpRef.current.scale)*(sym.size||1));
          if(Math.sqrt((wx-sym.x)**2+(wy-sym.y)**2)<hitR){bestId=sym.id;break;}
        }
      }
      if(!bestId){
        for(const surf of surfacesRef.current.filter(s=>!s.deleted)){
          const pts=surf.points; let inside=false;
          for(let i=0,j=pts.length-1;i<pts.length;j=i++){
            if(((pts[i].y>wy)!==(pts[j].y>wy))&&(wx<(pts[j].x-pts[i].x)*(wy-pts[i].y)/(pts[j].y-pts[i].y)+pts[i].x))
              inside=!inside;
          }
          if(inside){bestId=surf.id;break;}
        }
      }
      if(bestId){
        pushHistory(segmentsRef.current,symbolsRef.current,cotesRef.current);
        setCotes(s=>s.map(x=>x.id===bestId?{...x,deleted:true}:x));
        setSurfaces(s=>s.map(x=>x.id===bestId?{...x,deleted:true}:x));
        setSymbols(s=>s.map(x=>x.id===bestId?{...x,deleted:true}:x));
      }

    } else if (tool==='line') {
      let lx=wx,ly=wy;
      if (lineStartRef.current) {
        const o=applyOrtho(lineStartRef.current.x,lineStartRef.current.y,lx,ly);
        lx=o.wx; ly=o.wy;
      }
      const s=snapToPoint(lx,ly);
      lx=s.wx; ly=s.wy;
      if (!lineStartRef.current) {
        setLineStart({x:lx,y:ly});
      } else {
        const newSeg={x1:lineStartRef.current.x,y1:lineStartRef.current.y,x2:lx,y2:ly,
          color:lineColorRef.current,layer:'user',user:true,id:Date.now()+Math.random()};
        pushHistory(segments,symbols,cotes);
        setSegments(s=>[...s,newSeg]);
        setLineStart({x:lx,y:ly});
      }

    } else if (WALL_TYPES[tool]) {
      // Doublage / cloison : se trace comme une ligne (l'axe tracé = axe du mur)
      let lx=wx, ly=wy;
      if (lineStartRef.current) {
        const o=applyOrtho(lineStartRef.current.x,lineStartRef.current.y,lx,ly);
        lx=o.wx; ly=o.wy;
      }
      const s=snapToPoint(lx,ly);
      lx=s.wx; ly=s.wy;
      if (!lineStartRef.current) {
        setLineStart({x:lx,y:ly});
      } else {
        const def=WALL_TYPES[tool];
        const raw=buildWallSegments(lineStartRef.current,{x:lx,y:ly},def);
        if (raw.length) {
          const groupId='grp_'+Date.now();
          const newSegs=raw.map(sg=>({
            ...sg,color:lineColorRef.current,layer:'wall',user:true,
            id:Date.now()+Math.random(),groupId,
          }));
          pushHistory(segments,symbols,cotes);
          setSegments(s2=>[...s2,...newSegs]);
        }
        setLineStart({x:lx,y:ly});
      }

    } else if (tool==='cote') {
      const s=snapToPoint(wx,wy);
      if (measurePtsRef.current.length===0) {
        setMeasurePts([{x:s.wx,y:s.wy}]);
        setMeasureDist(null);
      } else {
        const es=snapToPoint(wx,wy);
        const newCote={x1:measurePtsRef.current[0].x,y1:measurePtsRef.current[0].y,
          x2:es.wx,y2:es.wy,id:Date.now()+Math.random()};
        pushHistory(segments,symbols,cotes);
        setCotes(c=>[...c,newCote]);
        setMeasurePts([]);
        setMeasureDist(null);
      }

    } else if (tool==='door' || tool==='window') {
      // Raccourci barre d'outils = même schéma que la bibliothèque, à l'échelle réelle
      const lib = DXF_LIBRARY.find(x => x.id === (tool==='door' ? 'porte_90_g' : 'fenetre_std'));
      const allX=lib.segments.flatMap(s=>[s.x1,s.x2]);
      const allY=lib.segments.flatMap(s=>[s.y1,s.y2]);
      const offX=wx-(Math.min(...allX)+Math.max(...allX))/2;
      const offY=wy-(Math.min(...allY)+Math.max(...allY))/2;
      const groupId='grp_'+Date.now();
      const newSegs=lib.segments.map(s=>({
        x1:s.x1+offX,y1:s.y1+offY,x2:s.x2+offX,y2:s.y2+offY,
        color:'#e8eaf0',layer:'library',user:true,
        id:Date.now()+Math.random(), groupId,
      }));
      pushHistory(segments,symbols,cotes);
      setSegments(s=>[...s,...newSegs]);
      setSelectedIds(new Set(newSegs.map(s=>s.id)));
      setGroupProps({groupId, angle:0, name:lib.name});

    } else if (['stair','wc'].includes(tool)) {
      pushHistory(segments,symbols,cotes);
      setSymbols(s=>[...s,{x:wx,y:wy,type:tool,angle:0,id:Date.now()+Math.random()}]);

    } else if (tool==='text') {
      const txt=prompt('Texte à afficher sur le plan :');
      if (txt?.trim()) {
        pushHistory(segments,symbols,cotes);
        setSymbols(s=>[...s,{x:wx,y:wy,type:'text',text:txt.trim(),id:Date.now()+Math.random()}]);
      }

    } else if (tool==='surface') {
      const s=snapToPoint(wx,wy);
      const cur=polyPtsRef.current;
      if(cur.length>=3){
        const first=cur[0];
        const dx=first.x-s.wx, dy=first.y-s.wy;
        const distClose=Math.sqrt(dx*dx+dy*dy);
        const closeThresh=12/vpRef.current.scale;
        if(distClose<closeThresh){
          pushHistory(segments,symbols,cotes);
          setSurfaces(prev=>[...prev,{
            id:Date.now()+Math.random(),
            points:[...cur],
            color:surfColorRef.current,
            alpha:0.15,
          }]);
          setPolyPoints([]);
          return;
        }
      }
      setPolyPoints(prev=>[...prev,{x:s.wx,y:s.wy}]);
    }
  };

  const onMouseMove = (e) => {
    const pos=getEventPos(e);
    setMousePos(pos);

    const midDrag=midDragRef.current;
    if (midDrag) {
      const scale=vpRef.current.scale;
      const rot=planRotRef.current*Math.PI/180;
      const cosR=Math.cos(-rot), sinR=Math.sin(-rot);
      const rawDx=(pos.cx-midDrag.startCx)/scale;
      const rawDy=(pos.cy-midDrag.startCy)/scale;
      const dx=rawDx*cosR-rawDy*sinR;
      const dy=rawDx*sinR+rawDy*cosR;
      setVp(v=>({...v,x:midDrag.startVx-dx,y:midDrag.startVy-dy}));
      return;
    }
    // Glissé d'une ouverture le long de son mur (largeur inchangée).
    const dOuv = dragOuvRef.current;
    if (dOuv && releveRef.current) {
      const {wx:mwx, wy:mwy} = toWorld(pos.cx, pos.cy);
      const R = releveRef.current;
      const o = (R.ouvertures || []).find(x => x.id === dOuv.id);
      const t = o && abscisseSurMur(R, o.piece, o.mur, [mwx, mwy]);
      if (o && t != null && dOuv.t != null) {
        if (!dOuv.pousse) {
          if (Math.abs(t - dOuv.t) * vpRef.current.scale < 3) return;   // simple clic, pas un glissé
          pushHistory(segmentsRef.current, symbolsRef.current, cotesRef.current);
          dOuv.pousse = true;
        }
        setReleve(r => ({ ...r, ouvertures: r.ouvertures.map(x => x.id === dOuv.id ? glisserOuverture(r, x, dOuv.t0 + (t - dOuv.t)) : x) }));
      }
      return;
    }
    const drag=dragRef.current;
    if (drag && toolRef.current==='pan') {
      const scale=vpRef.current.scale;
      const rot=planRotRef.current*Math.PI/180;
      const cosR=Math.cos(-rot), sinR=Math.sin(-rot);
      const rawDx=(pos.cx-drag.startCx)/scale;
      const rawDy=(pos.cy-drag.startCy)/scale;
      const dx=rawDx*cosR-rawDy*sinR;
      const dy=rawDx*sinR+rawDy*cosR;
      setVp(v=>({...v,x:drag.startVx-dx,y:drag.startVy-dy}));
      return;
    }
    const mc = movingCoteRef.current;
    if (mc) {
      const {wx:cwx, wy:cwy} = toWorld(pos.cx, pos.cy);
      const dx = cwx - mc.startWx, dy = cwy - mc.startWy;
      const proj = dx*mc.perpX + dy*mc.perpY;
      const newOffset = mc.origOffset + proj;
      setCotes(arr => arr.map(c => c.id===mc.id ? {...c, offset:newOffset} : c));
      return;
    }
    const mv = movingSelRef.current;
    if (mv) {
      const {wx:cwx, wy:cwy} = toWorld(pos.cx, pos.cy);
      const ddx = cwx - mv.startWx;
      const ddy = cwy - mv.startWy;
      const ids = selectedRef.current;
      setSegments(mv.origSegs.map(s=>ids.has(s.id)&&!s.deleted
        ?{...s,x1:s.x1+ddx,y1:s.y1+ddy,x2:s.x2+ddx,y2:s.y2+ddy}:s));
      setSymbols(mv.origSyms.map(s=>ids.has(s.id)&&!s.deleted
        ?{...s,x:s.x+ddx,y:s.y+ddy}:s));
      setCotes(mv.origCotes.map(s=>ids.has(s.id)&&!s.deleted
        ?{...s,x1:s.x1+ddx,y1:s.y1+ddy,x2:s.x2+ddx,y2:s.y2+ddy}:s));
      setSurfaces(mv.origSurfs.map(s=>ids.has(s.id)&&!s.deleted
        ?{...s,points:s.points.map(p=>({x:p.x+ddx,y:p.y+ddy}))}:s));
      return;
    }
    if (rectRef.current && toolRef.current==='select') {
      rectRef.current.moved=true;
      setRectSel({x1:rectRef.current.cx,y1:rectRef.current.cy,x2:pos.cx,y2:pos.cy});
    }
  };

  const onMouseUp = (e) => {
    midDragRef.current=null;
    dragRef.current=null;
    if (dragOuvRef.current) { dragOuvRef.current = null; return; }
    if (movingCoteRef.current) {
      movingCoteRef.current = null;
      return;
    }
    if (movingSelRef.current) {
      const mv = movingSelRef.current;
      historyRef.current = [...historyRef.current.slice(-29), {
        segments: mv.origSegs, symbols: mv.origSyms,
        cotes: mv.origCotes, surfaces: mv.origSurfs,
      }];
      futureRef.current = [];
      setHistoryLen(historyRef.current.length);
      setFutureLen(0);
      movingSelRef.current = null;
      return;
    }
    const rs=rectSelRef.current;
    if (rectRef.current?.moved && rs) {
      const vp=vpRef.current;
      const rx1=Math.min(rs.x1,rs.x2)/vp.scale+vp.x;
      const rx2=Math.max(rs.x1,rs.x2)/vp.scale+vp.x;
      const ry1=Math.min(rs.y1,rs.y2)/vp.scale+vp.y;
      const ry2=Math.max(rs.y1,rs.y2)/vp.scale+vp.y;
      const inRect=(x,y)=>x>=rx1&&x<=rx2&&y>=ry1&&y<=ry2;
      const ids=new Set();
      segmentsRef.current.filter(s=>!s.deleted).forEach(s=>{
        if(inRect(s.x1,s.y1)&&inRect(s.x2,s.y2)) ids.add(s.id);
      });
      cotesRef.current.filter(s=>!s.deleted).forEach(s=>{
        if(inRect(s.x1,s.y1)&&inRect(s.x2,s.y2)) ids.add(s.id);
      });
      symbolsRef.current.filter(s=>!s.deleted).forEach(s=>{
        if(inRect(s.x,s.y)) ids.add(s.id);
      });
      surfacesRef.current.filter(s=>!s.deleted).forEach(s=>{
        if(s.points.every(p=>inRect(p.x,p.y))) ids.add(s.id);
      });
      if (e.shiftKey) setSelectedIds(prev=>{const n=new Set([...prev,...ids]);return n;});
      else setSelectedIds(ids);
    }
    rectRef.current=null;
    setRectSel(null);
  };

  const onMouseLeave = () => {
    dragRef.current=null; midDragRef.current=null; dragOuvRef.current=null;
    movingCoteRef.current=null;
    if (movingSelRef.current) {
      const mv = movingSelRef.current;
      setSegments(mv.origSegs);
      setSymbols(mv.origSyms);
      setCotes(mv.origCotes);
      setSurfaces(mv.origSurfs);
      movingSelRef.current = null;
    }
  };

  const onWheel = (e) => {
    e.preventDefault();
    const pos=getEventPos(e);
    const {wx,wy}=toWorld(pos.cx,pos.cy);
    const factor=e.deltaY<0?1.15:0.87;
    setVp(v=>{
      const ns=Math.max(0.01,Math.min(1000,v.scale*factor));
      const rot=planRotRef.current*Math.PI/180;
      const canvas=canvasRef.current;
      const cx0=canvas?canvas.width/2:400, cy0=canvas?canvas.height/2:300;
      const pdx=pos.cx-cx0, pdy=pos.cy-cy0;
      const cosNR=Math.cos(-rot), sinNR=Math.sin(-rot);
      const unrotX=cx0+pdx*cosNR-pdy*sinNR;
      const unrotY=cy0+pdx*sinNR+pdy*cosNR;
      return {scale:ns, x:wx-unrotX/ns, y:wy-unrotY/ns};
    });
  };

  const importDXF = (e) => {
    const file=e.target.files[0]; if(!file) return;
    const reader=new FileReader();
    reader.onload=(ev)=>{
      const {points,segments:segs}=parseDXF(ev.target.result);
      let finalSegs=segs;
      if(segs.length===0&&points.length>0) finalSegs=autoConnect(points,threshold);
      pushHistory(segments,symbols,cotes);
      setSegments(finalSegs); setSymbols([]); setCotes([]);
      setTimeout(fitView,50);
    };
    reader.readAsText(file,'utf-8');
    e.target.value='';
  };

  const [showImportModal, setShowImportModal] = useState(false);
  const [importablePlans, setImportablePlans] = useState([]);
  const [importLoading, setImportLoading] = useState(false);

  const openImportModal = async () => {
    setImportLoading(true);
    const {data} = await supabase.from('plans').select('id,name,thumbnail,updated_at').order('updated_at',{ascending:false});
    setImportablePlans((data||[]).filter(p=>p.id!==plan.id));
    setImportLoading(false);
    setShowImportModal(true);
  };

  const importFromPlan = (srcPlan) => {
    const d = srcPlan.data||{};
    const reId = arr => (arr||[]).map(x=>({...x, id:Date.now()+Math.random(),
      ...(x.points?{points:x.points.map(p=>({...p}))}:{})}));
    const newSegs  = reId(d.segments);
    const newSyms  = reId(d.symbols);
    const newCotes = reId(d.cotes);
    const newSurfs = reId(d.surfaces);
    pushHistory(segmentsRef.current, symbolsRef.current, cotesRef.current);
    setSegments(s=>[...s,...newSegs]);
    setSymbols(s=>[...s,...newSyms]);
    setCotes(s=>[...s,...newCotes]);
    setSurfaces(s=>[...s,...newSurfs]);
    setSelectedIds(new Set([...newSegs,...newSyms,...newCotes,...newSurfs].map(x=>x.id)));
    setShowImportModal(false);
    setTimeout(fitView, 50);
  };

  // ── Import d'un relevé iMapper (DXF + PDF « pour les devis ») ──────────────
  // Lecture et calcul dans le navigateur (releveImapperImport.js) : le plan
  // s'affiche tout de suite, puis photos et fichiers d'origine partent en
  // arrière-plan vers le stockage PRIVÉ ; seuls les chemins sont enregistrés.
  const [showReleve, setShowReleve]       = useState(false);
  const [releveLecture, setReleveLecture] = useState(null);   // { etat:'lecture'|'erreur', message }
  const [envoiReleve, setEnvoiReleve]     = useState(null);   // { fait, total, echecs, raison }
  const [showMetres, setShowMetres]       = useState(false);
  const envoiEnCoursRef = useRef(false);
  // Fichiers déjà lus (un PDF groupé peut peser 40 Mo) : gardés le temps de
  // choisir la version du plan quand le DXF en contient plusieurs.
  const sourcesReleveRef = useRef(null);
  const [choixVersions, setChoixVersions] = useState(null);

  const importerReleve = async (fichiers) => {
    if (!fichiers || !fichiers.length || releveLecture?.etat === 'lecture') return;
    if (envoiEnCoursRef.current) { alert("Un envoi de photos est encore en cours : attendez qu'il se termine."); return; }
    if (releveRef.current && !window.confirm("Ce plan contient déjà un relevé iMapper. Le remplacer par celui-ci ?")) return;
    setReleveLecture({ etat:'lecture' });
    setChoixVersions(null);
    sourcesReleveRef.current = null;
    try {
      // pdf.js n'est chargé qu'au premier import de relevé (bibliothèque lourde).
      const mod = await import('./releveImapperImport');
      const sources = await mod.lireSourcesReleve(fichiers);
      if (!sources.ok) { setReleveLecture({ etat:'erreur', message:sources.erreur }); return; }
      sourcesReleveRef.current = { mod, sources };
    } catch (e) {
      console.error('import relevé iMapper:', e);
      setReleveLecture({ etat:'erreur', message:`Lecture impossible : ${e.message}` });
      return;
    }
    await poursuivreImportReleve(null);
  };

  // Assemble le relevé (avec la version choisie s'il y en a plusieurs), l'affiche,
  // puis envoie photos et fichiers d'origine en arrière-plan.
  const poursuivreImportReleve = async (version) => {
    const lu = sourcesReleveRef.current;
    if (!lu) return;
    const { envoyerFichiersReleve, prefixeReleve } = lu.mod;
    const res = lu.mod.construireReleve(lu.sources, { maintenant: new Date().toISOString(), version });
    if (res.choix === 'version') { setChoixVersions(res.versions); setReleveLecture(null); return; }
    if (!res.ok) { setReleveLecture({ etat:'erreur', message:res.erreur }); return; }
    sourcesReleveRef.current = null;
    setChoixVersions(null);
    setSelReleve(null); setMurSurligne(null);

    pushHistory(segmentsRef.current, symbolsRef.current, cotesRef.current);
    // Le plan arrive en ÉLÉMENTS DE L'ÉDITEUR (décision du 18/10/2026) ; le
    // relevé reste attaché comme référence (photos, métrés, IA, dossier).
    ajouterElementsReleve(res.releve);
    setReleve({ ...res.releve, converti: { le: new Date().toISOString() } });
    setLayers(l => ({ ...l, releve:false }));
    setReleveLecture(null);
    setShowReleve(false);
    setShowMetres(true);
    setTimeout(fitView, 50);

    const total = res.photos.length + res.originaux.length;
    envoiEnCoursRef.current = true;
    setEnvoiReleve({ fait:0, total, echecs:0 });
    const r = await envoyerFichiersReleve({
      photos: res.photos, originaux: res.originaux, prefixe: prefixeReleve(plan),
      onProgres: (fait) => setEnvoiReleve(e => ({ ...(e||{}), fait })),
    });
    envoiEnCoursRef.current = false;
    // On ne complète QUE le relevé importé ici (il a pu être annulé entre-temps),
    // y compris dans l'historique pour qu'annuler/rétablir garde les chemins.
    const meme = (x) => x && x.source?.importe_le === res.releve.source.importe_le;
    const patch = (x) => (meme(x) ? appliquerCheminsPhotos(x, r.chemins, r.fichiers) : x);
    historyRef.current = historyRef.current.map(h => ('releve' in h ? { ...h, releve: patch(h.releve) } : h));
    futureRef.current  = futureRef.current.map(h => ('releve' in h ? { ...h, releve: patch(h.releve) } : h));
    setReleve(cur => patch(cur));
    setEnvoiReleve(r.echecs.length ? { fait:total, total, echecs:r.echecs.length, raison:r.raison } : null);
  };

  // Éléments de l'éditeur tirés du relevé (traits, zones, textes, cotes),
  // ajoutés au dessin existant.
  const ajouterElementsReleve = (R) => {
    const el = convertirEnElementsEditeur(R, { nouvelId: () => Date.now() + Math.random() });
    setSegments(s => [...s, ...el.segments]);
    setSymbols(s => [...s, ...el.symbols]);
    setSurfaces(s => [...s, ...el.surfaces]);
    setCotes(c => [...c, ...el.cotes]);
    return el.bilan;
  };
  // Relevé importé avant le 18/10 : conversion à la demande (annulable).
  const convertirRelevePlan = () => {
    const R0 = releveRef.current;
    if (!R0 || R0.converti) return;
    if (!window.confirm("Convertir le relevé en plan éditable ?\n\nMurs, portes, fenêtres, pièces et cotes deviennent des éléments du plan, modifiables avec les outils habituels. "
      + "Le relevé reste attaché comme référence (photos, métrés, points à valider, IA, dossier PDF) : modifier le dessin ne change pas ses métrés.")) return;
    const R = R0.ouvertures === null ? { ...R0, ouvertures: detecterOuvertures(R0) } : R0;
    pushHistory(segmentsRef.current, symbolsRef.current, cotesRef.current);
    ajouterElementsReleve(R);
    setReleve({ ...R, converti: { le: new Date().toISOString() } });
    setLayers(l => ({ ...l, releve:false }));
    setSelReleve(null);
  };

  // Toute modification du relevé passe ici : historique (annuler / rétablir),
  // puis nouvel état — les métrés se recalculent à l'affichage.
  const modifierReleve = (fn) => {
    if (!releveRef.current) return;
    pushHistory(segmentsRef.current, symbolsRef.current, cotesRef.current);
    setReleve(r => (r ? fn(r) : r));
  };
  // Centre la vue sur une pièce ou une ouverture (échelle inchangée).
  const centrerSurReleve = (cible) => {
    const R = releveRef.current, canvas = canvasRef.current;
    if (!R || !cible || !canvas) return;
    let pts = [];
    if (cible.type === 'piece') pts = R.pieces.find(p => p.id === cible.id)?.polygone || [];
    else {
      const o = (R.ouvertures || []).find(x => x.id === cible.id);
      const g = o && geometrieOuverture(R, o);
      if (g) pts = [g.p0, g.p1];
    }
    if (!pts.length) return;
    const cx = pts.reduce((t, q) => t + q[0], 0) / pts.length, cy = pts.reduce((t, q) => t + q[1], 0) / pts.length;
    setVp(v => ({ ...v, x: cx - canvas.width / 2 / v.scale, y: cy - canvas.height / 2 / v.scale }));
  };
  const onPointAValider = (point, action) => {
    if (action === 'corriger') { if (point.cible) { setSelReleve(point.cible); setMurSurligne(null); centrerSurReleve(point.cible); } return; }
    if (action === 'detecter') { modifierReleve(r => ({ ...r, ouvertures: detecterOuvertures(r) })); return; }
    modifierReleve(r => traiterPointAValider(r, point, action));
  };

  // ── Analyse des photos par l'IA (lot 3) ───────────────────────────────────
  // Trois pièces à la fois ; chaque réponse s'intègre dès qu'elle arrive (le
  // plan s'affiche d'abord, statuts et observations se complètent ensuite).
  // Plafond par relevé (2,50 €, décision du 15/10/2026) : on ne lance pas une
  // pièce qui risquerait de le dépasser, d'après les coûts réellement renvoyés.
  // Un seul point d'historique : Ctrl+Z annule toute l'analyse.
  const [analyseIA, setAnalyseIA] = useState(null);
  const analyseEnCoursRef = useRef(false);
  const lancerAnalyseIA = async (pieceIds) => {
    const R0 = releveRef.current;
    if (analyseEnCoursRef.current || !R0) return;
    const cibles = (pieceIds || piecesAnalysables(R0).map(p => p.id))
      .filter(id => piecesAnalysables(R0).some(p => p.id === id));
    const f2 = (n) => (Number(n) || 0).toFixed(2).replace('.', ',');
    if (!cibles.length) { alert("Aucune photo de ces pièces n'est rangée dans le stockage : rien à analyser."); return; }
    const budget = budgetIARestant(R0);
    if (budget < ESTIMATION_IA_PIECE_EUR) {
      alert(`Plafond de ${f2(PLAFOND_IA_RELEVE_EUR)} € d'analyse IA atteint pour ce relevé (${f2(R0.ia_cout_total)} € consommés).`);
      return;
    }
    if (!window.confirm(`Analyser les photos de ${cibles.length} pièce${cibles.length > 1 ? 's' : ''} par l'IA ?\n\n`
      + `Coût estimé : ≈ ${f2(cibles.length * ESTIMATION_IA_PIECE_EUR)} € (plafond ${f2(PLAFOND_IA_RELEVE_EUR)} € par relevé, ${f2(budget)} € restants).\n`
      + `Les résultats sont des propositions : l'IA ne mesure rien, tout reste à valider.`)) return;
    analyseEnCoursRef.current = true;
    pushHistory(segmentsRef.current, symbolsRef.current, cotesRef.current);
    const mod = await import('./releveAnalyseIA');
    const prefixe = mod.prefixeReleve(plan);
    const file = [...cibles];
    let fait = 0, cout = 0, echecs = 0, arrete = null, enCours = 0;
    const depart = Number(R0.ia_cout_total) || 0;
    setAnalyseIA({ fait, total: cibles.length, cout });
    const travail = async () => {
      while (file.length && !arrete) {
        if (depart + cout + (enCours + 1) * ESTIMATION_IA_PIECE_EUR > PLAFOND_IA_RELEVE_EUR) {
          arrete = `plafond de ${f2(PLAFOND_IA_RELEVE_EUR)} € par relevé`; break;
        }
        const pieceId = file.shift();
        enCours++;
        const date = new Date().toISOString();
        try {
          const piece = releveRef.current.pieces.find(p => p.id === pieceId);
          const chemins = await mod.preparerPhotosIA(piece, prefixe);
          const ctx = contexteAnalysePhotos(appliquerCheminsIA(releveRef.current, chemins), pieceId);
          const rep = await mod.analyserPiece(
            { plan_id: plan.id, piece: ctx },
            { chantier_id: plan.chantier_id || null, branche: 'renovation', entite_type: 'plan', entite_id: plan.id },
          );
          cout += Number(rep.cout_eur) || 0;
          setReleve(r => r && integrerAnalysePhotos(appliquerCheminsIA(r, chemins), pieceId, rep.resultat,
            { job_id: rep.job_id, cout_eur: rep.cout_eur, date }));
        } catch (e) {
          echecs++;
          setReleve(r => r && noterEchecAnalyse(r, pieceId, e.message, { date }));
          if (['quota_depasse', 'credit_ia_epuise', 'non_authentifie', 'non_autorise'].includes(e.code)
            || /coupe-circuit/.test(e.message)) arrete = e.message;
        }
        enCours--;
        fait++;
        setAnalyseIA(a => ({ ...(a || {}), fait, cout }));
      }
    };
    await Promise.all([travail(), travail(), travail()]);
    analyseEnCoursRef.current = false;
    setAnalyseIA({ fait, total: cibles.length, cout, fini: true, echecs, arrete });
  };

  // ── Dossier PDF du relevé (lot 4) ──────────────────────────────────────────
  // La fenêtre s'ouvre tout de suite (dans le geste du clic), puis se remplit
  // une fois obtenus les liens temporaires (URL signées) des photos privées.
  const imprimerDossierReleve = async () => {
    const R = releveRef.current;
    if (!R) return;
    // Ouverte AVANT tout await : après, le navigateur la bloquerait.
    const w = window.open('', '_blank', 'width=1200,height=850');
    if (!w) { alert("La fenêtre d'impression a été bloquée. Autorisez les fenêtres pour ce site."); return; }
    w.document.write('<p style="font-family:Arial,sans-serif;padding:24px;font-size:15px;">Préparation du dossier du relevé…</p>');
    const mod = await import('./releveDossierPdf');
    const chemins = [...new Set(R.pieces.flatMap(p => (p.photos || []).map(ph => ph.chemin).filter(Boolean)))];
    const paires = await Promise.all(chemins.map(async c => [c, await urlDocumentChantier(c, 1800)]));
    const chantier = chantiers?.find(c => c.id === plan.chantier_id);
    const html = mod.construireDossierReleveHTML({
      data: {
        segments: segmentsRef.current, symbols: symbolsRef.current,
        cotes: cotesRef.current, surfaces: surfacesRef.current,
        planRotation: planRotRef.current, releve: R,
      },
      nom: plan.name || 'Plan', chantier: chantier?.nom || '',
      urlsPhotos: Object.fromEntries(paires.filter(([, u]) => u)),
    });
    mod.remplirFenetreDossier(w, html, `${plan.name || 'Plan'} - relevé de l'existant`);
  };

  const quitterEditeur = () => {
    if (analyseEnCoursRef.current && !window.confirm("L'analyse des photos par l'IA est en cours : les pièces pas encore traitées ne le seront pas. Quitter quand même ?")) return;
    if (envoiEnCoursRef.current && !window.confirm("Des photos du relevé sont en cours d'envoi. Si vous quittez maintenant, celles qui ne sont pas parties ne seront pas rattachées au plan. Quitter quand même ?")) return;
    onClose();
  };

  // ── Sauvegarde (manuelle + automatique) ─────────────────────────────────────
  const saveTimerRef  = useRef(null);
  const dirtyRef      = useRef(false);
  const savingRef     = useRef(false);
  const firstRunRef   = useRef(true);
  const [lastSaved, setLastSaved] = useState(null);

  const doSave = useCallback(async () => {
    if (savingRef.current) return; // un save en cours reprendra via dirtyRef
    savingRef.current = true;
    setSaving(true);
    try {
      do {
        dirtyRef.current = false;
        const canvas = canvasRef.current;
        const thumb = canvas ? canvas.toDataURL('image/png',0.3) : (plan.thumbnail || '');
        const data = {
          segments: segmentsRef.current, symbols: symbolsRef.current,
          cotes: cotesRef.current, surfaces: surfacesRef.current,
          viewport: vpRef.current, threshold: thresholdRef.current,
          planRotation: planRotRef.current, bgLight: bgLightRef.current,
          // Relevé iMapper : la sauvegarde réécrit tout `data`, il doit donc y
          // figurer — sinon il serait effacé au premier enregistrement.
          ...(releveRef.current ? { releve: releveRef.current } : {}),
        };
        await supabase.from('plans').update({data,thumbnail:thumb,updated_at:new Date().toISOString()}).eq('id',plan.id);
        onSaveRef.current({...plan,data,thumbnail:thumb});
        setLastSaved(new Date());
      } while (dirtyRef.current); // des modifs sont arrivées pendant le save
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [plan]);

  const handleSave = () => {
    clearTimeout(saveTimerRef.current);
    doSave();
  };

  // Sauvegarde automatique : 2 s après la dernière modification du dessin
  useEffect(() => {
    if (firstRunRef.current) { firstRunRef.current = false; return; }
    dirtyRef.current = true;
    clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(doSave, 2000);
    return () => clearTimeout(saveTimerRef.current);
  }, [segments, symbols, cotes, surfaces, releve, planRotation, threshold, bgLight, doSave]);

  // À la fermeture de l'éditeur : on sauvegarde ce qui reste en attente
  useEffect(() => () => {
    if (dirtyRef.current) doSave();
  }, [doSave]);

  const exportPNG = (forPrint=false) => {
    const canvas=canvasRef.current; if(!canvas) return;
    if (forPrint) {
      printModeRef.current=true; render();
      setTimeout(()=>{
        const a=document.createElement('a');
        a.href=canvas.toDataURL('image/png');
        a.download=(plan.name||'plan')+'-impression.png';
        a.click();
        printModeRef.current=false; render();
      },50);
    } else {
      const a=document.createElement('a');
      a.href=canvas.toDataURL('image/png');
      a.download=(plan.name||'plan')+'.png';
      a.click();
    }
  };

  // ── PDF A4 paysage — planche vectorielle à l'échelle (planPdf.js) ──────────
  // Le dessin n'est plus une capture du canvas : il est rejoué dans un
  // enregistreur SVG, cadré à une échelle normalisée (1:50, 1:100…), encadré,
  // légendé et signé par un cartouche — une planche exploitable sur chantier.
  const exportPDF = () => {
    const vivants = (arr) => arr.filter(x => !x.deleted).length;
    if (!vivants(segmentsRef.current) && !vivants(symbolsRef.current)
        && !vivants(cotesRef.current) && !vivants(surfacesRef.current) && !releveRef.current) {
      alert("Ce plan est vide : rien à imprimer.");
      return;
    }
    const chantier = chantiers?.find(c => c.id === plan.chantier_id);
    imprimerPlanA4({
      data: {
        segments: segmentsRef.current, symbols: symbolsRef.current,
        cotes: cotesRef.current, surfaces: surfacesRef.current,
        planRotation: planRotRef.current,
        ...(releveRef.current ? { releve: releveRef.current } : {}),
      },
      nom: plan.name || 'Plan',
      chantier: chantier?.nom || '',
      logoUrl: `${window.location.origin}${LOGO_RENO_H}`,
      calques: layersRef.current,
      coteFont: coteFontRef.current,
      avecLegende: legendePdf,
    });
  };

  const segCount=segments.filter(s=>!s.deleted).length;
  const symCount=symbols.filter(s=>!s.deleted).length;
  const coteCount=cotes.filter(c=>!c.deleted).length;
  const surfCount=surfaces.filter(s=>!s.deleted).length;
  const selCount=selectedIds.size;

  const TOOLS = [
    {id:'pan',    icon:'✋', label:'Déplacer (clic molette fonctionne dans tous les modes)'},
    {id:'select', icon:'⬚',  label:'Sélectionner / Transformer (clic simple, glisser = rectangle, Shift = ajouter)'},
    {id:'delete', icon:'✕',  label:'Supprimer au clic (clic molette pour se déplacer)'},
    {id:'line',   icon:'╱',  label:'Tracer une ligne (double-clic pour terminer, O = ortho, S = snap)'},
    {id:'wall_d120', text:'D120', label:'Doublage 120 mm (isolant + BA13) — se trace comme une ligne, taper la longueur au clavier + Entrée'},
    {id:'wall_d160', text:'D160', label:'Doublage 160 mm (isolant + BA13) — se trace comme une ligne'},
    {id:'wall_c70',  text:'C70',  label:'Cloison 70 mm (BA13 des 2 côtés + isolant) — se trace comme une ligne'},
    {id:'wall_c45',  text:'C45',  label:'Cloison 45 mm (BA13 des 2 côtés + isolant) — se trace comme une ligne'},
    {id:'cote',   icon:'↔',  label:'Ajouter une cote'},
    {id:'door',   icon:'🚪', label:'Porte'},
    {id:'window', icon:'⬜', label:'Fenêtre'},
    {id:'text',   icon:'T',  label:'Texte'},
    {id:'surface',icon:'⬡',  label:'Surface — cliquer les points, clic sur le 1er point pour fermer'},
    ...(releve ? [
      {id:'releve',    icon:'⌂', label:'Relevé : cliquer une pièce ou une ouverture pour la modifier ; glisser une ouverture le long de son mur'},
      ...(releve.converti ? [] : [{id:'ouverture', icon:'⊓', label:'Ouverture sur mur : cliquer un mur pour y poser une porte de 83 cm'}]),
    ] : []),
  ];

  const btnStyle=(id)=>({
    display:'flex',alignItems:'center',justifyContent:'center',
    width:38,height:38,borderRadius:8,border:'none',cursor:'pointer',
    fontSize:15,transition:'all .12s',
    background:tool===id?'#5b8af5':'rgba(255,255,255,0.06)',
    color:tool===id?'#fff':'#9aa5c0',
  });

  return (
    <div style={{display:'flex',flexDirection:'column',flex:1,minHeight:0,background:'#12151f',position:'relative'}}>

      {/* ── Toolbar ── */}
      <div style={{display:'flex',alignItems:'center',gap:6,padding:'8px 14px',
        background:'#1e2336',borderBottom:'1px solid rgba(255,255,255,0.08)',flexShrink:0,flexWrap:'wrap'}}>

        <button onClick={quitterEditeur} style={{background:'transparent',border:'1px solid rgba(255,255,255,0.15)',
          borderRadius:8,padding:'5px 12px',color:'#9aa5c0',fontFamily:'inherit',fontSize:13,cursor:'pointer'}}>
          ← Retour
        </button>
        <div style={{fontSize:14,fontWeight:700,color:'#e8eaf0'}}>{plan.name}</div>
        <div style={{fontSize:11,color:'#5b6a8a'}}>{segCount} seg · {symCount} sym · {coteCount} cotes · {surfCount} zones</div>
        {selCount>0&&<div style={{fontSize:11,color:'#f5a623',fontWeight:700}}>{selCount} sélectionné{selCount>1?'s':''}</div>}

        <div style={{height:22,width:1,background:'rgba(255,255,255,0.1)',margin:'0 2px'}}/>

        {TOOLS.map(t=>(
          <button key={t.id} title={t.label}
            onClick={()=>{setTool(t.id);setLineStart(null);setMeasurePts([]);setMeasureDist(null);setRectSel(null);setTypedLen('');}}
            style={{...btnStyle(t.id),...(t.text?{width:'auto',padding:'0 8px',fontSize:11,fontWeight:800}:{})}}>
            {t.icon||t.text}
          </button>
        ))}

        <div style={{height:22,width:1,background:'rgba(255,255,255,0.1)',margin:'0 2px'}}/>

        <div style={{display:'flex',gap:4,alignItems:'center'}}>
          {LINE_COLORS.map(c=>(
            <button key={c.value} title={c.label} onClick={()=>setLineColor(c.value)} style={{
              width:20,height:20,borderRadius:'50%',border:`2px solid ${lineColor===c.value?'#fff':'transparent'}`,
              background:c.value,cursor:'pointer',padding:0,transition:'all .1s',
              transform:lineColor===c.value?'scale(1.25)':'scale(1)',
            }}/>
          ))}
        </div>

        {tool==='surface'&&(
          <div style={{display:'flex',gap:4,alignItems:'center',padding:'3px 8px',
            background:'rgba(255,255,255,0.04)',borderRadius:8,border:'1px solid rgba(255,255,255,0.08)'}}>
            <span style={{fontSize:11,color:'#9aa5c0',marginRight:2}}>Zone :</span>
            {SURFACE_COLORS.map(c=>(
              <button key={c.value} title={c.label} onClick={()=>setSurfaceColor(c.value)} style={{
                width:20,height:20,borderRadius:4,border:`2px solid ${surfaceColor===c.value?'#fff':'transparent'}`,
                background:c.value,cursor:'pointer',padding:0,transition:'all .1s',
                transform:surfaceColor===c.value?'scale(1.25)':'scale(1)',
              }}/>
            ))}
            {polyPoints.length>0&&(
              <span style={{fontSize:11,color:'#f5a623',marginLeft:4,fontWeight:700}}>
                {polyPoints.length} pts — clic sur ⭕ 1er pt pour fermer
              </span>
            )}
          </div>
        )}

        {selCount>0&&(
          <button title="Recolorer la sélection" onClick={()=>{
            pushHistory(segments,symbols,cotes);
            const ids=selectedIds;
            setSegments(s=>s.map(x=>ids.has(x.id)?{...x,color:lineColor}:x));
          }} style={{...btnStyle('recolor'),width:'auto',padding:'0 10px',fontSize:11,fontWeight:700}}>
            🎨 Recolorer
          </button>
        )}

        <div style={{height:22,width:1,background:'rgba(255,255,255,0.1)',margin:'0 2px'}}/>

        <div style={{display:'flex',alignItems:'center',gap:4,padding:'3px 6px',
          background:'rgba(255,255,255,0.04)',borderRadius:8,border:'1px solid rgba(255,255,255,0.08)'}}>
          <span style={{fontSize:11,color:'#9aa5c0'}}>↻</span>
          <button onClick={()=>setPlanRotation(v=>(v-15+360)%360)} title="Pivoter -15°" style={{
            background:'rgba(255,255,255,0.06)',border:'none',borderRadius:5,
            width:24,height:24,cursor:'pointer',color:'#9aa5c0',fontSize:13,fontFamily:'inherit'}}>−</button>
          <span style={{fontSize:11,color:'#f5a623',fontWeight:700,minWidth:28,textAlign:'center'}}>{planRotation}°</span>
          <button onClick={()=>setPlanRotation(v=>(v+15)%360)} title="Pivoter +15° (R)" style={{
            background:'rgba(255,255,255,0.06)',border:'none',borderRadius:5,
            width:24,height:24,cursor:'pointer',color:'#9aa5c0',fontSize:13,fontFamily:'inherit'}}>+</button>
          <button onClick={()=>setPlanRotation(0)} title="Réinitialiser rotation" style={{
            background:'rgba(255,255,255,0.06)',border:'none',borderRadius:5,
            width:24,height:24,cursor:'pointer',color:'#9aa5c0',fontSize:11,fontFamily:'inherit'}}>⊙</button>
        </div>

        <div style={{display:'flex',alignItems:'center',gap:4,padding:'3px 8px',
          background:'rgba(255,255,255,0.04)',borderRadius:8,border:'1px solid rgba(255,255,255,0.08)'}}>
          <span style={{fontSize:10,color:'#9aa5c0',marginRight:2}}>CALQUES</span>
          {[
            {k:'segments', icon:'╱', label:'Lignes'},
            {k:'points',   icon:'·', label:'Points de relevé'},
            {k:'symbols',  icon:'🚪', label:'Symboles'},
            {k:'surfaces', icon:'⬡', label:'Surfaces'},
            {k:'cotes',    icon:'↔', label:'Cotes'},
            ...(releve ? [{k:'releve', icon:'⌂', label: releve.converti ? "Relevé iMapper d'origine (sous le dessin)" : 'Relevé iMapper'}] : []),
          ].map(({k,icon,label})=>(
            <button key={k} title={`${layers[k]?'Masquer':'Afficher'} ${label}`}
              onClick={()=>setLayers(l=>({...l,[k]:!l[k]}))} style={{
              background: layers[k]?'rgba(91,138,245,0.25)':'rgba(255,255,255,0.04)',
              border:`1px solid ${layers[k]?'rgba(91,138,245,0.5)':'rgba(255,255,255,0.08)'}`,
              borderRadius:5,width:26,height:26,cursor:'pointer',
              fontSize:13,opacity:layers[k]?1:0.35,transition:'all .15s',
              display:'flex',alignItems:'center',justifyContent:'center',
            }}>{icon}</button>
          ))}
        </div>

        <button title={`Snap aux points ${snapEnabled?'ON':'OFF'} (S)`} onClick={()=>setSnapEnabled(v=>!v)} style={{
          ...btnStyle('snap'), background:snapEnabled?'rgba(91,138,245,0.3)':'rgba(255,255,255,0.06)',
          width:'auto',padding:'0 10px',fontSize:11,fontWeight:700,
          color:snapEnabled?'#8ab4ff':'#9aa5c0',border:`1px solid ${snapEnabled?'rgba(91,138,245,0.5)':'transparent'}`,
        }}>⊕ SNAP</button>

        <button title={`Ortho 0/45/90° ${orthoMode?'ON':'OFF'} (O)`} onClick={()=>setOrthoMode(v=>!v)} style={{
          ...btnStyle('ortho'), background:orthoMode?'rgba(80,200,120,0.3)':'rgba(255,255,255,0.06)',
          width:'auto',padding:'0 10px',fontSize:11,fontWeight:700,
          color:orthoMode?'#7ee8a2':'#9aa5c0',border:`1px solid ${orthoMode?'rgba(80,200,120,0.5)':'transparent'}`,
        }}>⊞ ORTHO</button>

        <label style={{display:'flex',alignItems:'center',gap:5,padding:'6px 11px',
          background:'rgba(91,138,245,0.15)',border:'1px solid rgba(91,138,245,0.3)',
          borderRadius:8,color:'#a0b8ff',fontSize:12,fontWeight:600,cursor:'pointer',whiteSpace:'nowrap'}}>
          📂 DXF
          <input type='file' accept='.dxf' style={{display:'none'}} onChange={importDXF}/>
        </label>

        <button onClick={()=>{ setReleveLecture(null); setChoixVersions(null); sourcesReleveRef.current = null; setShowReleve(true); }}
          title="Importer un relevé iMapper : le DXF « pour AutoCAD (plan éditable) » et les PDF « pour les devis »"
          style={{display:'flex',alignItems:'center',gap:5,padding:'6px 11px',
          background:'rgba(80,200,120,0.15)',border:'1px solid rgba(80,200,120,0.35)',
          borderRadius:8,color:'#8fe0ad',fontSize:12,fontWeight:600,cursor:'pointer',whiteSpace:'nowrap',fontFamily:'inherit'}}>
          📐 Relevé iMapper
        </button>
        {releve&&(()=>{
          const n = pointsAValider(releve).length;
          return (
            <button onClick={()=>{ if (selReleve) { setSelReleve(null); setShowMetres(true); } else setShowMetres(v=>!v); setOngletMetres('metres'); }}
              title="Métrés par pièce et points à valider"
              style={{display:'flex',alignItems:'center',gap:6,padding:'6px 11px',
              background:showMetres?'rgba(91,138,245,0.3)':'rgba(255,255,255,0.06)',
              border:'1px solid rgba(255,255,255,0.12)',borderRadius:8,color:'#e8eaf0',
              fontSize:12,fontWeight:600,cursor:'pointer',whiteSpace:'nowrap',fontFamily:'inherit'}}>
              📊 Métrés
              {n>0&&<span onClick={(e)=>{ e.stopPropagation(); setSelReleve(null); setOngletMetres('points'); setShowMetres(true); }}
                style={{background:'#c2410c',color:'#fff',borderRadius:10,padding:'1px 7px',fontSize:11,fontWeight:800}}>
                {n} point{n>1?'s':''} à valider
              </span>}
            </button>
          );
        })()}
        {analyseIA&&!analyseIA.fini&&(
          <span style={{fontSize:11,fontWeight:700,whiteSpace:'nowrap',color:'#c8a0ff'}}>
            Analyse IA {analyseIA.fait}/{analyseIA.total} · {(analyseIA.cout||0).toFixed(2).replace('.',',')} €…
          </span>
        )}
        {envoiReleve&&(
          <span title={envoiReleve.raison||''} style={{fontSize:11,fontWeight:700,whiteSpace:'nowrap',
            color:envoiReleve.echecs?'#ff8a8a':'#a0b8ff'}}>
            {envoiReleve.echecs
              ? `⚠ ${envoiReleve.echecs} fichier${envoiReleve.echecs>1?'s':''} du relevé non envoyé${envoiReleve.echecs>1?'s':''}${envoiReleve.raison?` — ${envoiReleve.raison}`:''}`
              : `Envoi des photos ${envoiReleve.fait}/${envoiReleve.total}…`}
          </span>
        )}

        <button onClick={()=>setShowThreshold(s=>!s)} style={{...btnStyle('thr'),width:'auto',padding:'0 8px',fontSize:11}}>
          ⚙ {threshold}m
        </button>
        {showThreshold&&(
          <div style={{display:'flex',alignItems:'center',gap:5,background:'rgba(255,255,255,0.06)',borderRadius:8,padding:'5px 10px'}}>
            <span style={{fontSize:11,color:'#9aa5c0'}}>Seuil:</span>
            <InputNombre valeur={threshold} min='0.01' max='10'
              onValeur={n => setThreshold(n || 0.5)} vide={0.5}
              style={{width:55,background:'rgba(255,255,255,0.08)',border:'1px solid rgba(255,255,255,0.15)',
                borderRadius:5,padding:'3px 6px',color:'#e8eaf0',fontFamily:'inherit',fontSize:13}}/>
            <span style={{fontSize:11,color:'#5b6a8a'}}>m</span>
          </div>
        )}

        <div style={{flex:1}}/>

        <button title="Ajuster la vue (tout afficher)" onClick={fitView} style={{...btnStyle('fit'),fontSize:14}}>⊙</button>
        <button title="Tout sélectionner (Ctrl+A)" onClick={()=>{
          const allIds=new Set([...segments.filter(s=>!s.deleted).map(s=>s.id),...symbols.filter(s=>!s.deleted).map(s=>s.id),...cotes.filter(s=>!s.deleted).map(s=>s.id),...surfaces.filter(s=>!s.deleted).map(s=>s.id)]);
          setSelectedIds(allIds);
        }} style={{...btnStyle('sela'),fontSize:13}}>⊞</button>
        <button title="Annuler Ctrl+Z" onClick={undo} disabled={historyLen===0} style={{...btnStyle('u'),fontSize:16,opacity:historyLen===0?0.3:1}}>⟲</button>
        <button title="Rétablir Ctrl+Y" onClick={redo} disabled={futureLen===0}  style={{...btnStyle('r'),fontSize:16,opacity:futureLen===0?0.3:1}}>⟳</button>
        <button title="Aide raccourcis ?" onClick={()=>setShowHelp(h=>!h)} style={{...btnStyle('h'),fontSize:14,background:showHelp?'rgba(255,194,0,0.2)':'rgba(255,255,255,0.06)'}}>?</button>

        <button onClick={()=>setBgLight(v=>!v)} title="Basculer le fond de travail clair / sombre"
          style={{...btnStyle('bg'),
            background:bgLight?'rgba(255,255,255,0.9)':'rgba(255,255,255,0.06)',
            color:bgLight?'#1a1f2e':'#9aa5c0',border:`1px solid ${bgLight?'rgba(255,255,255,0.5)':'transparent'}`,
            width:'auto',padding:'0 10px',fontSize:11,fontWeight:700}}>
          {bgLight?'☀ Fond clair':'🌙 Fond sombre'}
        </button>

        <button onClick={()=>setPrintMode(v=>!v)} title="Basculer fond blanc pour impression (Ctrl+P)"
          style={{...btnStyle('print'),
            background:printMode?'rgba(255,255,255,0.9)':'rgba(255,255,255,0.06)',
            color:printMode?'#1a1f2e':'#9aa5c0',border:`1px solid ${printMode?'rgba(255,255,255,0.5)':'transparent'}`,
            width:'auto',padding:'0 10px',fontSize:11,fontWeight:700}}>
          🖨 {printMode?'Impression ON':'Impression'}
        </button>

        <div style={{display:'flex',alignItems:'center',gap:4,padding:'3px 8px',
          background:'rgba(255,255,255,0.04)',borderRadius:8,border:'1px solid rgba(255,255,255,0.08)'}}>
          <span style={{fontSize:10,color:'#9aa5c0'}}>↔ Police</span>
          <button onClick={()=>setCoteFontSize(v=>Math.max(7,v-1))} style={{
            background:'rgba(255,255,255,0.06)',border:'none',borderRadius:4,
            width:20,height:20,cursor:'pointer',color:'#9aa5c0',fontSize:12,fontFamily:'inherit'}}>−</button>
          <span style={{fontSize:11,color:'#f5a623',fontWeight:700,minWidth:22,textAlign:'center'}}>{coteFontSize}</span>
          <button onClick={()=>setCoteFontSize(v=>Math.min(24,v+1))} style={{
            background:'rgba(255,255,255,0.06)',border:'none',borderRadius:4,
            width:20,height:20,cursor:'pointer',color:'#9aa5c0',fontSize:12,fontFamily:'inherit'}}>+</button>
        </div>

        <button title={`Fermeture auto des écarts ${autoClose?'ON':'OFF'}`} onClick={()=>setAutoClose(v=>!v)} style={{
          ...btnStyle('ac'), background:autoClose?'rgba(80,200,120,0.3)':'rgba(255,255,255,0.06)',
          width:'auto',padding:'0 8px',fontSize:11,fontWeight:700,
          color:autoClose?'#7ee8a2':'#9aa5c0',border:`1px solid ${autoClose?'rgba(80,200,120,0.5)':'transparent'}`,
        }}>⊂ GAP</button>

        <button onClick={()=>setShowLibrary(true)} title="Bibliothèque de symboles DXF" style={{
          background:'rgba(245,166,35,0.15)',border:'1px solid rgba(245,166,35,0.3)',
          borderRadius:8,padding:'6px 11px',color:'#f5a623',fontFamily:'inherit',
          fontSize:12,fontWeight:600,cursor:'pointer',whiteSpace:'nowrap'}}>
          📚 Bibliothèque
        </button>

        <button onClick={openImportModal} title="Importer les éléments d'un autre plan" style={{
          background:'rgba(91,138,245,0.15)',border:'1px solid rgba(91,138,245,0.3)',
          borderRadius:8,padding:'6px 12px',color:'#a0b8ff',fontFamily:'inherit',fontSize:12,fontWeight:600,cursor:'pointer',whiteSpace:'nowrap'}}>
          ⎘ Importer plan
        </button>

        <button onClick={()=>exportPNG()} style={{background:'rgba(80,200,120,0.15)',border:'1px solid rgba(80,200,120,0.3)',
          borderRadius:8,padding:'6px 12px',color:'#7ee8a2',fontFamily:'inherit',fontSize:12,fontWeight:600,cursor:'pointer'}}>↓ PNG</button>
        <button onClick={()=>exportPNG(true)} style={{background:'rgba(80,200,120,0.2)',border:'1px solid rgba(80,200,120,0.4)',
          borderRadius:8,padding:'6px 12px',color:'#7ee8a2',fontFamily:'inherit',fontSize:12,fontWeight:700,cursor:'pointer'}}>🖨 PNG</button>
        <button onClick={exportPDF}
          title="Planche A4 paysage vectorielle : dessin à l'échelle normalisée, cadre, légende et cartouche — prête à imprimer pour le chantier"
          style={{background:'rgba(245,166,35,0.2)',border:'1px solid rgba(245,166,35,0.45)',
          borderRadius:8,padding:'6px 12px',color:'#f5a623',fontFamily:'inherit',fontSize:12,fontWeight:700,
          cursor:'pointer',whiteSpace:'nowrap'}}>🖨 PDF A4 paysage</button>
        <button onClick={()=>setLegendePdf(v=>!v)}
          title="Colonne de légende dans le PDF : liste les symboles réellement posés sur le plan"
          style={{background:legendePdf?'rgba(245,166,35,0.12)':'rgba(255,255,255,0.06)',
          border:`1px solid ${legendePdf?'rgba(245,166,35,0.35)':'transparent'}`,
          borderRadius:8,padding:'6px 9px',color:legendePdf?'#f5a623':'#9aa5c0',fontFamily:'inherit',
          fontSize:11,fontWeight:700,cursor:'pointer',whiteSpace:'nowrap'}}>
          {legendePdf?'☑':'☐'} Légende
        </button>
        <button onClick={handleSave} disabled={saving}
          title="Sauvegarde automatique activée — cliquer pour forcer une sauvegarde immédiate"
          style={{background:saving?'#5b8af5':lastSaved?'rgba(80,200,120,0.18)':'#5b8af5',
          border:lastSaved&&!saving?'1px solid rgba(80,200,120,0.4)':'none',borderRadius:8,
          padding:'6px 16px',color:saving?'#fff':lastSaved?'#7ee8a2':'#fff',fontFamily:'inherit',
          fontSize:13,fontWeight:700,cursor:'pointer',opacity:saving?.7:1,whiteSpace:'nowrap'}}>
          {saving
            ? '💾 Enregistrement…'
            : lastSaved
              ? `✓ Enregistré ${lastSaved.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})}`
              : '💾 Sauvegarder'}
        </button>
      </div>

      {/* ── Panneau aide ── */}
      {showHelp&&(
        <div style={{background:'#1a1f2e',borderBottom:'1px solid rgba(255,255,255,0.08)',
          padding:'10px 18px',display:'flex',flexWrap:'wrap',gap:'8px 28px',flexShrink:0}}>
          {[
            ['Molette','Zoom'],['Clic molette + glisser','Se déplacer (tous modes)'],
            ['Ctrl+Z / Ctrl+Y','Annuler / Rétablir'],['Suppr / Backspace','Supprimer sélection'],
            ['Échap','Désélectionner / Annuler'],['O','Toggle Ortho 0/45/90°'],
            ['S','Toggle Snap aux points'],['Ctrl+A','Tout sélectionner'],
            ['Ctrl+C / Ctrl+V','Copier / Coller la sélection (V multiple = décalé)'],
            ['Ctrl+P','Basculer mode impression (fond blanc)'],
            ['⊂ GAP (toolbar)','Fermeture auto des petits écarts de lignes'],
            ['Ctrl+D','Dupliquer immédiat'],['Glisser sélection','Déplacer les éléments sélectionnés'],
            ['Shift+clic','Ajouter à la sélection'],
            ['Outil Ligne','Clic = point, re-clic = chaîne, Échap = fin'],
            ['Outil Cote','Clic 1er point → clic 2ème point = cote fixée'],
            ['Outil Surface','Clic = points du polygone, clic sur ⭕ 1er point = fermer'],
            ['R','Pivoter le plan +15° (Shift+R = réinitialiser)'],
            ['Clic symbole','Ouvre le panneau rotation/taille/position'],
            ['D120 / D160 / C70 / C45','Doublage ou cloison avec isolant — se trace comme une ligne'],
            ['Taper 250 + Entrée','Pendant un tracé : ligne de 250 cm (2.5 = 2,50 m) vers la souris'],
            ['Outil ✕ Supprimer','N\'efface que le tronçon entre les intersections'],
            ['Clic fenêtre/porte posée','Panneau « Largeur » pour redimensionner l\'élément'],
          ].map(([k,v])=>(
            <div key={k} style={{display:'flex',gap:6,alignItems:'center'}}>
              <code style={{background:'rgba(255,255,255,0.1)',borderRadius:4,padding:'2px 7px',fontSize:11,color:'#f5a623',fontWeight:700}}>{k}</code>
              <span style={{fontSize:12,color:'#9aa5c0'}}>{v}</span>
            </div>
          ))}
        </div>
      )}

      {/* ── Panneau rotation groupe bibliothèque ── */}
      {groupProps&&(
        <div style={{
          position:'fixed',top:80,right:24,zIndex:1000,
          background:'#1e2336',border:'1px solid rgba(255,255,255,0.12)',
          borderRadius:12,padding:16,width:230,
          boxShadow:'0 8px 32px rgba(0,0,0,0.5)',
        }}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12}}>
            <span style={{fontSize:13,fontWeight:700,color:'#e8eaf0'}}>↻ Élément bibliothèque</span>
            <button onClick={()=>setGroupProps(null)} style={{background:'transparent',border:'none',color:'#5b6a8a',cursor:'pointer',fontSize:16}}>✕</button>
          </div>
          {groupProps.name&&<div style={{fontSize:11,color:'#5b6a8a',marginBottom:10}}>{groupProps.name}</div>}
          <div style={{marginBottom:10}}>
            <div style={{fontSize:10,fontWeight:700,letterSpacing:1,textTransform:'uppercase',color:'#5b6a8a',marginBottom:5}}>Rotation</div>
            <div style={{display:'flex',alignItems:'center',gap:6}}>
              <input type='range' min={0} max={359} step={5} value={groupProps.angle}
                onChange={e=>{
                  const newAngle = parseInt(e.target.value);
                  const delta = newAngle - groupProps.angle;
                  rotateGroup(groupProps.groupId, delta);
                  setGroupProps(p=>({...p, angle:newAngle}));
                }}
                style={{flex:1,accentColor:'#5b8af5'}}/>
              <span style={{fontSize:12,color:'#f5a623',fontWeight:700,minWidth:34}}>{groupProps.angle}°</span>
            </div>
            <div style={{display:'flex',gap:4,marginTop:6,flexWrap:'wrap'}}>
              {[0,45,90,135,180,270,315].map(a=>(
                <button key={a} onClick={()=>{
                  const delta = a - groupProps.angle;
                  rotateGroup(groupProps.groupId, delta);
                  setGroupProps(p=>({...p, angle:a}));
                }} style={{
                  background:groupProps.angle===a?'#5b8af5':'rgba(255,255,255,0.06)',
                  border:'none',borderRadius:4,padding:'3px 6px',
                  color:groupProps.angle===a?'#fff':'#9aa5c0',fontSize:10,cursor:'pointer',fontFamily:'inherit',
                }}>{a}°</button>
              ))}
            </div>
          </div>
          <div style={{display:'flex',gap:6,marginTop:8}}>
            <button onClick={()=>{
              // Pivoter -90°
              rotateGroup(groupProps.groupId, -90);
              setGroupProps(p=>({...p, angle:((p.angle-90)+360)%360}));
            }} style={{flex:1,background:'rgba(255,255,255,0.06)',border:'1px solid rgba(255,255,255,0.12)',
              borderRadius:7,padding:'7px 0',color:'#9aa5c0',fontFamily:'inherit',fontSize:12,cursor:'pointer'}}>
              ↺ −90°
            </button>
            <button onClick={()=>{
              rotateGroup(groupProps.groupId, 90);
              setGroupProps(p=>({...p, angle:(p.angle+90)%360}));
            }} style={{flex:1,background:'rgba(255,255,255,0.06)',border:'1px solid rgba(255,255,255,0.12)',
              borderRadius:7,padding:'7px 0',color:'#9aa5c0',fontFamily:'inherit',fontSize:12,cursor:'pointer'}}>
              ↻ +90°
            </button>
          </div>
          <div style={{marginTop:6}}>
            <button onClick={()=>{
              rotateGroup(groupProps.groupId, 180);
              setGroupProps(p=>({...p, angle:(p.angle+180)%360}));
            }} style={{width:'100%',background:'rgba(255,255,255,0.06)',border:'1px solid rgba(255,255,255,0.12)',
              borderRadius:7,padding:'7px 0',color:'#9aa5c0',fontFamily:'inherit',fontSize:12,cursor:'pointer'}}>
              ↕ Retourner 180°
            </button>
          </div>
          {(() => {
            const curLen = getGroupLen(groupProps.groupId);
            const lenCm = Math.round(curLen*1000)/10;
            const applyLen = (cm) => {
              if (!cm || cm <= 0 || !curLen) return;
              pushHistory(segmentsRef.current, symbolsRef.current, cotesRef.current);
              stretchGroup(groupProps.groupId, (cm/100)/curLen);
            };
            const stepBtn = {background:'rgba(255,255,255,0.06)',border:'1px solid rgba(255,255,255,0.12)',
              borderRadius:5,width:32,height:26,cursor:'pointer',color:'#9aa5c0',fontSize:10,fontWeight:700,fontFamily:'inherit'};
            return (
              <div style={{marginTop:12}}>
                <div style={{fontSize:10,fontWeight:700,letterSpacing:1,textTransform:'uppercase',color:'#5b6a8a',marginBottom:5}}>Largeur</div>
                <div style={{display:'flex',alignItems:'center',gap:6}}>
                  <button onClick={()=>applyLen(lenCm-5)} style={stepBtn}>−5</button>
                  <input key={lenCm} type='number' step={1} min={5} defaultValue={lenCm}
                    onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}
                    onBlur={e=>{const v=parseFloat(e.target.value);if(v&&Math.abs(v-lenCm)>0.01)applyLen(v);}}
                    style={{flex:1,minWidth:0,background:'rgba(255,255,255,0.06)',border:'1px solid rgba(255,255,255,0.1)',
                      borderRadius:5,padding:'4px 6px',color:'#e8eaf0',fontFamily:'inherit',fontSize:12,textAlign:'center'}}/>
                  <span style={{fontSize:11,color:'#5b6a8a'}}>cm</span>
                  <button onClick={()=>applyLen(lenCm+5)} style={stepBtn}>+5</button>
                </div>
                <div style={{fontSize:9,color:'#5b6a8a',marginTop:4,lineHeight:1.4}}>
                  Étire l'élément le long de son grand axe (ex : largeur d'une fenêtre). Entrée ou clic ailleurs pour valider.
                </div>
              </div>
            );
          })()}
          <div style={{marginTop:8,fontSize:10,color:'#5b6a8a',lineHeight:1.5}}>
            Tu peux aussi sélectionner l'élément et utiliser les outils déplacer/recolorer normalement.
          </div>
        </div>
      )}

      {/* ── Panneau propriétés symbole ── */}
      {symProps&&(
        <div style={{
          position:'fixed',top:80,right:24,zIndex:1000,
          background:'#1e2336',border:'1px solid rgba(255,255,255,0.12)',
          borderRadius:12,padding:16,width:220,
          boxShadow:'0 8px 32px rgba(0,0,0,0.5)',
        }}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12}}>
            <span style={{fontSize:13,fontWeight:700,color:'#e8eaf0'}}>
              {symProps.type==='libSym'?`${symProps.text||'Symbole'}`:symProps.type==='door'?'🚪 Porte':symProps.type==='window'?'⬜ Fenêtre':symProps.type==='text'?'T Texte':'Symbole'}
            </span>
            <button onClick={()=>setSymProps(null)} style={{background:'transparent',border:'none',color:'#5b6a8a',cursor:'pointer',fontSize:16}}>✕</button>
          </div>
          <div style={{marginBottom:10}}>
            <div style={{fontSize:10,fontWeight:700,letterSpacing:1,textTransform:'uppercase',color:'#5b6a8a',marginBottom:5}}>Rotation</div>
            <div style={{display:'flex',alignItems:'center',gap:6}}>
              <input type='range' min={0} max={359} step={5} value={symProps.angle}
                onChange={e=>{
                  const a=parseInt(e.target.value);
                  setSymProps(p=>({...p,angle:a}));
                  setSymbols(s=>s.map(x=>x.id===symProps.id?{...x,angle:a}:x));
                }}
                style={{flex:1,accentColor:'#5b8af5'}}/>
              <span style={{fontSize:12,color:'#f5a623',fontWeight:700,minWidth:34}}>{symProps.angle}°</span>
            </div>
            <div style={{display:'flex',gap:4,marginTop:4}}>
              {[0,45,90,135,180,270].map(a=>(
                <button key={a} onClick={()=>{
                  setSymProps(p=>({...p,angle:a}));
                  setSymbols(s=>s.map(x=>x.id===symProps.id?{...x,angle:a}:x));
                }} style={{
                  background:symProps.angle===a?'#5b8af5':'rgba(255,255,255,0.06)',
                  border:'none',borderRadius:4,padding:'2px 5px',
                  color:symProps.angle===a?'#fff':'#9aa5c0',fontSize:10,cursor:'pointer',fontFamily:'inherit',
                }}>{a}°</button>
              ))}
            </div>
          </div>
          <div style={{marginBottom:10}}>
            <div style={{fontSize:10,fontWeight:700,letterSpacing:1,textTransform:'uppercase',color:'#5b6a8a',marginBottom:5}}>Taille</div>
            <div style={{display:'flex',alignItems:'center',gap:6}}>
              <input type='range' min={0.2} max={5} step={0.1} value={symProps.size||1}
                onChange={e=>{
                  const sz=parseFloat(e.target.value);
                  setSymProps(p=>({...p,size:sz}));
                  setSymbols(s=>s.map(x=>x.id===symProps.id?{...x,size:sz}:x));
                }}
                style={{flex:1,accentColor:'#5b8af5'}}/>
              <span style={{fontSize:12,color:'#f5a623',fontWeight:700,minWidth:34}}>×{(symProps.size||1).toFixed(1)}</span>
            </div>
          </div>
          <div style={{marginBottom:10}}>
            <div style={{fontSize:10,fontWeight:700,letterSpacing:1,textTransform:'uppercase',color:'#5b6a8a',marginBottom:5}}>Position</div>
            <div style={{display:'flex',gap:6}}>
              <div style={{flex:1}}>
                <div style={{fontSize:9,color:'#5b6a8a',marginBottom:2}}>X</div>
                <InputNombre valeur={parseFloat(symProps.x.toFixed(2))}
                  onValeur={v=>{ const n = v || 0; setSymProps(p=>({...p,x:n})); setSymbols(s=>s.map(x=>x.id===symProps.id?{...x,x:n}:x)); }} vide={0}
                  style={{width:'100%',background:'rgba(255,255,255,0.06)',border:'1px solid rgba(255,255,255,0.1)',
                    borderRadius:5,padding:'4px 6px',color:'#e8eaf0',fontFamily:'inherit',fontSize:11,boxSizing:'border-box'}}/>
              </div>
              <div style={{flex:1}}>
                <div style={{fontSize:9,color:'#5b6a8a',marginBottom:2}}>Y</div>
                <InputNombre valeur={parseFloat(symProps.y.toFixed(2))}
                  onValeur={v=>{ const n = v || 0; setSymProps(p=>({...p,y:n})); setSymbols(s=>s.map(x=>x.id===symProps.id?{...x,y:n}:x)); }} vide={0}
                  style={{width:'100%',background:'rgba(255,255,255,0.06)',border:'1px solid rgba(255,255,255,0.1)',
                    borderRadius:5,padding:'4px 6px',color:'#e8eaf0',fontFamily:'inherit',fontSize:11,boxSizing:'border-box'}}/>
              </div>
            </div>
          </div>
          {(symProps.type==='text'||symProps.type==='door'||symProps.type==='window')&&(
            <div style={{marginBottom:4}}>
              <div style={{fontSize:10,fontWeight:700,letterSpacing:1,textTransform:'uppercase',color:'#5b6a8a',marginBottom:5}}>Étiquette</div>
              <input type='text' value={symProps.text||''} placeholder="ex: Porte 90cm"
                onChange={e=>{
                  const v=e.target.value;
                  setSymProps(p=>({...p,text:v}));
                  setSymbols(s=>s.map(x=>x.id===symProps.id?{...x,text:v}:x));
                }}
                style={{width:'100%',background:'rgba(255,255,255,0.06)',border:'1px solid rgba(255,255,255,0.1)',
                  borderRadius:5,padding:'6px 8px',color:'#e8eaf0',fontFamily:'inherit',fontSize:12,boxSizing:'border-box'}}/>
            </div>
          )}
        </div>
      )}

      {/* ── Modal bibliothèque ── */}
      {showLibrary&&(
        <div className="fenetre-mobile-fond" style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.75)',zIndex:2000,
          display:'flex',alignItems:'center',justifyContent:'center',padding:16}}
          onClick={()=>setShowLibrary(false)}>
          <div className="fenetre-mobile" style={{background:'#1e2336',borderRadius:14,padding:24,width:580,maxWidth:'100%',maxHeight:'85vh',
            overflow:'hidden',display:'flex',flexDirection:'column',border:'1px solid rgba(255,255,255,0.12)'}}
            onClick={e=>e.stopPropagation()}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}}>
              <div style={{fontSize:18,fontWeight:800,color:'#e8eaf0'}}>📚 Bibliothèque de symboles</div>
              <button onClick={()=>setShowLibrary(false)} style={{background:'transparent',border:'none',color:'#5b6a8a',fontSize:20,cursor:'pointer'}}>✕</button>
            </div>
            <div style={{fontSize:12,color:'#5b6a8a',marginBottom:16}}>
              Cliquer sur un symbole pour l'insérer au centre de la vue. Il sera sélectionné — tu peux le déplacer immédiatement.
            </div>
            <div style={{flex:1,overflowY:'auto'}}>
              {['Sanitaires','Ouvertures','Structure','Mobilier','Équipements généraux','Électricité','Plomberie','Légende'].map(cat=>{
                const items=DXF_LIBRARY.filter(x=>x.category===cat);
                if(!items.length) return null;
                return(
                  <div key={cat} style={{marginBottom:20}}>
                    <div style={{fontSize:11,fontWeight:700,letterSpacing:2,textTransform:'uppercase',
                      color:'#5b6a8a',marginBottom:10,paddingBottom:6,borderBottom:'1px solid rgba(255,255,255,0.06)'}}>{cat}</div>
                    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(130px,1fr))',gap:8}}>
                      {items.map(sym=>(
                        <button key={sym.id} onClick={()=>{
                          const canvas=canvasRef.current;
                          const cx=canvas?canvas.width/2:400, cy=canvas?canvas.height/2:300;
                          const {wx,wy}=toWorld(cx,cy);

                          if (sym.libSym) {
                            // Symbole élec/plomb → inséré comme symbol (taille fixe écran)
                            const newSym = {
                              x:wx, y:wy, type:'libSym', libSym:true,
                              symType:sym.symType, label:sym.label, color:sym.color,
                              legendeType:sym.legendeType||null,
                              angle:0, size:1, id:Date.now()+Math.random(),
                            };
                            pushHistory(segmentsRef.current,symbolsRef.current,cotesRef.current);
                            setSymbols(s=>[...s,newSym]);
                            setSelectedIds(new Set([newSym.id]));
                            setGroupProps(null);
                            setSymProps({id:newSym.id,x:newSym.x,y:newSym.y,angle:0,size:1,type:'libSym',text:sym.name});
                          } else {
                            // Sanitaires, mobilier, etc. → inséré comme segments
                            const allX=sym.segments.flatMap(s=>[s.x1,s.x2]);
                            const allY=sym.segments.flatMap(s=>[s.y1,s.y2]);
                            const minX=Math.min(...allX),maxX=Math.max(...allX);
                            const minY=Math.min(...allY),maxY=Math.max(...allY);
                            const offX=wx-(minX+maxX)/2, offY=wy-(minY+maxY)/2;
                            const groupId = 'grp_'+Date.now();
                            const newSegs=sym.segments.map(s=>({
                              x1:s.x1+offX,y1:s.y1+offY,x2:s.x2+offX,y2:s.y2+offY,
                              color:'#e8eaf0',layer:'library',user:true,
                              id:Date.now()+Math.random(), groupId,
                            }));
                            pushHistory(segmentsRef.current,symbolsRef.current,cotesRef.current);
                            setSegments(s=>[...s,...newSegs]);
                            setSelectedIds(new Set(newSegs.map(s=>s.id)));
                            setGroupProps({groupId, angle:0, name:sym.name});
                          }
                          setShowLibrary(false);
                        }} style={{
                          background:'rgba(255,255,255,0.04)',border:'1px solid rgba(255,255,255,0.08)',
                          borderRadius:10,padding:'12px 8px',cursor:'pointer',
                          display:'flex',flexDirection:'column',alignItems:'center',gap:6,
                          fontFamily:'inherit',color:'#e8eaf0',transition:'all .15s',
                        }}
                        onMouseEnter={e=>{e.currentTarget.style.background='rgba(91,138,245,0.2)';e.currentTarget.style.borderColor='rgba(91,138,245,0.4)';}}
                        onMouseLeave={e=>{e.currentTarget.style.background='rgba(255,255,255,0.04)';e.currentTarget.style.borderColor='rgba(255,255,255,0.08)';}}>
                          <span style={{fontSize:26}}>{sym.icon}</span>
                          <span style={{fontSize:11,fontWeight:600,textAlign:'center',lineHeight:1.3}}>{sym.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── Modal import plan ── */}
      {showImportModal&&(
        <div className="fenetre-mobile-fond" style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.75)',zIndex:2000,
          display:'flex',alignItems:'center',justifyContent:'center',padding:16}}
          onClick={()=>setShowImportModal(false)}>
          <div className="fenetre-mobile" style={{background:'#1e2336',borderRadius:14,padding:24,width:500,maxWidth:'100%',maxHeight:'80vh',
            overflow:'hidden',display:'flex',flexDirection:'column',border:'1px solid rgba(255,255,255,0.12)'}}
            onClick={e=>e.stopPropagation()}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:16}}>
              <div style={{fontSize:18,fontWeight:800,color:'#e8eaf0'}}>⎘ Importer depuis un plan</div>
              <button onClick={()=>setShowImportModal(false)} style={{background:'transparent',border:'none',color:'#5b6a8a',fontSize:20,cursor:'pointer'}}>✕</button>
            </div>
            <div style={{fontSize:13,color:'#5b6a8a',marginBottom:16}}>
              Les éléments du plan sélectionné seront fusionnés dans le plan actuel. Ils seront sélectionnés après import, tu pourras les déplacer.
            </div>
            {importLoading&&<div style={{color:'#5b6a8a',textAlign:'center',padding:32}}>Chargement…</div>}
            <div style={{flex:1,overflowY:'auto',display:'flex',flexDirection:'column',gap:10}}>
              {importablePlans.map(p=>(
                <div key={p.id} style={{display:'flex',alignItems:'center',gap:12,padding:'10px 14px',
                  background:'rgba(255,255,255,0.04)',borderRadius:10,border:'1px solid rgba(255,255,255,0.08)',
                  cursor:'pointer',transition:'background .15s'}}
                  onMouseEnter={e=>e.currentTarget.style.background='rgba(91,138,245,0.15)'}
                  onMouseLeave={e=>e.currentTarget.style.background='rgba(255,255,255,0.04)'}
                  onClick={()=>importFromPlan(p)}>
                  {p.thumbnail
                    ?<img src={p.thumbnail} style={{width:64,height:48,objectFit:'contain',borderRadius:6,background:'#12151f',flexShrink:0}}/>
                    :<div style={{width:64,height:48,background:'#12151f',borderRadius:6,display:'flex',alignItems:'center',justifyContent:'center',fontSize:22,flexShrink:0}}>📐</div>
                  }
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:14,fontWeight:700,color:'#e8eaf0',marginBottom:2}}>{p.name}</div>
                    <div style={{fontSize:11,color:'#5b6a8a'}}>
                      Modifié {new Date(p.updated_at).toLocaleDateString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}
                    </div>
                  </div>
                  <div style={{color:'#a0b8ff',fontSize:13,fontWeight:700,flexShrink:0}}>Importer →</div>
                </div>
              ))}
              {!importLoading&&importablePlans.length===0&&(
                <div style={{color:'#5b6a8a',textAlign:'center',padding:32}}>Aucun autre plan disponible.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Modal import relevé iMapper ── */}
      {showReleve&&(
        <div className="fenetre-mobile-fond" style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.75)',zIndex:2000,
          display:'flex',alignItems:'center',justifyContent:'center',padding:16}}
          onClick={()=>{ if (releveLecture?.etat!=='lecture') setShowReleve(false); }}>
          <div className="fenetre-mobile" style={{background:'#1e2336',borderRadius:14,padding:24,width:540,maxWidth:'100%',
            border:'1px solid rgba(255,255,255,0.12)'}} onClick={e=>e.stopPropagation()}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12}}>
              <div style={{fontSize:18,fontWeight:800,color:'#e8eaf0'}}>📐 Importer un relevé iMapper</div>
              <button onClick={()=>setShowReleve(false)} disabled={releveLecture?.etat==='lecture'}
                style={{background:'transparent',border:'none',color:'#5b6a8a',fontSize:20,cursor:'pointer'}}>✕</button>
            </div>
            <div style={{fontSize:13,color:'#9aa5c0',lineHeight:1.5,marginBottom:14}}>
              Sur iMapper, lancez le plan automatique, puis exportez :
              <div>• le <strong style={{color:'#e8eaf0'}}>DXF « pour AutoCAD (plan éditable) »</strong> ;</div>
              <div>• les <strong style={{color:'#e8eaf0'}}>PDF « pour les devis »</strong> (un par pièce, avec les photos).</div>
              Déposez-les ici tous ensemble. Les photos sont rangées dans le stockage privé du chantier.
            </div>
            <label
              onDragOver={e=>{ e.preventDefault(); e.dataTransfer.dropEffect='copy'; }}
              onDrop={e=>{ e.preventDefault(); importerReleve(e.dataTransfer.files); }}
              style={{display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'center',gap:6,
                padding:'30px 16px',borderRadius:12,border:'2px dashed rgba(80,200,120,0.45)',
                background:'rgba(80,200,120,0.06)',color:'#8fe0ad',cursor:releveLecture?.etat==='lecture'?'wait':'pointer',
                textAlign:'center'}}>
              <div style={{fontSize:28}}>⇪</div>
              <div style={{fontSize:14,fontWeight:700}}>
                {releveLecture?.etat==='lecture' ? 'Lecture du relevé…' : 'Déposer le DXF et les PDF ici, ou cliquer pour choisir'}
              </div>
              <input type='file' multiple accept='.dxf,.pdf' style={{display:'none'}}
                disabled={releveLecture?.etat==='lecture'}
                onChange={e=>{ const f=Array.from(e.target.files||[]); e.target.value=''; importerReleve(f); }}/>
            </label>
            {choixVersions&&(
              <div style={{marginTop:14}}>
                <div style={{fontSize:14,fontWeight:800,color:'#f5a623',marginBottom:6}}>
                  Ce DXF contient {choixVersions.length} versions du plan, superposées
                </div>
                <div style={{fontSize:12,color:'#9aa5c0',lineHeight:1.5,marginBottom:10}}>
                  Le plan automatique a été lancé plusieurs fois sur ce projet iMapper : chaque lancement a laissé
                  ses pièces. Choisissez celle à importer. Les murs du fichier ne correspondent qu'à une version :
                  la part des contours posés sur les murs aide à reconnaître la bonne.
                </div>
                <div style={{display:'flex',flexDirection:'column',gap:8}}>
                  {choixVersions.map(v=>(
                    <button key={v.index} onClick={()=>poursuivreImportReleve(v.index)}
                      style={{textAlign:'left',padding:'10px 14px',borderRadius:10,cursor:'pointer',fontFamily:'inherit',
                        background:'rgba(255,255,255,0.04)',border:'1px solid rgba(255,255,255,0.14)',color:'#e8eaf0'}}>
                      <div style={{fontSize:14,fontWeight:800}}>
                        Version {v.index} — {v.nb} pièces, {v.aire.toFixed(1).replace('.',',')} m²
                      </div>
                      <div style={{fontSize:12,color:v.part_murs>=0.95?'#8fe0ad':'#f5a623',marginTop:2}}>
                        {Math.round(v.part_murs*100)} % des contours posés sur les murs du fichier
                      </div>
                      <div style={{fontSize:11,color:'#7a86a6',marginTop:2}}>{v.noms.join(', ')}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {releveLecture?.etat==='erreur'&&(
              <div style={{marginTop:12,padding:'10px 12px',borderRadius:8,background:'rgba(224,92,92,0.12)',
                border:'1px solid rgba(224,92,92,0.4)',color:'#ffb4b4',fontSize:13}}>
                {releveLecture.message}
              </div>
            )}
            {releve&&<div style={{marginTop:12,fontSize:12,color:'#f5a623'}}>
              Ce plan contient déjà un relevé : un nouvel import le remplacera (annulable avec Ctrl+Z).
            </div>}
          </div>
        </div>
      )}

      {/* ── Canvas ── */}
      <div style={{flex:1,position:'relative',minHeight:0,background:(bgLight||printMode)?'#ffffff':'#12151f',overflow:'hidden'}}>
        {releve&&selReleve?.type==='piece'&&(
          <PanneauPieceReleve releve={releve} pieceId={selReleve.id} modifier={modifierReleve}
            onClose={()=>{ setSelReleve(null); setMurSurligne(null); }}
            onSelection={(c)=>{ setSelReleve(c); setMurSurligne(null); }}
            setMurSurligne={setMurSurligne} urls={urlsPhotos} demanderUrls={demanderUrls}
            onAnalyser={lancerAnalyseIA} analyseEnCours={!!analyseIA && !analyseIA.fini}/>
        )}
        {releve&&selReleve?.type==='ouverture'&&(
          <PanneauOuvertureReleve releve={releve} ouvertureId={selReleve.id} modifier={modifierReleve} converti={!!releve.converti}
            onClose={()=>setSelReleve(null)} onSelection={(c)=>setSelReleve(c)}/>
        )}
        {releve&&!selReleve&&showMetres&&(
          <PanneauMetresReleve releve={releve} onglet={ongletMetres} setOnglet={setOngletMetres}
            onClose={()=>setShowMetres(false)} onPoint={onPointAValider} urls={urlsPhotos} demanderUrls={demanderUrls}
            onAnalyser={lancerAnalyseIA} etatIA={analyseIA} onDossier={imprimerDossierReleve}
            onConvertir={convertirRelevePlan}/>
        )}
        <canvas ref={canvasRef}
          style={{position:'absolute',top:0,left:0,right:0,bottom:0,width:'100%',height:'100%',
            background:(bgLight||printMode)?'#ffffff':'#12151f',display:'block',touchAction:'none',
            cursor:tool==='pan'?(dragRef.current?'grabbing':'grab')
              :tool==='select'?'crosshair'
              :tool==='delete'?'not-allowed'
              :tool==='releve'?'pointer'
              :tool==='ouverture'?'copy'
              :(tool==='line'||WALL_TYPES[tool])?'crosshair'
              :'default'}}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={onMouseLeave}
          onWheel={onWheel}
          onTouchStart={onMouseDown}
          onTouchMove={onMouseMove}
          onTouchEnd={onMouseUp}
          onContextMenu={e=>e.preventDefault()}
        />
      </div>

      {/* ── Status bar ── */}
      <div style={{padding:'4px 14px',background:'#1a1f2e',borderTop:'1px solid rgba(255,255,255,0.06)',
        fontSize:11,color:'#5b6a8a',display:'flex',gap:16,flexShrink:0,flexWrap:'wrap'}}>
        <span>Outil : <strong style={{color:'#9aa5c0'}}>{TOOLS.find(t=>t.id===tool)?.label?.split('(')[0]||tool}</strong></span>
        {tool==='line'&&lineStart&&!typedLen&&<span style={{color:'#a0b8ff'}}>Clic = point suivant · Taper une longueur (250 = cm, 2.5 = m) + Entrée · Échap = terminer</span>}
        {WALL_TYPES[tool]&&!lineStart&&<span style={{color:'#a0b8ff'}}>{WALL_TYPES[tool].label} : clic = 1er point de l'axe</span>}
        {WALL_TYPES[tool]&&lineStart&&!typedLen&&<span style={{color:'#a0b8ff'}}>Clic = poser le tronçon · Taper une longueur + Entrée · Échap = terminer</span>}
        {(tool==='line'||WALL_TYPES[tool])&&lineStart&&typedLen&&(
          <span style={{color:'#50c878',fontWeight:700}}>
            ⌨ Longueur : {typedLen} → {(parseFloat(typedLen.replace(',','.'))?(/[.,]/.test(typedLen)?parseFloat(typedLen.replace(',','.')):parseFloat(typedLen)/100):0).toFixed(2).replace('.',',')} m — Entrée = valider · Backspace = corriger
          </span>
        )}
        {tool==='cote'&&measurePts.length===0&&<span>Clic sur le 1er point de la cote</span>}
        {tool==='cote'&&measurePts.length===1&&<span style={{color:'#f5d08a'}}>Clic sur le 2ème point</span>}
        {tool==='select'&&<span>Clic = sélectionner · Glisser = rectangle · Shift = ajouter · Suppr = effacer</span>}
        {tool==='releve'&&<span style={{color:'#8fe0ad'}}>Clic sur une pièce ou une ouverture = la modifier · Glisser une ouverture = la déplacer le long du mur · Suppr = supprimer l'ouverture · Échap = désélectionner</span>}
        {tool==='ouverture'&&<span style={{color:'#8fe0ad'}}>Clic sur un mur = y poser une porte de 83 cm (à vérifier), réglable ensuite dans le panneau</span>}
        {tool==='surface'&&polyPoints.length===0&&<span style={{color:'#a0e0a0'}}>Clic = 1er point de la zone</span>}
        {tool==='surface'&&polyPoints.length>0&&<span style={{color:'#a0e0a0'}}>{polyPoints.length} points — clic sur ⭕ pour fermer · Échap = annuler</span>}
        {selCount>0&&<span style={{color:'#f5a623'}}>{selCount} élément{selCount>1?'s':''} sélectionné{selCount>1?'s':''} — Suppr pour effacer</span>}
        <span style={{marginLeft:'auto'}}>Clic molette = déplacer · Scroll = zoom · ? = raccourcis</span>
      </div>
    </div>
  );
}


// ─── PAGE PLANS ───────────────────────────────────────────────────────────────
function PagePlans({T, chantiers, branch = "renovation"}) {
  const acc = getBranchAccent(branch);
  const [plans, setPlans]           = useState([]);
  const [loading, setLoading]       = useState(true);
  const [editingPlan, setEditingPlan] = useState(null);
  const [showNew, setShowNew]       = useState(false);
  const [newName, setNewName]       = useState('');
  const [newChantier, setNewChantier] = useState('');
  const [creating, setCreating]     = useState(false);
  const [search, setSearch]         = useState('');
  const [filterChantier, setFilterChantier] = useState('all');
  const [toDelete, setToDelete]     = useState(null); // plan en attente de suppression
  const [deleting, setDeleting]     = useState(false);

  const loadPlans = async () => {
    setLoading(true);
    // Liste légère : on exclut le blob `data` (segments, symboles, surfaces…)
    // qui peut peser plusieurs Mo par plan. Il est chargé à la demande
    // quand l'utilisateur ouvre ou duplique un plan.
    const {data} = await supabase.from('plans')
      .select('id,name,chantier_id,thumbnail,updated_at')
      .order('updated_at',{ascending:false});
    setPlans(data||[]);
    setLoading(false);
  };

  // Récupère le blob `data` complet d'un plan donné (utilisé à l'ouverture
  // et à la duplication, après le chargement allégé de la liste).
  const fetchFullPlan = async (id) => {
    const {data} = await supabase.from('plans').select('*').eq('id', id).single();
    return data;
  };

  const openPlan = async (planFromList) => {
    if (planFromList.data) { setEditingPlan(planFromList); return; }
    const full = await fetchFullPlan(planFromList.id);
    if (full) setEditingPlan(full);
  };

  useEffect(()=>{ loadPlans(); },[]);

  const createPlan = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    const {data} = await supabase.from('plans').insert({
      name:newName.trim(), chantier_id:newChantier,
      data:{segments:[],symbols:[],viewport:{x:0,y:0,scale:1},threshold:0.5},
      thumbnail:'',
    }).select().single();
    if (data) { setPlans(p=>[data,...p]); setEditingPlan(data); }
    setNewName(''); setNewChantier(''); setShowNew(false); setCreating(false);
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    await supabase.from('plans').delete().eq('id', toDelete.id);
    setPlans(p => p.filter(x => x.id !== toDelete.id));
    setDeleting(false);
    setToDelete(null);
  };

  const onSave = (updated) => {
    setPlans(p=>p.map(x=>x.id===updated.id?updated:x));
  };

  if (editingPlan) return (
    <div className="plans-editeur" style={{flex:1,display:'flex',flexDirection:'column',minHeight:0,overflow:'hidden',width:'100%'}}>
      {/* Téléphone (tâche 13e) : l'éditeur reste entier (consultation, zoom,
          déplacement au doigt), mais le dessin précis se fait mieux à la
          souris : on le dit, sans rien retirer. */}
      <style>{`
        .plans-editeur .plans-editeur-avis { display: none; }
        @media (max-width: 767px) {
          .plans-editeur .plans-editeur-avis { display: block; }
        }
        ${cssLisibiliteMobile("plans-editeur")}
      `}</style>
      <div className="plans-editeur-avis" style={{flexShrink:0,padding:'8px 12px',background:'#1e2336',
        borderBottom:'1px solid rgba(255,255,255,0.08)',color:'#c8cfe0',fontSize:13,lineHeight:1.4}}>
        Plan consultable ici ; le dessin et les cotes sont plus confortables sur ordinateur.
      </div>
      <PlanEditorErrorBoundary onClose={()=>{ setEditingPlan(null); loadPlans(); }}>
        <PlanEditor plan={editingPlan} onSave={onSave}
          onClose={()=>{ setEditingPlan(null); loadPlans(); }}
          T={T} chantiers={chantiers}/>
      </PlanEditorErrorBoundary>
    </div>
  );

  // ── Filtrage ────────────────────────────────────────────────────────────────
  const plansFiltres = plans.filter(p => {
    if (filterChantier !== 'all' && p.chantier_id !== filterChantier) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      const ch = chantiers.find(c=>c.id===p.chantier_id);
      if (!p.name?.toLowerCase().includes(q) && !ch?.nom?.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  // ── Stats globales ──────────────────────────────────────────────────────────
  const stats = {
    total: plans.length,
    chantiers: new Set(plans.filter(p=>p.chantier_id).map(p=>p.chantier_id)).size,
    sansChantier: plans.filter(p=>!p.chantier_id).length,
  };

  return (
    <div className="page-padding plans-list" style={{flex:1,minHeight:0,overflowY:'auto',WebkitOverflowScrolling:'touch',padding:'24px 28px',background:T.bg}}>
      <style>{`
        @media(max-width:767px){
          .plans-list .plans-header{flex-direction:column;align-items:stretch!important}
          .plans-list .plans-filters > *{flex:1 1 100%!important}
          .plans-list .plan-card-actions{padding:8px 12px!important;gap:6px!important}
          .plans-list .plan-card-actions button{flex:1;font-size:12px!important;padding:7px 10px!important}
          .page-padding.plans-list{padding-bottom:110px!important}
        }
        ${cssLisibiliteMobile("plans-list")}
      `}</style>

      {/* ── Header ── */}
      <div className="plans-header" style={{display:'flex',alignItems:'center',justifyContent:'space-between',
        marginBottom:20,flexWrap:'wrap',gap:12}}>
        <div style={{display:'flex',alignItems:'center',gap:12}}>
          <div style={{
            width:36,height:36,borderRadius:RADIUS.md,
            background:acc.bg10,color:acc.accent,
            display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,
          }}>
            <Icon as={Ruler} size={20} strokeWidth={2}/>
          </div>
          <div>
            <div style={{fontSize:FONT.xl.size+4,fontWeight:800,color:T.text,letterSpacing:-0.3,marginBottom:2}}>Plans</div>
            <div style={{fontSize:FONT.xs.size+1,color:T.textMuted}}>Relevés DXF annotés par chantier</div>
          </div>
        </div>
        <button onClick={()=>setShowNew(true)} style={{
          display:'inline-flex',alignItems:'center',gap:6,
          background:acc.accent,color:acc.onAccent,border:'none',
          borderRadius:RADIUS.md,padding:'9px 16px',
          fontFamily:'inherit',fontSize:FONT.sm.size,fontWeight:800,cursor:'pointer',
        }}>
          <Icon as={Plus} size={14}/>
          Nouveau plan
        </button>
      </div>

      {/* ── Stats ── */}
      {!loading && plans.length > 0 && (
        <div style={{
          display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))',
          gap:10,marginBottom:14,
        }}>
          {[
            { label:'Total plans',     value:stats.total,        icon:Ruler,     color:acc.accent },
            { label:'Chantiers couverts', value:stats.chantiers, icon:Building2, color:'#5b9cf6' },
            { label:'Sans chantier',   value:stats.sansChantier, icon:Layers,    color:stats.sansChantier > 0 ? '#f5a623' : T.textMuted },
          ].map((s, i) => (
            <div key={i} style={{
              background:T.surface,border:`1px solid ${T.border}`,
              borderRadius:RADIUS.lg,padding:'12px 14px',
              display:'flex',alignItems:'center',gap:10,
            }}>
              <div style={{
                width:32,height:32,borderRadius:RADIUS.md,flexShrink:0,
                background:s.color + '18',color:s.color,
                display:'flex',alignItems:'center',justifyContent:'center',
              }}>
                <Icon as={s.icon} size={16} strokeWidth={2}/>
              </div>
              <div style={{minWidth:0}}>
                <div style={{fontSize:FONT.xl.size,fontWeight:800,color:T.text,letterSpacing:-.5,lineHeight:1}}>{s.value}</div>
                <div style={{fontSize:FONT.xs.size,color:T.textMuted,marginTop:3,fontWeight:600,letterSpacing:.3}}>{s.label}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Filtres ── */}
      {!loading && plans.length > 0 && (
        <div className="plans-filters" style={{
          display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',marginBottom:16,
          background:T.surface,border:`1px solid ${T.border}`,borderRadius:RADIUS.lg,padding:'10px 12px',
        }}>
          <div style={{position:'relative',flex:'1 1 200px',maxWidth:320}}>
            <Icon as={Search} size={13} color={T.textMuted}
              style={{position:'absolute',left:10,top:'50%',transform:'translateY(-50%)',pointerEvents:'none'}}/>
            <input value={search} onChange={e=>setSearch(e.target.value)}
              placeholder="Rechercher un plan…"
              style={{width:'100%',background:T.fieldBg||T.card,border:`1px solid ${T.fieldBorder||T.border}`,
                borderRadius:RADIUS.md,padding:'8px 10px 8px 30px',color:T.text,
                fontFamily:'inherit',fontSize:FONT.sm.size,outline:'none'}}/>
          </div>
          <select value={filterChantier} onChange={e=>setFilterChantier(e.target.value)}
            style={{background:T.fieldBg||T.card,border:`1px solid ${T.fieldBorder||T.border}`,
              borderRadius:RADIUS.md,padding:'8px 10px',color:T.text,
              fontFamily:'inherit',fontSize:FONT.sm.size,outline:'none',cursor:'pointer'}}>
            <option value="all">Tous les chantiers</option>
            {chantiers.map(c=><option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
          <div style={{marginLeft:'auto',fontSize:FONT.xs.size+1,color:T.textMuted,fontWeight:600}}>
            {plansFiltres.length} / {plans.length}
          </div>
        </div>
      )}

      {/* ── Modal Nouveau plan ── */}
      {showNew&&(
        <div onClick={()=>setShowNew(false)} className="fenetre-mobile-fond" style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.7)',zIndex:500,
          display:'flex',alignItems:'center',justifyContent:'center',padding:16,backdropFilter:'blur(4px)'}}>
          <div onClick={e=>e.stopPropagation()} className="fenetre-mobile" style={{background:T.modal,borderRadius:RADIUS.xl,
            padding:24,width:"100%",maxWidth:440,border:`1px solid ${T.border}`,
            boxShadow:'0 24px 60px rgba(0,0,0,0.5)'}}>
            <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:18}}>
              <div style={{width:32,height:32,borderRadius:RADIUS.md,background:acc.bg10,
                color:acc.accent,display:'flex',alignItems:'center',justifyContent:'center'}}>
                <Icon as={Ruler} size={16}/>
              </div>
              <div style={{fontSize:FONT.lg.size,fontWeight:800,color:T.text}}>Nouveau plan</div>
            </div>
            <div style={{marginBottom:14}}>
              <div style={{fontSize:FONT.xs.size,fontWeight:700,letterSpacing:1,textTransform:'uppercase',
                color:T.textMuted,marginBottom:6}}>Nom</div>
              <input value={newName} onChange={e=>setNewName(e.target.value)} autoFocus
                onKeyDown={e=>e.key==='Enter'&&createPlan()}
                placeholder="Ex: RDC — Alfred Falloux"
                style={{width:'100%',background:T.fieldBg,border:`1px solid ${T.fieldBorder}`,borderRadius:RADIUS.md,
                  padding:'10px 12px',color:T.text,fontFamily:'inherit',fontSize:FONT.sm.size,outline:'none'}}/>
            </div>
            <div style={{marginBottom:22}}>
              <div style={{fontSize:FONT.xs.size,fontWeight:700,letterSpacing:1,textTransform:'uppercase',
                color:T.textMuted,marginBottom:6}}>Chantier associé</div>
              <select value={newChantier} onChange={e=>setNewChantier(e.target.value)}
                style={{width:'100%',background:T.fieldBg,border:`1px solid ${T.fieldBorder}`,borderRadius:RADIUS.md,
                  padding:'10px 12px',color:T.text,fontFamily:'inherit',fontSize:FONT.sm.size,outline:'none',cursor:'pointer'}}>
                <option value="">— Aucun —</option>
                {chantiers.map(c=><option key={c.id} value={c.id}>{c.nom}</option>)}
              </select>
            </div>
            <div style={{display:'flex',gap:10,justifyContent:'flex-end'}}>
              <button onClick={()=>setShowNew(false)} style={{background:'transparent',border:`1px solid ${T.border}`,
                borderRadius:RADIUS.md,padding:'9px 18px',color:T.textSub,
                fontFamily:'inherit',fontSize:FONT.sm.size,cursor:'pointer'}}>Annuler</button>
              <button onClick={createPlan} disabled={creating||!newName.trim()} style={{
                display:'inline-flex',alignItems:'center',gap:6,
                background:acc.accent,color:acc.onAccent,border:'none',
                borderRadius:RADIUS.md,padding:'9px 20px',
                fontFamily:'inherit',fontSize:FONT.sm.size,fontWeight:800,cursor:'pointer',
                opacity:(!newName.trim()||creating)?0.5:1}}>
                <Icon as={Plus} size={13}/>
                {creating?'Création…':'Créer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal confirmation suppression ── */}
      {toDelete && (
        <div onClick={()=>!deleting && setToDelete(null)} className="fenetre-mobile-fond" style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.75)',zIndex:500,
          display:'flex',alignItems:'center',justifyContent:'center',padding:16,backdropFilter:'blur(4px)'}}>
          <div onClick={e=>e.stopPropagation()} className="fenetre-mobile" style={{
            background:T.modal,borderRadius:RADIUS.xl,
            padding:24,width:"100%",maxWidth:420,border:`1px solid ${T.border}`,
            boxShadow:'0 24px 60px rgba(0,0,0,0.5)'}}>
            <div style={{display:'flex',alignItems:'center',gap:12,marginBottom:14}}>
              <div style={{
                width:40,height:40,borderRadius:RADIUS.md,flexShrink:0,
                background:'rgba(224,92,92,0.12)',color:'#e15a5a',
                display:'flex',alignItems:'center',justifyContent:'center',
              }}>
                <Icon as={AlertTriangle} size={20} strokeWidth={2}/>
              </div>
              <div style={{fontSize:FONT.lg.size,fontWeight:800,color:T.text}}>Supprimer ce plan&nbsp;?</div>
            </div>
            <div style={{fontSize:FONT.sm.size,color:T.textSub,lineHeight:1.6,marginBottom:20}}>
              Le plan <strong style={{color:T.text}}>« {toDelete.name} »</strong> sera définitivement supprimé, ainsi que tous ses tracés, symboles et annotations.
              <br/><span style={{color:T.textMuted,fontSize:FONT.xs.size+1}}>Cette action est irréversible.</span>
            </div>
            <div style={{display:'flex',gap:10,justifyContent:'flex-end'}}>
              <button onClick={()=>setToDelete(null)} disabled={deleting}
                style={{background:'transparent',border:`1px solid ${T.border}`,
                  borderRadius:RADIUS.md,padding:'9px 18px',color:T.textSub,
                  fontFamily:'inherit',fontSize:FONT.sm.size,cursor:'pointer',
                  opacity:deleting?0.5:1}}>
                Annuler
              </button>
              <button onClick={confirmDelete} disabled={deleting}
                style={{
                  display:'inline-flex',alignItems:'center',gap:6,
                  background:'#e15a5a',color:'#fff',border:'none',
                  borderRadius:RADIUS.md,padding:'9px 18px',
                  fontFamily:'inherit',fontSize:FONT.sm.size,fontWeight:800,cursor:'pointer',
                  opacity:deleting?0.6:1}}>
                <Icon as={Trash2} size={13}/>
                {deleting ? 'Suppression…' : 'Supprimer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {loading&&<div style={{color:T.textMuted,fontSize:FONT.sm.size,padding:32}}>Chargement…</div>}

      {/* ── Empty state ── */}
      {!loading&&plans.length===0&&(
        <div style={{background:T.card,border:`1px dashed ${T.border}`,borderRadius:RADIUS.xl,
          padding:'48px 32px',textAlign:'center',maxWidth:540,margin:'0 auto'}}>
          <div style={{
            width:56,height:56,borderRadius:RADIUS.lg,
            background:acc.bg10,color:acc.accent,
            display:'inline-flex',alignItems:'center',justifyContent:'center',marginBottom:14,
          }}>
            <Icon as={Ruler} size={28} strokeWidth={1.5}/>
          </div>
          <div style={{fontSize:FONT.lg.size,fontWeight:700,marginBottom:8,color:T.text}}>Aucun plan pour l'instant</div>
          <div style={{fontSize:FONT.sm.size,color:T.textSub,lineHeight:1.7,marginBottom:22}}>
            Crée un plan, importe un fichier .DXF, et l'outil reliera automatiquement les points entre eux. Tu pourras ensuite ajouter des portes, fenêtres, annotations et exporter en PNG ou PDF.
          </div>
          <button onClick={()=>setShowNew(true)} style={{
            display:'inline-flex',alignItems:'center',gap:6,
            background:acc.accent,color:acc.onAccent,border:'none',
            borderRadius:RADIUS.md,padding:'11px 22px',
            fontFamily:'inherit',fontSize:FONT.sm.size,fontWeight:800,cursor:'pointer'}}>
            <Icon as={Plus} size={14}/>
            Créer mon premier plan
          </button>
        </div>
      )}

      {/* ── Empty filter result ── */}
      {!loading&&plans.length>0&&plansFiltres.length===0&&(
        <div style={{background:T.card,border:`1px dashed ${T.border}`,borderRadius:RADIUS.xl,
          padding:'32px 24px',textAlign:'center',color:T.textSub,fontSize:FONT.sm.size}}>
          Aucun plan ne correspond à ces filtres.
        </div>
      )}

      {/* ── Grille ── */}
      {!loading&&plansFiltres.length>0&&(
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(260px,1fr))',gap:14}}>
          {plansFiltres.map(plan=>{
            const ch=chantiers.find(c=>c.id===plan.chantier_id);
            const accentColor = ch?.couleur || T.border;
            return (
              <div key={plan.id} style={{background:T.surface,border:`1px solid ${T.border}`,
                borderRadius:RADIUS.xl,overflow:'hidden',transition:'all .15s',
                borderLeft:ch ? `4px solid ${accentColor}` : `1px solid ${T.border}`}}
                onMouseEnter={e=>{e.currentTarget.style.borderColor=acc.accent;e.currentTarget.style.transform='translateY(-2px)';e.currentTarget.style.boxShadow='0 8px 24px rgba(0,0,0,0.2)';}}
                onMouseLeave={e=>{e.currentTarget.style.borderColor=T.border;e.currentTarget.style.transform='none';e.currentTarget.style.boxShadow='none';}}>

                <div onClick={()=>openPlan(plan)} style={{cursor:'pointer',height:160,
                  background:T.card,overflow:'hidden',display:'flex',alignItems:'center',justifyContent:'center',
                  borderBottom:`1px solid ${T.sectionDivider||T.border}`}}>
                  {plan.thumbnail
                    ? <img src={plan.thumbnail} style={{width:'100%',height:'100%',objectFit:'contain'}} alt=""/>
                    : <div style={{textAlign:'center',color:T.textMuted}}>
                        <Icon as={ImageOff} size={36} strokeWidth={1.5}/>
                        <div style={{fontSize:FONT.xs.size+1,marginTop:6}}>Cliquer pour ouvrir</div>
                      </div>
                  }
                </div>

                <div style={{padding:'12px 14px'}}>
                  {ch ? (
                    <div style={{display:'inline-flex',alignItems:'center',gap:5,
                      background:accentColor+'22',border:`1px solid ${accentColor}55`,
                      borderRadius:RADIUS.sm,padding:'2px 8px',
                      fontSize:FONT.xs.size,fontWeight:700,color:accentColor,
                      marginBottom:6}}>
                      <Icon as={Building2} size={10}/>
                      {ch.nom}
                    </div>
                  ) : (
                    <div style={{display:'inline-flex',alignItems:'center',gap:5,
                      background:T.card,border:`1px dashed ${T.border}`,
                      borderRadius:RADIUS.sm,padding:'2px 8px',
                      fontSize:FONT.xs.size,fontWeight:600,color:T.textMuted,
                      marginBottom:6}}>
                      Sans chantier
                    </div>
                  )}
                  <div style={{fontSize:FONT.md.size,fontWeight:700,color:T.text,marginBottom:3,letterSpacing:-.1}}>{plan.name}</div>
                  <div style={{fontSize:FONT.xs.size,color:T.textMuted,marginTop:2}}>
                    Modifié {new Date(plan.updated_at).toLocaleDateString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}
                  </div>
                </div>

                <div className="plan-card-actions" style={{padding:'10px 14px',borderTop:`1px solid ${T.sectionDivider||T.border}`,
                  display:'flex',gap:6,justifyContent:'flex-end',flexWrap:'wrap'}}>
                  <button onClick={()=>openPlan(plan)} style={{
                    display:'inline-flex',alignItems:'center',gap:5,
                    background:acc.accent,color:acc.onAccent,border:'none',
                    borderRadius:RADIUS.md,padding:'6px 14px',
                    fontFamily:'inherit',fontSize:FONT.xs.size+1,fontWeight:800,cursor:'pointer'}}>
                    <Icon as={FolderOpen} size={12}/>
                    Ouvrir
                  </button>
                  <button onClick={async()=>{
                    const nom=prompt(`Nom du nouveau plan (copie de "${plan.name}") :`, `${plan.name} — copie`);
                    if(!nom?.trim()) return;
                    const src = plan.data ? plan : await fetchFullPlan(plan.id);
                    const srcData=src?.data||{};
                    const reId=arr=>(arr||[]).map(x=>({...x,id:Date.now()+Math.random(),
                      ...(x.points?{points:x.points.map(p=>({...p}))}:{})}));
                    const newData={
                      segments: reId(srcData.segments),
                      symbols:  reId(srcData.symbols),
                      cotes:    reId(srcData.cotes),
                      surfaces: reId(srcData.surfaces),
                      viewport: srcData.viewport,
                      threshold: srcData.threshold,
                      planRotation: srcData.planRotation||0,
                    };
                    const{data:created}=await supabase.from('plans').insert({
                      name:nom.trim(), chantier_id:'',
                      data:newData, thumbnail:plan.thumbnail||'',
                    }).select().single();
                    if(created){ setPlans(p=>[created,...p]); setEditingPlan(created); }
                  }} title="Dupliquer ce plan (avant/après, copie, variante…)" style={{
                    display:'inline-flex',alignItems:'center',gap:5,
                    background:T.card,border:`1px solid ${T.border}`,
                    borderRadius:RADIUS.md,padding:'6px 10px',color:T.textSub,
                    fontFamily:'inherit',fontSize:FONT.xs.size+1,cursor:'pointer'}}>
                    <Icon as={Copy} size={11}/>
                    Dupliquer
                  </button>
                  <button onClick={()=>setToDelete(plan)} title="Supprimer ce plan" style={{
                    display:'inline-flex',alignItems:'center',
                    background:'transparent',border:`1px solid rgba(224,92,92,0.3)`,
                    borderRadius:RADIUS.md,padding:'6px 9px',color:'#e05c5c',
                    fontFamily:'inherit',fontSize:FONT.xs.size+1,cursor:'pointer'}}>
                    <Icon as={Trash2} size={12}/>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default PagePlans;
export { PlanEditor, PlanEditorErrorBoundary };
