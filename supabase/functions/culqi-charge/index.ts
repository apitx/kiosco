// ============================================================
// Supabase Edge Function: culqi-charge
// Cobra una tarjeta usando la API de Culqi.
// La llave SECRETA vive solo aquí (variable de entorno), nunca en el navegador.
// ============================================================
import { serve } from "https://deno.land/std@0.203.0/http/server.ts";

const CULQI_SECRET_KEY = Deno.env.get("CULQI_SECRET_KEY");

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
};

serve(async (req) => {
    if (req.method === "OPTIONS") {
        return new Response("ok", { headers: corsHeaders });
    }

    if (!CULQI_SECRET_KEY) {
        return new Response(
            JSON.stringify({ success: false, error: "Falta configurar CULQI_SECRET_KEY en Supabase" }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
    }

    try {
        const { token, amount, email } = await req.json();

        if (!token || !amount) {
            return new Response(
                JSON.stringify({ success: false, error: "Faltan datos (token o amount)" }),
                { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
            );
        }

        const culqiRes = await fetch("https://api.culqi.com/v2/charges", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${CULQI_SECRET_KEY}`,
            },
            body: JSON.stringify({
                amount: Math.round(amount), // céntimos: S/ 25.50 -> 2550
                currency_code: "PEN",
                email: email || "cliente@kiosco.pe",
                source_id: token,
            }),
        });

        const data = await culqiRes.json();

        if (!culqiRes.ok) {
            return new Response(
                JSON.stringify({
                    success: false,
                    error: data.user_message || data.merchant_message || "Pago rechazado por el banco",
                }),
                { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
            );
        }

        return new Response(
            JSON.stringify({ success: true, charge_id: data.id }),
            { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
    } catch (err) {
        return new Response(
            JSON.stringify({ success: false, error: String(err) }),
            { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
    }
});
