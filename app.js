(() => {
  const API = '/api/admin';
  const $ = (s) => document.querySelector(s);
  const S = { admin:false, tok:'', content:{}, base:{}, changes:{}, images:{}, timer:null, saving:false,
              lastSave:null, gh:null, stat:null, hist:null, tab:'edit', ui:null };

  const imgSrc = (v) => (/^assets\/img\/[a-z0-9_-]+\.jpg$/i.test(v) ? '/api/img?p='+encodeURIComponent(v) : v);
  const nChanges = () => Object.keys(S.changes).length;

  /* ---------- petits outils ---------- */
  function h(tag, props, ...kids){
    const el = document.createElement(tag);
    for (const [k,v] of Object.entries(props||{})){
      if (k==='class') el.className = v;
      else if (k.startsWith('on')) el[k] = v;
      else if (v===true) el.setAttribute(k,'');
      else if (v!==false && v!=null) el.setAttribute(k,v);
    }
    for (const c of kids.flat()){ if (c==null || c===false) continue; el.append(c); }
    return el;
  }
  const clip = (s, n=90) => { s = String(s ?? ''); return s.length>n ? s.slice(0,n-1)+'…' : s; };
  // Montre seulement la zone modifiée (avec un peu de contexte), même dans un long paragraphe
  function around(bef, aft){
    bef = String(bef ?? ''); aft = String(aft ?? '');
    let p=0; while(p<bef.length && p<aft.length && bef[p]===aft[p]) p++;
    let s=0; while(s<bef.length-p && s<aft.length-p && bef[bef.length-1-s]===aft[aft.length-1-s]) s++;
    const st=Math.max(0,p-30);
    const cut=(str)=>{ const e=Math.min(str.length,str.length-s+30); return (st>0?'…':'')+str.slice(st,e)+(e<str.length?'…':''); };
    return [cut(bef), cut(aft)];
  }
  const fmt = (ts) => new Date(ts).toLocaleString('fr-FR',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});
  function ago(ts){
    const s = Math.max(0, Math.round((Date.now()-ts)/1000));
    if (s<45) return "à l'instant";
    if (s<3600) return 'il y a '+Math.round(s/60)+' min';
    if (s<86400) return 'il y a '+Math.round(s/3600)+' h';
    return fmt(ts);
  }

  /* libellés lisibles pour les champs (ex. cmd2_role → « Commandement 2 · rôle ») */
  const PRE = { hero:'Accueil · bandeau', forces:'Accueil · forces', force:'Accueil · force', stat:'Accueil · chiffre', cmd:'Commandement',
    oath:'Engagement', scr:'Dossier', art:'Archives', doc:'Archives · document', nav:'Menu', brand:'Marque', logo:'Logo', footer:'Pied de page',
    grundlagen:'Fondamentaux', kommando:'Commandement', archiv:'Archives', taktik:'Tactiques' };
  const SUF = { t:'titre', p:'texte', n:'numéro', l:'légende', img:'image', btn:'bouton', btn1:'bouton 1', btn2:'bouton 2', tag:'étiquette',
    title:'titre', title1:'titre 1', title2:'titre 2', text:'texte', kicker:'sur-titre', kick:'sur-titre', name:'nom', rank:'grade', role:'rôle',
    sub:'sous-titre', intro:'introduction', eng:'engagement', o:'sur-titre', s:'sous-titre' };
  function label(key){
    const parts = key.split('_'), m = parts[0].match(/^([a-z]+?)(\d+)?$/i);
    const head = m ? (PRE[m[1]] || m[1]) + (m[2] ? ' '+m[2] : '') : parts[0];
    const rest = parts.slice(1).map(p => {
      let x;
      if (SUF[p]) return SUF[p];
      if ((x = p.match(/^s(\d+)$/))) return 'section '+x[1];
      if ((x = p.match(/^p(\d+)$/))) return 'paragraphe '+x[1];
      if ((x = p.match(/^h(\d+)$/))) return 'titre '+x[1];
      if ((x = p.match(/^toc(\d+)$/))) return 'sommaire '+x[1];
      if ((x = p.match(/^q(\d+)$/))) return 'citation '+x[1];
      return /^\d+$/.test(p) ? 'ligne '+p : p;
    });
    return [head, ...rest].join(' · ');
  }

  /* ---------- appels serveur ---------- */
  async function call(payload){
    const r = await fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:S.tok,...payload})});
    let data={}; try{ data=await r.json(); }catch(e){}
    if (r.status===401 && S.admin){ leaveAdmin(true); throw new Error('Session expirée.'); }
    if (!r.ok) throw new Error(data.error || ('Erreur '+r.status));
    return data;
  }

  async function load(){
    try{
      let r = await fetch('/api/content',{cache:'no-store'});
      if(!r.ok) r = await fetch('content.json?'+Date.now());
      S.content = await r.json();
    }catch(e){ /* le contenu par défaut du HTML reste affiché */ }
    document.querySelectorAll('[data-edit]').forEach(el=>{ const v=S.content[el.dataset.edit]; if(v!==undefined) el.textContent=v; S.base[el.dataset.edit]=el.textContent; });
    document.querySelectorAll('[data-img]').forEach(el=>{ const v=S.content[el.dataset.img]; if(v) el.src=imgSrc(v); S.base[el.dataset.img]=v || el.getAttribute('src'); });
  }

  /* ---------- connexion ---------- */
  const dlg=$('#loginDlg');
  document.querySelectorAll('.adminBtn').forEach(b=>b.onclick=()=>{ dlg.hidden=false; $('#pw').value=''; $('#loginMsg').textContent=''; $('#pw').focus(); });
  $('#loginCancel').onclick=()=>{ dlg.hidden=true; };
  $('#loginForm').onsubmit=async(e)=>{
    e.preventDefault();
    const pw=$('#pw').value;
    $('#loginMsg').textContent='Vérification…';
    try{
      const r=await call({action:'login',password:pw});
      $('#pw').value=''; S.tok=r.token; dlg.hidden=true;
      try{sessionStorage.setItem('fg_tok',S.tok);}catch(_){}
      enterAdmin();
    }
    catch(err){ S.tok=''; $('#loginMsg').textContent = err.message.includes('Failed')||err.message.includes('404') ? 'Le serveur Netlify est introuvable. Le site doit être déployé sur Netlify.' : err.message; }
  };

  function enterAdmin(){
    if (!S.ui){
      const css=document.createElement('link'); css.rel='stylesheet'; css.href='admin.css'; document.head.appendChild(css);
      buildUI();
    }
    S.admin=true; document.body.classList.add('admin'); S.ui.bar.hidden=false;
    document.querySelectorAll('[data-edit]').forEach(el=>{ el.contentEditable='plaintext-only'; if(el.contentEditable!=='plaintext-only') el.contentEditable='true'; });
    setState('ok','Connecté. Cliquez sur un texte ou une image.');
    refreshStatus().then(()=>{
      const st=S.stat; if(!st) return;
      if (!st.github.configured) setState('err','Connecté · GitHub non configuré (voir Sauvegardes)');
      else if (st.meta && st.meta.github && !st.meta.github.ok) setState('err','Connecté · dernier envoi GitHub en échec');
    });
  }
  function leaveAdmin(expired){
    S.admin=false; S.tok=''; try{sessionStorage.removeItem('fg_tok');}catch(_){}
    document.body.classList.remove('admin','fg-clean','fg-open');
    if (S.ui){ S.ui.bar.hidden=true; S.ui.panel.hidden=true; }
    document.querySelectorAll('[data-edit]').forEach(el=>el.removeAttribute('contenteditable'));
    if (expired) alert('Session expirée : reconnectez-vous.');
  }

  /* ---------- interface : barre + panneau ---------- */
  function setState(kind, msg){
    if (!S.ui) return;
    const k = kind==='ok' && nChanges() ? 'dirty' : kind;
    S.ui.dot.className = 'fg-dot '+(k==='idle'?'':k);
    S.ui.msg.textContent = msg;
  }
  function refresh(){ // met à jour badge + liste des modifications en attente
    if (!S.ui) return;
    const n = nChanges();
    S.ui.badge.textContent = n; S.ui.badge.hidden = !n;
    S.ui.saveBtn.disabled = S.saving;
    renderPending();
  }

  function buildUI(){
    const ui = S.ui = {};
    ui.dot = h('span',{class:'fg-dot'});
    ui.msg = h('span',{id:'status',role:'status'},'Prêt');
    ui.saveBtn = h('button',{type:'button',id:'saveNow',class:'fg-btn primary',onclick:save},'Enregistrer');
    ui.badge = h('span',{class:'fg-badge',hidden:true},'0');
    ui.panelBtn = h('button',{type:'button',class:'fg-btn','aria-haspopup':'dialog',onclick:()=>togglePanel()},'Panneau ',ui.badge);
    ui.bar = h('div',{id:'fgBar',role:'region','aria-label':'Mode édition',hidden:true}, ui.dot, ui.msg, ui.saveBtn, ui.panelBtn);

    const tabBtn = (id,txt) => h('button',{type:'button',role:'tab','aria-selected':String(id===S.tab),'data-tab':id,onclick:()=>showTab(id)},txt);
    ui.tabs = h('nav',{class:'fg-tabs',role:'tablist'}, tabBtn('edit','Éditer'), tabBtn('hist','Historique'), tabBtn('save','Sauvegardes'));
    ui.secEdit = h('section',{}); ui.secHist = h('section',{hidden:true}); ui.secSave = h('section',{hidden:true});
    ui.body = h('div',{class:'fg-body'}, ui.secEdit, ui.secHist, ui.secSave);
    ui.panel = h('aside',{id:'fgPanel',hidden:true,role:'dialog','aria-label':'Poste de commandement'},
      h('header',{}, h('div',{}, h('strong',{},'Poste de commandement'), h('small',{},'Mode édition · enregistrement automatique')),
        h('button',{type:'button',class:'fg-x','aria-label':'Fermer le panneau',onclick:()=>togglePanel(false)},'✕')),
      ui.tabs, ui.body,
      h('div',{class:'fg-foot'}, h('small',{},'Ctrl+S : enregistrer · Échap : fermer'),
        h('button',{type:'button',class:'fg-btn small danger',onclick:()=>{ if(nChanges() && !confirm('Des changements ne sont pas enregistrés. Quitter quand même ?')) return; leaveAdmin(); }},'Quitter')));
    document.body.append(ui.bar, ui.panel);
    buildEditTab();
    setInterval(()=>{ if(S.admin && !ui.panel.hidden && S.tab==='save') renderSave(); }, 30000);
  }

  function togglePanel(force){
    const open = force===undefined ? S.ui.panel.hidden : force;
    S.ui.panel.hidden = !open;
    document.body.classList.toggle('fg-open', open);
    if (open) showTab(S.tab);
  }
  function showTab(id){
    S.tab = id;
    S.ui.tabs.querySelectorAll('button').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.tab===id)));
    S.ui.secEdit.hidden = id!=='edit'; S.ui.secHist.hidden = id!=='hist'; S.ui.secSave.hidden = id!=='save';
    if (id==='edit') renderFields();
    if (id==='hist') loadHistory();
    if (id==='save') loadStatus();
  }

  /* --- onglet Éditer --- */
  function buildEditTab(){
    const ui=S.ui;
    ui.pendTitle = h('span',{},'Modifications en attente');
    ui.pendBox = h('div',{});
    ui.findIn = h('input',{class:'fg-find',type:'search',placeholder:'Chercher un champ de cette page…','aria-label':'Chercher un champ',oninput:renderFields});
    ui.fieldsUl = h('ul',{class:'fg-list'});
    const hl = h('input',{type:'checkbox',checked:true,onchange:(e)=>document.body.classList.toggle('fg-clean',!e.target.checked)});
    const cur=(location.pathname.split('/').pop()||'index.html').replace(/^$/,'index.html');
    const pages=[['index.html','Accueil'],['grundlagen.html','Fondamentaux'],['kommando.html','Commandement'],['archiv.html','Archives'],['taktik.html','Tactiques']];
    ui.secEdit.append(
      h('div',{class:'fg-h'},'Pages'),
      h('div',{class:'fg-row',style:'margin:0 0 .4rem'}, pages.map(([f,n])=>h('a',{href:f,class:'fg-btn small'+(f===cur?' primary':''),style:'text-decoration:none'},n))),
      h('div',{class:'fg-h'},ui.pendTitle), ui.pendBox,
      h('div',{class:'fg-h'},'Affichage'), h('label',{class:'fg-sw'},hl,'Surligner les champs modifiables'),
      h('div',{class:'fg-h'},'Champs de cette page'), ui.findIn, ui.fieldsUl);
    renderPending(); renderFields();
  }

  function renderPending(){
    const ui=S.ui; if(!ui||!ui.pendBox) return;
    const keys=Object.keys(S.changes);
    ui.pendTitle.textContent='Modifications en attente'+(keys.length?' ('+keys.length+')':'');
    ui.pendBox.textContent='';
    if(!keys.length){ ui.pendBox.append(h('p',{class:'fg-empty'},'Tout est enregistré.')); return; }
    const ul=h('ul',{class:'fg-list'});
    keys.forEach(k=>{
      const isImg=/_img$/.test(k);
      ul.append(h('li',{}, h('div',{class:'fg-item'},
        h('div',{}, h('span',{class:'fg-k'},label(k)),
          isImg ? h('span',{class:'fg-a'},'Nouvelle image') : (()=>{ const [b,a]=around(S.base[k],S.changes[k]); return [h('span',{class:'fg-b'},clip(b||'(vide)',140)),' → ',h('span',{class:'fg-a'},clip(a||'(vide)',140))]; })()),
        h('button',{type:'button',class:'fg-btn small',onclick:()=>revert(k)},'Annuler'))));
    });
    ui.pendBox.append(ul, h('div',{class:'fg-row'},
      h('button',{type:'button',class:'fg-btn small primary',onclick:save},'Enregistrer maintenant'),
      h('button',{type:'button',class:'fg-btn small danger',onclick:revertAll},'Tout annuler')));
  }
  function revert(k){
    const el=document.querySelector('[data-edit="'+k+'"]'), im=document.querySelector('[data-img="'+k+'"]');
    if (el) el.textContent = S.base[k] ?? '';
    if (im) im.src = imgSrc(S.base[k]);
    if (/_img$/.test(k)) delete S.images[S.changes[k]];
    S.content[k]=S.base[k]; delete S.changes[k];
    if(!nChanges()){ clearTimeout(S.timer); setState('ok','Modifications annulées.'); }
    refresh();
  }
  function revertAll(){ if(!confirm('Annuler toutes les modifications non enregistrées ?')) return; Object.keys(S.changes).forEach(revert); }

  function renderFields(){
    const ui=S.ui; if(!ui||!ui.fieldsUl) return;
    const q=(ui.findIn.value||'').toLowerCase().trim(); ui.fieldsUl.textContent='';
    let n=0;
    document.querySelectorAll('[data-edit],[data-img]').forEach(el=>{
      const key=el.dataset.edit||el.dataset.img, isImg=!!el.dataset.img, lab=label(key), txt=isImg?'Image':el.textContent;
      if (q && !(lab+' '+txt+' '+key).toLowerCase().includes(q)) return;
      n++;
      ui.fieldsUl.append(h('li',{}, h('button',{type:'button',class:'fg-link',onclick:()=>goTo(el)},
        h('span',{class:'fg-k'},lab), h('span',{class:'fg-snip'},clip(txt,80)))));
    });
    if(!n) ui.fieldsUl.append(h('li',{class:'fg-empty'},'Aucun champ trouvé.'));
  }
  function goTo(el){
    if (innerWidth<=700) togglePanel(false);
    el.scrollIntoView({block:'center',behavior:'smooth'});
    el.classList.remove('fg-flash'); void el.offsetWidth; el.classList.add('fg-flash');
    if (el.dataset.edit) setTimeout(()=>el.focus({preventScroll:true}),350);
  }

  /* --- onglet Historique --- */
  async function loadHistory(){
    const box=S.ui.secHist;
    if (S.hist){ renderHistory(); return; }
    box.textContent=''; box.append(h('p',{class:'fg-empty'},'Chargement…'));
    try{ S.hist=(await call({action:'history'})).versions; renderHistory(); }
    catch(e){ box.textContent=''; box.append(h('p',{class:'fg-empty'},e.message)); }
  }
  function diffRow(c){
    const img=/_img$/.test(c.key), [b,a]=around(c.before,c.after);
    return h('li',{}, h('span',{class:'fg-k'},label(c.key)),
      !img && c.before!=null ? [h('span',{class:'fg-b'},clip(b||'(vide)',140)),' → '] : null,
      h('span',{class:'fg-a'},img?'Image modifiée':clip((c.before!=null?a:c.after)||'(vide)',140)));
  }
  function renderHistory(){
    const box=S.ui.secHist; box.textContent='';
    box.append(h('div',{class:'fg-h'},h('span',{},'Dernières versions'), h('button',{type:'button',class:'fg-btn small',onclick:()=>{S.hist=null;loadHistory();}},'Actualiser')));
    if(!S.hist.length){ box.append(h('p',{class:'fg-empty'},'Aucune version enregistrée pour le moment.')); return; }
    const ul=h('ul',{class:'fg-list'});
    S.hist.forEach((v,i)=>{
      const real = v.changes.filter(c=>c.key!=='restauration');
      const detail=h('ul',{class:'fg-diffs',hidden:true}, real.map(diffRow), v.more?h('li',{class:'fg-empty'},'… et '+v.more+' autres'):null);
      const det=h('button',{type:'button',class:'fg-btn small',onclick:()=>{ detail.hidden=!detail.hidden; det.textContent=detail.hidden?'Détails':'Masquer'; }},'Détails');
      const rb=h('button',{type:'button',class:'fg-btn small',disabled:i===0,onclick:()=>restore(v,rb)},'Restaurer');
      const restored=v.changed.includes('restauration');
      ul.append(h('li',{}, h('div',{class:'fg-item'},
        h('div',{}, h('b',{},fmt(v.ts), i===0?h('span',{class:'fg-tag'},'actuelle'):null, restored?h('span',{class:'fg-tag'},'restauration'):null),
          h('small',{style:'display:block;color:var(--muted)'}, ago(v.ts)+' · '+(real.length+v.more)+' champ'+((real.length+v.more)>1?'s':''))),
        h('div',{class:'fg-row',style:'margin:0'}, real.length?det:null, rb)), detail));
    });
    box.append(ul);
  }
  let rbTimer;
  async function restore(v,btn){
    if (btn.dataset.sure!=='1'){ // confirmation en deux temps, sans fenêtre du navigateur
      btn.dataset.sure='1'; btn.textContent='Confirmer ?'; btn.classList.add('primary');
      clearTimeout(rbTimer); rbTimer=setTimeout(()=>{ btn.dataset.sure=''; btn.textContent='Restaurer'; btn.classList.remove('primary'); },4000); return;
    }
    if (nChanges() && !confirm('Les modifications non enregistrées seront perdues. Continuer ?')) return;
    btn.disabled=true; btn.textContent='Restauration…';
    try{ await call({action:'restore',ts:v.ts}); location.reload(); }catch(e){ btn.disabled=false; btn.textContent=e.message; }
  }

  /* --- onglet Sauvegardes --- */
  async function refreshStatus(){ try{ S.stat=await call({action:'status'}); }catch(e){ S.stat=null; } return S.stat; }
  async function loadStatus(){
    if(!S.stat){ S.ui.secSave.textContent=''; S.ui.secSave.append(h('p',{class:'fg-empty'},'Chargement…')); await refreshStatus(); }
    renderSave();
  }
  function renderSave(){
    const box=S.ui.secSave, st=S.stat; box.textContent='';
    if(!st){ box.append(h('p',{class:'fg-empty'},"Impossible de lire l'état des sauvegardes."), h('button',{type:'button',class:'fg-btn small',onclick:()=>{S.stat=null;loadStatus();}},'Réessayer')); return; }
    const last = S.lastSave || st.lastSave;
    box.append(h('div',{class:'fg-h'},'Netlify'),
      h('div',{class:'fg-card ok'}, h('b',{},'Actif ✓'), h('small',{},'Le site public est à jour dès l’enregistrement.'),
        h('small',{}, (last?'Dernier enregistrement : '+ago(last)+' · ':'')+st.versions+' version'+(st.versions>1?'s':'')+' gardée'+(st.versions>1?'s':'')+' (50 max)')));
    const gh=S.gh || (st.meta && st.meta.github);
    let card;
    if(!st.github.configured){
      card=h('div',{class:'fg-card warn'}, h('b',{},'GitHub non configuré'), h('small',{},'Ajoutez GITHUB_TOKEN et GITHUB_REPO dans Netlify (Site configuration → Environment variables), puis redéployez.'));
    } else if(gh && !gh.ok && !gh.skipped){
      card=h('div',{class:'fg-card err'}, h('b',{},'Dernier envoi en échec ✗'), h('small',{class:'fg-err'},gh.error||'Erreur inconnue'),
        h('small',{},st.github.repo+' · branche '+st.github.branch+(gh.ts?' · '+ago(gh.ts):'')));
    } else {
      card=h('div',{class:'fg-card ok'}, h('b',{},'Connecté ✓'), h('small',{},st.github.repo+' · branche '+st.github.branch+(gh&&gh.ts?' · dernier envoi '+ago(gh.ts):'')));
    }
    const retry=h('button',{type:'button',class:'fg-btn small',disabled:!st.github.configured,onclick:async(e)=>{
      const b=e.currentTarget; b.disabled=true; b.textContent='Envoi…';
      try{ const r=await call({action:'retry'}); S.gh={...r.github,ts:Date.now()}; setState(r.github.ok?'ok':'err', r.github.ok?'GitHub ✓ resynchronisé':'GitHub ✗ ('+r.github.error+')'); }
      catch(err){ setState('err',err.message); }
      S.stat=null; loadStatus();
    }},'Resynchroniser GitHub');
    card.append(h('div',{class:'fg-row'},retry));
    box.append(h('div',{class:'fg-h'},'GitHub (sauvegarde externe)'), card);
    if(st.pendingImages) box.append(h('div',{class:'fg-card warn'}, h('b',{},st.pendingImages+' image'+(st.pendingImages>1?'s':'')+' en attente'), h('small',{},'Elles partiront vers GitHub au prochain envoi réussi.')));
    box.append(h('div',{class:'fg-h'},'Export'),
      h('div',{class:'fg-card'}, h('b',{},'Télécharger le site'), h('small',{},'Pages, styles, textes et images dans leur état actuel. Le code des fonctions Netlify est sur GitHub.'),
        h('div',{class:'fg-row'},h('button',{type:'button',class:'fg-btn small',onclick:exportZip},'Télécharger le ZIP'))),
      h('div',{class:'fg-row'},h('button',{type:'button',class:'fg-btn small',onclick:()=>{S.stat=null;loadStatus();}},'Actualiser')));
  }

  /* ---------- édition texte ---------- */
  document.addEventListener('input',(e)=>{
    const el=e.target.closest && e.target.closest('[data-edit]'); if(!S.admin||!el) return;
    const k=el.dataset.edit, v=el.textContent;
    S.content[k]=v;
    if (v===S.base[k]) delete S.changes[k]; else S.changes[k]=v;
    refresh();
    if (nChanges()){ queueSave(); } else { clearTimeout(S.timer); setState('ok','Aucun changement en attente.'); }
  });
  document.addEventListener('paste',(e)=>{
    if(!S.admin||!e.target.closest('[data-edit]')) return;
    e.preventDefault(); document.execCommand('insertText',false,(e.clipboardData||window.clipboardData).getData('text/plain'));
  });
  document.addEventListener('keydown',(e)=>{
    if(!S.admin) return;
    if(e.key==='Enter' && e.target.closest('[data-edit]')) e.preventDefault();
    if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='s'){ e.preventDefault(); save(); }
    if(e.key==='Escape' && S.ui && !S.ui.panel.hidden) togglePanel(false);
  });

  /* ---------- édition image ---------- */
  let imgTarget=null;
  document.addEventListener('click',(e)=>{
    const im=e.target.closest && e.target.closest('[data-img]'); if(!S.admin||!im) return;
    e.preventDefault(); imgTarget=im; $('#fileIn').value=''; $('#fileIn').click();
  });
  $('#fileIn').onchange=async(e)=>{
    const f=e.target.files[0]; if(!f||!imgTarget) return;
    try{
      const dataUrl=await shrink(f,1600);
      const key=imgTarget.dataset.img;
      if (S.changes[key]) delete S.images[S.changes[key]]; // l'image précédente en attente est remplacée
      const path=`assets/img/${key.replace(/[^a-z0-9_-]/gi,'')}-${Date.now()}.jpg`;
      imgTarget.src=dataUrl;
      S.images[path]=dataUrl.split(',')[1];
      S.changes[key]=path; S.content[key]=path;
      refresh(); queueSave();
    }catch(err){ setState('err','Image illisible.'); }
  };
  function shrink(file,max){
    return new Promise((ok,ko)=>{
      const url=URL.createObjectURL(file), im=new Image();
      im.onload=()=>{
        const k=Math.min(1,max/Math.max(im.width,im.height));
        const c=document.createElement('canvas'); c.width=Math.round(im.width*k); c.height=Math.round(im.height*k);
        c.getContext('2d').drawImage(im,0,0,c.width,c.height); URL.revokeObjectURL(url);
        ok(c.toDataURL('image/jpeg',0.82));
      };
      im.onerror=ko; im.src=url;
    });
  }

  /* ---------- enregistrement auto (Netlify puis GitHub) ---------- */
  function queueSave(){ setState('dirty','Modifié, enregistrement dans 3 s…'); clearTimeout(S.timer); S.timer=setTimeout(save,3000); }
  async function save(){
    clearTimeout(S.timer);
    if(S.saving){ S.timer=setTimeout(save,1500); return; }
    if(!nChanges()){ setState('ok','Rien à enregistrer.'); return; }
    const sentChanges={...S.changes}, sentImages={...S.images};
    S.saving=true; setState('saving','Enregistrement…'); refresh();
    try{
      const res=await call({action:'save',content:sentChanges,images:sentImages});
      Object.keys(sentChanges).forEach(k=>{ S.base[k]=sentChanges[k]; if(S.changes[k]===sentChanges[k]) delete S.changes[k]; });
      Object.keys(sentImages).forEach(k=>delete S.images[k]);
      const gh=res.github||{};
      S.lastSave=res.savedAt||Date.now(); S.gh={ok:!!gh.ok,skipped:!!gh.skipped,error:gh.error||null,ts:Date.now()}; S.stat=null; S.hist=null;
      if(gh.ok) setState('ok','Netlify ✓ · GitHub ✓');
      else if(gh.skipped) setState('ok','Netlify ✓ · GitHub non configuré');
      else setState('err','Netlify ✓ · GitHub ✗ : '+gh.error);
    }catch(err){ setState('err',err.message); }
    S.saving=false; refresh();
    if(S.ui && !S.ui.panel.hidden){ if(S.tab==='hist') loadHistory(); if(S.tab==='save') loadStatus(); }
  }
  window.addEventListener('beforeunload',(e)=>{ if(S.admin && nChanges()){ e.preventDefault(); e.returnValue=''; } });

  /* ---------- export ZIP ---------- */
  function loadScript(src){ return new Promise((ok,ko)=>{ const s=document.createElement('script'); s.src=src; s.onload=ok; s.onerror=ko; document.head.appendChild(s); }); }
  async function exportZip(){
    setState('saving','Création du ZIP…');
    try{
      if(!window.JSZip) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js');
      const zip=new JSZip();
      for(const f of ['index.html','grundlagen.html','kommando.html','archiv.html','taktik.html','404.html','style.css','admin.css','nav.js','app.js']){
        try{ const r=await fetch(f+'?'+Date.now()); if(r.ok) zip.file(f,await r.text()); }catch(e){}
      }
      zip.file('content.json',JSON.stringify(S.content,null,2));
      const paths=new Set(Object.values(S.content).filter(v=>typeof v==='string'&&v.startsWith('assets/img/')));
      for(const p of paths){
        try{
          if(S.images[p]){ zip.file(p,S.images[p],{base64:true}); continue; }
          const r=await fetch(imgSrc(p)); if(r.ok) zip.file(p,await r.blob());
        }catch(e){}
      }
      const blob=await zip.generateAsync({type:'blob'});
      const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='feldgrau-site.zip'; a.click();
      setState('ok','ZIP téléchargé.');
    }catch(err){ setState('err','ZIP impossible : '+err.message); }
  }

  /* garder le mode édition d'une page à l'autre, et enregistrer avant de changer de page */
  document.addEventListener('click',async(e)=>{
    const a=e.target.closest&&e.target.closest('a[href]'); if(!S.admin||!a) return;
    // un clic sur un texte modifiable (bouton, menu, carte) place le curseur au lieu de suivre le lien
    if(e.target.closest('[data-edit]')){ e.preventDefault(); return; }
    const hr=a.getAttribute('href'); if(!/\.html(#|$)/.test(hr)) return;
    if(nChanges()){ e.preventDefault(); await save(); if(!nChanges()) location.href=hr; }
  });
  (async()=>{
    await load();
    let tok=null; try{ tok=sessionStorage.getItem('fg_tok'); sessionStorage.removeItem('fg_pw'); }catch(_){}
    if(tok){ S.tok=tok; try{ await call({action:'ping'}); enterAdmin(); }catch(_){ S.tok=''; try{sessionStorage.removeItem('fg_tok');}catch(__){} } }
  })();
})();
