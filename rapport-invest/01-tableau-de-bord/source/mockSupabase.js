// Faux client Supabase : renvoie des données FICTIVES (aucun accès à la vraie base).
import { FIXTURES } from "./fixtures.js";
function builder(table) {
  let single = false;
  const filtres = [];
  const res = () => {
    let rows = FIXTURES[table];
    if (rows === undefined) rows = [];
    if (Array.isArray(rows)) rows = rows.filter(r => filtres.every(f => f(r)));
    const data = single ? (Array.isArray(rows) ? rows[0] ?? null : rows) : rows;
    return Promise.resolve({ data, error: null, count: Array.isArray(rows) ? rows.length : 0 });
  };
  const p = new Proxy(function () {}, {
    get(_, prop) {
      if (prop === "then") return (a, b) => res().then(a, b);
      if (prop === "catch") return (b) => res().catch(b);
      if (prop === "single" || prop === "maybeSingle") return () => { single = true; return p; };
      if (prop === "range") return (a, b) => { filtres.push(((n) => () => n++ >= a && n <= b + 1)(0)); return p; };
      if (prop === "eq") return (k, v) => { if (!k.includes("->")) filtres.push(r => !(k in r) || String(r[k]) === String(v)); return p; };
      if (prop === "neq") return (k, v) => { filtres.push(r => r[k] !== v); return p; };
      if (prop === "in") return (k, vs) => { filtres.push(r => !(k in r) || vs.map(String).includes(String(r[k]))); return p; };
      if (prop === "is") return (k, v) => { filtres.push(r => (r[k] ?? null) === v); return p; };
      return () => p;
    },
  });
  return p;
}
const channel = () => { const c = { on: () => c, subscribe: () => c, unsubscribe: () => {} }; return c; };
export const supabase = {
  from: builder,
  rpc: () => Promise.resolve({ data: null, error: null }),
  channel, removeChannel: () => {}, removeAllChannels: () => {},
  auth: {
    getSession: async () => ({ data: { session: null } }),
    getUser: async () => ({ data: { user: { id: "u-matthieu", email: "matthieu@exemple.fr" } } }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
  },
  functions: { invoke: async () => ({ data: null, error: null }) },
  storage: { from: () => ({ list: async () => ({ data: [], error: null }), getPublicUrl: () => ({ data: { publicUrl: "" } }), createSignedUrl: async () => ({ data: null }) }) },
};
export async function invoquerFonction() { return null; }
export default supabase;
export function getClientId() { return "maquette"; }
export function estUrlPdf(url) { return typeof url === "string" && /\.pdf(?:$|[?#])/i.test(url); }
export function photoTransform(url) { return url; }
