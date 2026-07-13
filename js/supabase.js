// ============================================================
// js/supabase.js
// Configura aquí tus credenciales de Supabase
// ============================================================
//
// Dónde encontrar estos valores:
//   Supabase Dashboard → tu proyecto → Settings → API
//   - Project URL  →  SUPABASE_URL
//   - anon public  →  SUPABASE_ANON_KEY
//

const SUPABASE_URL      = 'https://bkxreeveveazzmpxamtc.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_ytZ42rK9Rr0RGTNkNYCQ8Q_eaMXc51C';

// Cliente liviano sin SDK (fetch puro)
export const supabase = {
    url: SUPABASE_URL,
    key: SUPABASE_ANON_KEY,

    // Headers comunes para todas las peticiones
    headers() {
        return {
            'Content-Type': 'application/json',
            'apikey': this.key,
            'Authorization': `Bearer ${this.key}`,
            'Prefer': 'return=representation'
        };
    },

    // GET  — select con filtros opcionales (ej: '?status=eq.pending&order=created_at.desc')
    async get(table, query = '') {
        const res = await fetch(`${this.url}/rest/v1/${table}${query}`, {
            headers: { ...this.headers(), 'Prefer': 'return=representation' }
        });
        if (!res.ok) throw await res.json();
        return res.json();
    },

    // POST — insert, devuelve el registro creado
    async post(table, body) {
        const res = await fetch(`${this.url}/rest/v1/${table}`, {
            method: 'POST',
            headers: this.headers(),
            body: JSON.stringify(body)
        });
        if (!res.ok) throw await res.json();
        const data = await res.json();
        return Array.isArray(data) ? data[0] : data;
    },

    // PATCH — update por filtro (ej: '?id=eq.5')
    async patch(table, query, body) {
        const res = await fetch(`${this.url}/rest/v1/${table}${query}`, {
            method: 'PATCH',
            headers: this.headers(),
            body: JSON.stringify(body)
        });
        if (!res.ok) throw await res.json();
        const data = await res.json();
        return Array.isArray(data) ? data[0] : data;
    },

    // DELETE — eliminar por filtro (ej: '?id=eq.5')
    async delete(table, query) {
        const res = await fetch(`${this.url}/rest/v1/${table}${query}`, {
            method: 'DELETE',
            headers: this.headers()
        });
        if (!res.ok) throw await res.json();
        return true;
    },

    // RPC — llama una función de la base de datos (ej: verify_admin_login)
    async rpc(fnName, params = {}) {
        const res = await fetch(`${this.url}/rest/v1/rpc/${fnName}`, {
            method: 'POST',
            headers: this.headers(),
            body: JSON.stringify(params)
        });
        if (!res.ok) throw await res.json();
        return res.json();
    }
};
