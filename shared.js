/* Capa de colaboración en la nube para Campamento Los Pinos.
   Requiere Supabase JS v2 y config.js. */
(() => {
  const css = `
  .app{display:none}
  #lpAuth{min-height:100vh;display:grid;place-items:center;padding:24px;background:linear-gradient(145deg,#102d25,#173e32 60%,#47735d);font-family:'DM Sans',sans-serif;color:#26342c}
  #lpAuth .auth-card{width:min(440px,100%);background:#fffefa;border-radius:18px;padding:30px;box-shadow:0 25px 80px #0004}
  #lpAuth .auth-brand{display:flex;align-items:center;gap:12px;margin-bottom:24px;color:#102d25}
  #lpAuth .auth-mark{width:46px;height:46px;border-radius:12px;background:#e8efdc;display:grid;place-items:center;font-size:24px}
  #lpAuth h1{font:800 23px Manrope,sans-serif;margin:0;color:#102d25}
  #lpAuth p{font-size:13px;color:#778178;line-height:1.55}
  #lpAuth label{display:block;font-size:11px;font-weight:700;margin:13px 0 6px;color:#526057}
  #lpAuth input{width:100%;padding:12px;border:1px solid #e5e7dd;border-radius:9px;background:white;font:14px 'DM Sans',sans-serif}
  #lpAuth button{width:100%;border:0;border-radius:9px;padding:12px 15px;background:#173e32;color:white;font-weight:700;margin-top:17px;cursor:pointer}
  #lpAuth button:disabled{opacity:.5;cursor:wait}
  #lpAuth .auth-error{color:#a45151;min-height:18px;font-size:12px;margin-top:10px}
  #lpAuth .auth-foot{font-size:10px;color:#899289;margin-top:18px}
  #lpUserBar{display:flex;align-items:center;gap:9px;flex-wrap:wrap;font-size:11px;color:#526057}
  #lpUserBar button{border:1px solid #e5e7dd;border-radius:8px;background:#fffefa;padding:8px 10px;color:#173e32;font-weight:700;cursor:pointer}
  #lpSync{font-size:10px;color:#47735d}
  #lpImportInput{display:none}
  `;
  const style = document.createElement('style'); style.textContent = css; document.head.append(style);
  const auth = document.createElement('section'); auth.id='lpAuth'; auth.innerHTML = `
    <div class="auth-card"><div class="auth-brand"><div class="auth-mark">🌲</div><div><h1>Campamento Los Pinos</h1><div style="font-size:11px;color:#778178;margin-top:3px">Distribución compartida de cabañas</div></div></div>
    <p>Ingresa con tu cuenta personal para consultar y gestionar la distribución autorizada.</p>
    <form id="lpLogin"><label for="lpEmail">Correo electrónico</label><input id="lpEmail" type="email" autocomplete="username" required placeholder="nombre@correo.com"><label for="lpPassword">Contraseña</label><input id="lpPassword" type="password" autocomplete="current-password" required placeholder="Tu contraseña"><button id="lpLoginBtn" type="submit">Iniciar sesión</button><div id="lpAuthError" class="auth-error" role="alert"></div></form>
    <div class="auth-foot">Acceso privado del equipo de logística. Las cuentas son creadas por el administrador.</div></div>`;
  document.body.prepend(auth);
  const userBar = document.createElement('div'); userBar.id='lpUserBar'; userBar.innerHTML = `<span id="lpIdentity"></span><span id="lpRole"></span><span id="lpSync">● Conectando…</span><button id="lpExport">Exportar respaldo</button><button id="lpImport" style="display:none">Importar respaldo</button><button id="lpLogout">Cerrar sesión</button><input id="lpImportInput" type="file" accept="application/json,.json">`;
  const topbar = document.querySelector('.topbar'); if (topbar) { topbar.append(userBar); }

  const cfgUrl = window.LOS_PINOS_SUPABASE_URL || '';
  const cfgKey = window.LOS_PINOS_SUPABASE_ANON_KEY || '';
  let sb=null, currentUser=null, currentRole=null, remoteVersion=0, saving=false, pendingSave=false, channel=null;
  const authError = msg => { const el=document.getElementById('lpAuthError'); if(el) el.textContent=msg||''; };
  const syncLabel = msg => { const el=document.getElementById('lpSync'); if(el) el.textContent=msg; };
  const toast = msg => { if(typeof showActionToast==='function') showActionToast(msg); else alert(msg); };
  const setMode = () => {
    state.locked = currentRole !== 'admin';
    if (typeof render==='function') render();
    const imp=document.getElementById('lpImport'); if(imp) imp.style.display=currentRole==='admin'?'inline-block':'none';
    const side=document.getElementById('sideAccess'); if(side && currentRole!=='admin') side.style.display='none';
  };
  const normalizeState = value => {
    if(!value || !Array.isArray(value.cabins) || !Array.isArray(value.people)) throw new Error('El archivo no tiene el formato esperado (cabins y people).');
    const clean=structuredClone(value); delete clean.locked; delete clean.adminPassword;
    if(!clean.campName) clean.campName='Campamento Los Pinos';
    return clean;
  };
  async function refreshState(showToast=false) {
    const {data,error}=await sb.from('camp_state').select('state_json,version,updated_by').eq('id',1).single();
    if(error) throw error;
    state=normalizeState(data.state_json); remoteVersion=Number(data.version)||1; setMode();
    if(showToast) toast('La distribución se actualizó desde otro dispositivo.');
  }
  async function saveSharedState() {
    if(!sb || !currentUser || !currentRole) return;
    if(saving){pendingSave=true;return;}
    saving=true; syncLabel('● Guardando…');
    try {
      const snapshot=structuredClone(state); delete snapshot.locked;
      const {data,error}=await sb.rpc('save_camp_state',{p_state:snapshot,p_expected_version:remoteVersion});
      if(error) throw error;
      const row=Array.isArray(data)?data[0]:data;
      if(row && row.new_version) remoteVersion=Number(row.new_version);
      syncLabel('● Sincronizado');
    } catch(err) {
      console.error(err); syncLabel('● Error al sincronizar');
      if(String(err.message||'').toLowerCase().includes('version') || String(err.message||'').toLowerCase().includes('conflict')) {
        try { await refreshState(false); toast('Otro integrante modificó la distribución. Se cargó la versión más reciente; revisa y vuelve a aplicar tu cambio si hace falta.'); } catch(e){ toast('No se pudo actualizar la versión compartida: '+e.message); }
      } else toast('No se pudo guardar en la nube: '+(err.message||'Error desconocido'));
    } finally {
      saving=false;
      if(pendingSave){pendingSave=false;saveSharedState();}
    }
  }
  // Sustituye el guardado local por persistencia compartida; localStorage deja de ser la fuente oficial.
  window.save = function(){ if(typeof render==='function') render(); saveSharedState(); };
  // El acceso administrativo se deriva del rol autenticado, no de la antigua clave local.
  window.openAdmin = function(){ if(currentRole==='admin'){state.locked=false;render();} else toast('Tu cuenta tiene permisos de colaborador.'); };
  window.lockAdmin = function(){ state.locked=true; render(); };
  window.loginAdmin = function(){ if(currentRole==='admin'){state.locked=false;closeModal();render();} else toast('Tu cuenta no tiene permisos de administrador.'); };
  window.resetDemo = function(){ toast('El restablecimiento de la demo está deshabilitado en la versión compartida para proteger los datos reales.'); };
  window.openSettings = function(){
    if(currentRole!=='admin'){toast('Solo el administrador puede cambiar la configuración.');return;}
    openModal(`<h2>Configuración</h2><p class="sub">Actualiza el nombre que identifica al campamento en la plataforma compartida.</p><form id="sharedSettingsForm"><div class="field"><label for="sharedCampName">Nombre del campamento</label><input id="sharedCampName" name="campName" required maxlength="60" value="${esc(state.campName||'Campamento Los Pinos')}"></div><div class="form-error" id="sharedSettingsError"></div><div class="admin-note">Las contraseñas y las cuentas se administran mediante el acceso seguro de Supabase; no se guardan dentro de la distribución.</div><div class="modal-actions"><button type="button" class="btn soft" onclick="closeModal()">Cancelar</button><button class="btn primary">Guardar cambios</button></div></form>`);
    document.getElementById('sharedSettingsForm').onsubmit=e=>{e.preventDefault();const name=e.currentTarget.elements.campName.value.trim();if(!name){document.getElementById('sharedSettingsError').textContent='Escribe el nombre del campamento.';return;}state.campName=name;closeModal();save();};
  };
  const originalRenderForShared = window.render;
  window.render = function(){ originalRenderForShared(); document.querySelectorAll('#peopleAdminTools button').forEach(b=>{if((b.textContent||'').includes('Restablecer demo')) b.remove();}); };

  async function startSession(session) {
    currentUser=session.user;
    const {data:profile,error:profileError}=await sb.from('profiles').select('role,display_name').eq('user_id',currentUser.id).single();
    if(profileError || !profile) throw new Error('Tu usuario todavía no tiene un perfil autorizado. Contacta al administrador.');
    currentRole=profile.role;
    await refreshState(false);
    document.getElementById('lpAuth').style.display='none';
    document.querySelector('.app').style.display='block';
    document.getElementById('lpIdentity').textContent=profile.display_name || currentUser.email;
    document.getElementById('lpRole').textContent=currentRole==='admin'?'· Administrador':'· Colaborador';
    setMode();
    if(channel) await sb.removeChannel(channel);
    channel=sb.channel('camp-state-live').on('postgres_changes',{event:'UPDATE',schema:'public',table:'camp_state',filter:'id=eq.1'},payload=>{
      if(payload.new && payload.new.updated_by!==currentUser.id){
        state=normalizeState(payload.new.state_json); remoteVersion=Number(payload.new.version)||remoteVersion; setMode(); toast('Distribución actualizada por otro integrante.'); syncLabel('● Sincronizado');
      }
    }).subscribe(status=>{ if(status==='SUBSCRIBED') syncLabel('● En línea'); else if(status==='CHANNEL_ERROR') syncLabel('● Sin conexión en tiempo real'); });
  }
  async function login(email,password) {
    const btn=document.getElementById('lpLoginBtn'); btn.disabled=true;btn.textContent='Verificando…';authError('');
    try { const {data,error}=await sb.auth.signInWithPassword({email,password}); if(error) throw error; await startSession(data.session); }
    catch(err){authError(err.message||'No fue posible iniciar sesión.'); if(sb) await sb.auth.signOut();}
    finally{btn.disabled=false;btn.textContent='Iniciar sesión';}
  }
  document.getElementById('lpLogin').addEventListener('submit',e=>{e.preventDefault();login(document.getElementById('lpEmail').value.trim(),document.getElementById('lpPassword').value);});
  document.getElementById('lpLogout').addEventListener('click',async()=>{if(channel)await sb.removeChannel(channel);await sb.auth.signOut();currentUser=null;currentRole=null;document.querySelector('.app').style.display='none';document.getElementById('lpAuth').style.display='grid';authError('');});
  document.getElementById('lpExport').addEventListener('click',()=>{const blob=new Blob([JSON.stringify({...state,locked:true},null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='respaldo-distribucion-cabanas.json';a.click();URL.revokeObjectURL(a.href);});
  document.getElementById('lpImport').addEventListener('click',()=>document.getElementById('lpImportInput').click());
  document.getElementById('lpImportInput').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;if(currentRole!=='admin'){toast('Solo el administrador puede importar datos.');return;}try{const parsed=normalizeState(JSON.parse(await file.text()));if(!confirm('La importación reemplazará la distribución compartida actual. ¿Deseas continuar?'))return;state=parsed;state.locked=false;await saveSharedState();render();toast('Respaldo importado.');}catch(err){alert('No se pudo importar el archivo: '+err.message);}finally{e.target.value='';}});

  async function boot(){
    if(!cfgUrl.startsWith('https://') || !cfgKey || cfgKey.includes('PEGA_AQUI')) { authError('Falta configurar Supabase. Completa config.js siguiendo la guía incluida en la carpeta.'); return; }
    if(!window.supabase?.createClient){authError('No se pudo cargar el cliente de conexión. Revisa tu conexión a Internet.');return;}
    sb=window.supabase.createClient(cfgUrl,cfgKey);
    const {data:{session}}=await sb.auth.getSession();
    if(session){try{await startSession(session);}catch(err){await sb.auth.signOut();authError(err.message);}}
    sb.auth.onAuthStateChange((event,sessionNow)=>{if(event==='SIGNED_OUT'){document.querySelector('.app').style.display='none';document.getElementById('lpAuth').style.display='grid';} });
  }
  boot().catch(err=>{console.error(err);authError(err.message||'Error al iniciar la aplicación.');});
})();
