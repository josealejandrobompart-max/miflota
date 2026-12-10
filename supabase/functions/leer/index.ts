// MiFlota · lectura de comprobantes, matrículas, licencias y reportes SICOF con Claude.
// Clave guardada como secreto ANTHROPIC_API_KEY en Supabase (nunca va dentro de la app).
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const resp = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    // solo miembros con permiso de escritura
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: rol } = await sb.rpc('mi_rol');
    if (rol !== 'admin' && rol !== 'editor') return resp({ error: 'Sin permiso' }, 403);

    const { prompt, images = [] } = await req.json();
    if (!prompt || typeof prompt !== 'string' || prompt.length > 200000) return resp({ error: 'Pedido no válido' }, 400);
    const content: unknown[] = images.slice(0, 4).map((i: { type: string; data: string }) =>
      i.type === 'application/pdf'
        ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: i.data } }
        : { type: 'image', source: { type: 'base64', media_type: i.type || 'image/jpeg', data: i.data } });
    content.push({ type: 'text', text: prompt + '\n\nResponde únicamente con el JSON, sin texto adicional.' });

    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': Deno.env.get('ANTHROPIC_API_KEY')!, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: Deno.env.get('CLAUDE_MODEL') || 'claude-sonnet-5-5', max_tokens: 4000, messages: [{ role: 'user', content }] }),
    });
    const j = await r.json();
    if (!r.ok) return resp({ error: j?.error?.message || 'Error de Claude' }, 502);
    const txt = (j.content || []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('');
    const m = txt.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (!m) return resp({ error: 'Claude no devolvió datos' }, 502);
    return resp({ json: JSON.parse(m[0]) });
  } catch (e) {
    return resp({ error: String((e as Error)?.message || e) }, 500);
  }
});
