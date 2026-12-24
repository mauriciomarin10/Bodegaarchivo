(() => {
const sb = supabase.createClient(CONFIG.url, CONFIG.key);
const ok = r => { if (r.error) throw r.error; return r.data; };
let pendientes = 0;
async function escribir(q) { pendientes++; try { ok(await q); } finally { pendientes--; } }
async function todos(col) {
  let out = [];
  for (let i = 0; ; i += 1000) {
    const d = ok(await sb.from('registros').select('id,data').eq('coleccion', col).order('id').range(i, i + 999));
    out = out.concat(d);
    if (d.length < 1000) return out;
  }
}
const db = {
  collection: col => ({ onSnapshot(cb, err) {
    const cargar = async () => {
      if (pendientes) return;
      try { const d = await todos(col); if (!pendientes) cb({ docs: d.map(x => ({ id: x.id, data: () => x.data })) }); }
      catch (e) { err && err(e); }
    };
    cargar(); setInterval(cargar, 30000);
  } }),
  doc: ruta => {
    const [coleccion, id] = ruta.split('/');
    return {
      set: data => escribir(sb.from('registros').upsert({ coleccion, id, data })),
      delete: () => escribir(sb.from('registros').delete().match({ coleccion, id }))
    };
  }
};
const bucket = () => sb.storage.from('soportes');
const assets = {
  async upload(blob) { const id = crypto.randomUUID() + '.pdf'; ok(await bucket().upload(id, blob, { contentType: 'application/pdf' })); return { id }; },
  async delete(id) { ok(await bucket().remove([id])); }
};
const url = async id => ok(await bucket().createSignedUrl(id, 300)).signedUrl;

function entrar() {
  return new Promise(listo => {
    const f = document.createElement('form');
    f.style.cssText = 'position:fixed;inset:0;z-index:99;background:#e6e9e6;color:#1d2a2b;display:flex;flex-direction:column;justify-content:center;gap:10px;padding:24px;font:16px system-ui';
    f.innerHTML = '<h2>Ingresar</h2><input name="email" type="email" required placeholder="Correo" autocomplete="username"><input name="password" type="password" required placeholder="Contraseña" autocomplete="current-password"><button>Entrar</button><p role="status"></p>';
    f.querySelectorAll('input,button').forEach(e => e.style.cssText = 'font:inherit;padding:10px;max-width:360px');
    const msg = f.querySelector('p');
    async function revisar() {
      const { data } = await sb.auth.getSession();
      if (!data.session) return;
      const r = await sb.rpc('mi_rol');
      if (r.error || !r.data) { msg.textContent = 'Tu usuario no tiene acceso. Pide que lo autoricen.'; await sb.auth.signOut(); return; }
      f.remove();
      const salir = document.createElement('button');
      salir.textContent = 'Cerrar sesión';
      salir.onclick = async () => { await sb.auth.signOut(); location.reload(); };
      document.querySelector('main').prepend(salir);
      listo(r.data);
    }
    f.onsubmit = async e => {
      e.preventDefault(); msg.textContent = 'Ingresando…';
      const r = await sb.auth.signInWithPassword(Object.fromEntries(new FormData(f)));
      if (r.error) msg.textContent = 'No fue posible ingresar. Revisa correo y contraseña.'; else revisar();
    };
    document.body.append(f); revisar();
  });
}
window.SB = { db, assets, url, entrar };
})();
