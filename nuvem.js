/* Ligação do Modo Líder com o banco de dados (Supabase) */
(() => {
const C = window.MODO_LIDER || {};
if (!/^https?:\/\/.+/.test(C.url || '') || (C.chave || '').length < 20 || !window.supabase) return;
const sb = supabase.createClient(C.url.replace(/\/+$/, ''), C.chave);
const T = 'registros', B = 'criativos', subs = [];
let writing = 0, stale = new Set(), recovery = false, open = null;

async function rows(col) {
  let r = [], f = 0;
  for (;;) {
    const { data, error } = await sb.from(T).select('id,data').eq('col', col).order('id').range(f, f + 999);
    if (error) throw error;
    r = r.concat(data);
    if (data.length < 1000) return r;
    f += 1000;
  }
}
async function refresh(col) {
  if (writing) { stale.add(col); return; }
  const list = subs.filter(s => s.col === col);
  if (!list.length) return;
  try {
    const r = await rows(col);
    if (writing) { stale.add(col); return; }
    list.forEach(s => s.cb(r));
  } catch (e) { list.forEach(s => s.err && s.err(e)); }
}
const timers = {};
const soon = col => { clearTimeout(timers[col]); timers[col] = setTimeout(() => refresh(col), 250); };
async function write(fn) {
  writing++;
  try { const { error } = await fn(); if (error) throw error; }
  finally { writing--; if (!writing) { const s = [...stale]; stale.clear(); s.forEach(soon); } }
}
const save = (col, id, data) => write(() => sb.from(T).upsert({ col, id, data, atualizado_em: new Date().toISOString() }));
const wrap = d => ({ id: d.id, exists: true, data: () => d.data });
const db = {
  collection: col => ({ onSnapshot(cb, err) { subs.push({ col, cb: r => cb({ docs: r.map(wrap) }), err }); refresh(col); } }),
  doc(path) {
    const [col, id] = path.split('/');
    return {
      set: o => save(col, id, o),
      delete: () => write(() => sb.from(T).delete().eq('col', col).eq('id', id)),
      onSnapshot(cb, err) { subs.push({ col, cb: r => { const d = r.find(x => x.id === id); cb(d ? wrap(d) : { exists: false }); }, err }); refresh(col); }
    };
  }
};
const code = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b & 31]).join('');
const assets = {
  async upload(f) {
    const ext = (/\.([a-z0-9]{2,5})$/i.exec(f.name) || ['', 'bin'])[1].toLowerCase();
    const id = code(24) + '.' + ext;
    const { error } = await sb.storage.from(B).upload(id, f, { contentType: f.type, cacheControl: '31536000' });
    if (error) throw new Error(/exceeded|too large/i.test(error.message) ? 'Arquivo grande demais: o limite é 50 MB.' : 'Não foi possível enviar: ' + error.message);
    return { id };
  }
};
function live() {
  sb.channel('registros').on('postgres_changes', { event: '*', schema: 'public', table: T }, p => {
    const col = (p.new && p.new.col) || (p.old && p.old.col);
    if (col) soon(col);
  }).subscribe();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) new Set(subs.map(s => s.col)).forEach(soon); });
}

/* ---------- entrada ---------- */
const box = () => document.getElementById('login');
const say = (t, good) => { const e = document.getElementById('lgmsg'); e.textContent = t; e.style.color = good ? 'var(--lime)' : 'var(--red)'; };
const friendly = e => /invalid login/i.test(e.message) ? 'E-mail ou senha incorretos.' : /fetch|network/i.test(e.message) ? 'Sem conexão. Confira a internet e tente de novo.' : /rate limit/i.test(e.message) ? 'Muitas tentativas. Espere alguns minutos.' : e.message;
async function check() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return false;
  const { data, error } = await sb.rpc('sou_equipe');
  if (error) throw error;
  if (!data) { await sb.auth.signOut(); throw new Error('Este usuário não faz parte da equipe.'); }
  return true;
}
sb.auth.onAuthStateChange(ev => {
  if (ev === 'PASSWORD_RECOVERY') { recovery = true; setTimeout(() => window.ML.askPassword && window.ML.askPassword(), 600); }
  if (ev === 'SIGNED_OUT' && open === true) location.reload();
});
const entry = (async () => {
  let ok = false, msg = '';
  try { ok = await check(); } catch (e) { msg = friendly(e); }
  if (!ok) await new Promise(done => {
    const b = box(); b.hidden = false; document.body.classList.add('locked');
    if (msg) say(msg);
    b.querySelector('form').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target, bt = f.querySelector('button[type=submit]');
      bt.disabled = true; say('Entrando…', true);
      try {
        const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.senha.value });
        if (error) throw error;
        await check(); f.senha.value = ''; done();
      } catch (er) { say(friendly(er)); }
      bt.disabled = false;
    });
    document.getElementById('lgforgot').addEventListener('click', async () => {
      const em = b.querySelector('[name=email]').value.trim();
      if (!em) { say('Digite o seu e-mail primeiro.'); return; }
      const { error } = await sb.auth.resetPasswordForEmail(em, { redirectTo: location.href.split('#')[0] });
      say(error ? friendly(error) : 'Enviamos um link para o seu e-mail.', !error);
    });
  });
  box().hidden = true; document.body.classList.remove('locked');
  open = true; live();
})();

window.ML = {
  async use(k) { await entry; return k === 'db' ? db : assets; },
  url: id => sb.storage.from(B).getPublicUrl(id).data.publicUrl,
  drop: id => sb.storage.from(B).remove([id]).catch(() => {}),
  code: () => code(12),
  async importar(list) {
    for (let i = 0; i < list.length; i += 200)
      await write(() => sb.from(T).upsert(list.slice(i, i + 200), { onConflict: 'col,id', ignoreDuplicates: true }));
    ['clients', 'items', 'plans', 'leads', 'settings'].forEach(soon);
  },
  async senha(p) { const { error } = await sb.auth.updateUser({ password: p }); if (error) throw error; },
  sair: () => sb.auth.signOut()
};
})();
