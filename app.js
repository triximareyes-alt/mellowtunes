import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = "https://xwyqlidiucuvvrfspkzy.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_HBfoGbnQ_c2PSiUC35i_Tw_4w5naWnF";
const BUCKET = "mellowtunes";
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const DB='mellowtunes-v3',T='tracks',P='playlists';
let db,songs=[],lists=[],current=null,queue=[],qi=0,repeat='off',shuffle=false,filter='all',coverFor=null,user=null,syncBusy=false,realtimeChannel=null,syncTimer=null;
const $=x=>document.getElementById(x),a=$('audio');
function applyTheme(theme){
 const dark=theme==='dark';
 document.documentElement.dataset.theme=dark?'dark':'light';
 const btn=$('themeToggle');
 if(btn){btn.textContent=dark?'☀️ Light mode':'🌙 Dark mode';btn.setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode');btn.title=dark?'Switch to light mode':'Switch to dark mode'}
 const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=dark?'#171516':'#f7e9e5';
 try{localStorage.setItem('kuxi-theme',dark?'dark':'light')}catch(e){}
}
$('themeToggle').onclick=()=>applyTheme(document.documentElement.dataset.theme==='dark'?'light':'dark');
applyTheme(document.documentElement.dataset.theme||'light');
const id=()=>crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random();
function say(s){let e=$('toast');e.textContent=s;e.classList.add('show');setTimeout(()=>e.classList.remove('show'),2600)}
function req(store,mode,fn){return new Promise((ok,no)=>{let q=db.transaction(store,mode).objectStore(store);let r=fn(q);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})}
// iOS Safari can fail when a Blob/File is written directly into IndexedDB.
// Store audio and artwork as ArrayBuffers, then rebuild Blobs when reading.
async function packRecord(v){
 const out={...v};
 for(const field of ['blob','cover']){
  const value=out[field];
  if(value instanceof Blob){
   out[field+'Data']=await value.arrayBuffer();
   out[field+'Type']=value.type|| (field==='blob'?'audio/mpeg':'image/jpeg');
   delete out[field];
  }
 }
 return out;
}
function unpackRecord(v){
 if(!v)return v;
 const out={...v};
 for(const field of ['blob','cover']){
  if(!out[field]&&out[field+'Data']){
   out[field]=new Blob([out[field+'Data']],{type:out[field+'Type']||(field==='blob'?'audio/mpeg':'image/jpeg')});
  }
 }
 return out;
}
async function all(s){return (await req(s,'readonly',o=>o.getAll())).map(unpackRecord)}
async function put(s,v){const packed=await packRecord(v);return req(s,'readwrite',o=>o.put(packed))}
function del(s,k){return req(s,'readwrite',o=>o.delete(k))}
function safe(s){return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function clock(n){return isFinite(n)?Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0'):'0:00'}
function fileExt(s){const m=(s||'').match(/\.([a-z0-9]{2,5})$/i);return m?m[1].toLowerCase():'mp3'}
function makeAuthUI(){
 const host=document.createElement('section');host.id='cloudAccount';host.innerHTML=`
 <div class="cloud-top"><div><b>☁ Cloud Library</b><small id="cloudStatus">Sign in to sync your music across devices.</small></div><span id="accountEmail"></span></div>
 <div id="authFields"><input id="authEmail" type="email" placeholder="Email address" autocomplete="email"><input id="authPassword" type="password" placeholder="Password" autocomplete="current-password"><button id="signIn">Sign in</button><button id="signUp" class="secondary">Create account</button></div>
 <div id="signedFields" hidden><button id="syncNow">↻ Sync library</button><button id="signOut" class="secondary">Sign out</button></div>`;
 $('heading').parentElement.parentElement.insertAdjacentElement('afterend',host);
 const style=document.createElement('style');style.textContent=`
 #cloudAccount{margin:16px 0 20px;padding:14px 16px;border:1px solid var(--line);border-radius:14px;background:rgba(255,255,255,.55);display:flex;flex-direction:column;gap:10px}
 .cloud-top{display:flex;justify-content:space-between;gap:12px;align-items:center}.cloud-top b,.cloud-top small{display:block}.cloud-top small{font-size:11px;color:var(--muted);margin-top:4px}
 #accountEmail{font-size:11px;color:var(--muted);overflow-wrap:anywhere}
 #authFields,#signedFields{display:flex;gap:8px;flex-wrap:wrap}#cloudAccount input{min-width:160px;flex:1;border:1px solid var(--line);border-radius:9px;padding:10px;background:white;color:inherit;font:inherit;font-size:12px}
 #cloudAccount button{border:0;border-radius:9px;padding:9px 13px;background:var(--brown);color:white;font:inherit;font-size:11px;cursor:pointer}
 #cloudAccount button.secondary{background:#eadbd6;color:#624a46}
 @media(max-width:700px){#cloudAccount{margin:12px 0}.cloud-top{align-items:flex-start;flex-direction:column}#authFields{display:grid;grid-template-columns:1fr 1fr}#authFields input{grid-column:span 2}#cloudAccount button{padding:10px 8px}}
 `;document.head.appendChild(style);
 $('signIn').onclick=()=>auth('signin');$('signUp').onclick=()=>auth('signup');
 $('signOut').onclick=async()=>{await supabase.auth.signOut();user=null;setAuthUI();say('Signed out')};
 $('syncNow').onclick=()=>syncCloud(true);
}
function setAuthUI(){
 $('authFields').hidden=!!user;$('signedFields').hidden=!user;
 $('accountEmail').textContent=user?user.email:'';
 $('cloudStatus').textContent=user?'Signed in · your cloud library is ready.':'Sign in or create an account to sync music between your devices.';
}
async function auth(mode){
 const email=$('authEmail').value.trim(),password=$('authPassword').value;
 if(!email||!password){say('Enter your email and password');return}
 const btn=mode==='signin'?$('signIn'):$('signUp');btn.disabled=true;
 try{
  const result=mode==='signin'?await supabase.auth.signInWithPassword({email,password}):await supabase.auth.signUp({email,password});
  if(result.error)throw result.error;
  if(mode==='signup'&&!result.data.session){say('Account created. Check your email to confirm, then sign in.');}
  else{user=result.data.user;setAuthUI();say('Signed in successfully');await syncCloud(true)}
 }catch(e){say(e.message||'Could not sign in')}
 finally{btn.disabled=false}
}
async function refresh(){songs=(await all(T)).sort((x,y)=>y.added-x.added);lists=await all(P);draw()}
function row(s){return `<div class="track"><div class="thumb">${s.cover?`<img src="${URL.createObjectURL(s.cover)}">`:'♫'}</div><div><b>${safe(s.name)}</b><small>${safe(s.artist||'Your music')}</small></div><div class="meta">${s.download?'✓ Offline':''}</div><div class="actions"><button data-play="${s.id}">▶</button><button data-like="${s.id}">${s.liked?'♥':'♡'}</button><button data-down="${s.id}">${s.download?'✓':'⇩'}</button><button data-cover="${s.id}">▧</button><button data-del="${s.id}">×</button></div></div>`}
function bind(el){el.querySelectorAll('[data-play]').forEach(b=>b.onclick=()=>playId(b.dataset.play));el.querySelectorAll('[data-like]').forEach(b=>b.onclick=()=>like(b.dataset.like));el.querySelectorAll('[data-down]').forEach(b=>b.onclick=()=>offline(b.dataset.down));el.querySelectorAll('[data-cover]').forEach(b=>b.onclick=()=>{coverFor=b.dataset.cover;$('cover').click()});el.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>remove(b.dataset.del))}
function draw(){
 let recent=$('recent');recent.innerHTML=songs.length?songs.slice(0,4).map(s=>`<div class="card" data-card="${s.id}"><div class="cover">${s.cover?`<img src="${URL.createObjectURL(s.cover)}">`:'♫'}</div><b>${safe(s.name)}</b><small>${safe(s.artist)}</small></div>`).join(''):'<div class="empty">Import your first songs to start your collection.</div>';
 recent.querySelectorAll('[data-card]').forEach(c=>c.onclick=()=>playId(c.dataset.card));
 let shown=songs.filter(s=>filter==='all'||s.download);$('songs').innerHTML=shown.length?shown.map(row).join(''):'<div class="empty">No songs yet.</div>';bind($('songs'));
 let liked=songs.filter(s=>s.liked);$('likedSongs').innerHTML=liked.length?liked.map(row).join(''):'<div class="empty">Your liked songs appear here.</div>';bind($('likedSongs'));
 let d=songs.filter(s=>s.download);$('downloadSongs').innerHTML=d.length?d.map(row).join(''):'<div class="empty">No offline songs saved yet.</div>';bind($('downloadSongs'));$('downloadCount').textContent=d.length+' songs saved on this device';
 $('playlistCards').innerHTML=lists.length?lists.map(p=>`<div class="card" data-list="${p.id}"><div class="cover">${p.cover?`<img src="${URL.createObjectURL(p.cover)}">`:'♫'}</div><b>${safe(p.name)}</b><small>${p.ids.length} songs</small></div>`).join(''):'<div class="empty">Create a playlist to get started.</div>';
 document.querySelectorAll('[data-list]').forEach(c=>c.onclick=()=>openList(c.dataset.list));
}
async function extractMp3Cover(file){
 if(!/\.mp3$/i.test(file.name))return null;
 try{const head=await file.slice(0,10).arrayBuffer(),h=new Uint8Array(head);if(h.length<10||String.fromCharCode(...h.slice(0,3))!=='ID3')return null;
 const tagSize=(h[6]<<21)|(h[7]<<14)|(h[8]<<7)|h[9],end=Math.min(file.size,10+tagSize),buf=new Uint8Array(await file.slice(10,end).arrayBuffer()),major=h[3];let p=0;
 while(p+10<=buf.length){const frame=String.fromCharCode(...buf.slice(p,p+4));if(!/^[A-Z0-9]{4}$/.test(frame)||frame==='\0\0\0\0')break;
 let size=major===4?((buf[p+4]<<21)|(buf[p+5]<<14)|(buf[p+6]<<7)|buf[p+7]):((buf[p+4]<<24)|(buf[p+5]<<16)|(buf[p+6]<<8)|buf[p+7]);if(!size||p+10+size>buf.length)break;
 if(frame==='APIC'){const d=buf.subarray(p+10,p+10+size),enc=d[0];let i=1;while(i<d.length&&d[i]!==0)i++;const mime=new TextDecoder('latin1').decode(d.subarray(1,i))||'image/jpeg';i+=2;const wide=enc===1||enc===2,step=wide?2:1;while(i+step<=d.length&&(wide?(d[i]!==0||d[i+1]!==0):d[i]!==0))i+=step;i+=step;if(i<d.length)return new Blob([d.subarray(i)],{type:mime.toLowerCase().includes('png')?'image/png':'image/jpeg'})}
 p+=10+size}
 }catch(err){console.warn(err)}return null;
}
async function importFiles(fileList){
 const files=Array.from(fileList||[]),audioFiles=files.filter(f=>/^(audio\/|application\/octet-stream)/i.test(f.type)||/\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|aiff|wma)$/i.test(f.name));
 if(!audioFiles.length){say('No supported audio files selected');return}
 let n=0;for(const f of audioFiles){try{const embeddedCover=await extractMp3Cover(f);await put(T,{id:id(),name:f.name.replace(/\.[^.]+$/,''),artist:'Your music',blob:f,ext:fileExt(f.name),cover:embeddedCover,download:false,liked:false,added:Date.now()+n});n++}catch(err){console.error(err)}}
 await refresh();say(n+' of '+audioFiles.length+' song(s) imported');if(user)await syncCloud();
}
async function uploadSong(s){
 const ext=s.ext||'mp3',audioPath=`${user.id}/${s.id}.${ext}`;
 const up=await supabase.storage.from(BUCKET).upload(audioPath,s.blob,{upsert:true,contentType:s.blob.type||'audio/mpeg'});
 if(up.error)throw up.error;
 let coverPath=null;
 if(s.cover){coverPath=`${user.id}/covers/${s.id}.jpg`;const cu=await supabase.storage.from(BUCKET).upload(coverPath,s.cover,{upsert:true,contentType:s.cover.type||'image/jpeg'});if(cu.error)throw cu.error}
 const saved=await supabase.from('songs').upsert({id:s.id,user_id:user.id,title:s.name,artist:s.artist||'Your music',audio_path:audioPath,cover_path:coverPath,liked:!!s.liked},{onConflict:'id'});
 if(saved.error)throw saved.error;
}
async function downloadSong(remote){
 const aud=await supabase.storage.from(BUCKET).download(remote.audio_path);if(aud.error)throw aud.error;
 let cover=null;if(remote.cover_path){const c=await supabase.storage.from(BUCKET).download(remote.cover_path);if(!c.error)cover=c.data}
 await put(T,{id:remote.id,name:remote.title,artist:remote.artist||'Your music',blob:aud.data,ext:fileExt(remote.audio_path),cover,download:false,liked:!!remote.liked,added:Date.now()});
}
async function syncPlaylists(){
 // Compare per-playlist timestamps so edits made on either device can win.
 const local=await all(P);
 const r=await supabase.from('playlists').select('*');if(r.error)throw r.error;
 const remoteRows=r.data||[];
 for(const p of local){
  const remote=remoteRows.find(x=>x.id===p.id);
  const localTime=Number(p.updatedAt||0);
  const remoteTime=remote?.updated_at?new Date(remote.updated_at).getTime():0;
  if(!remote || localTime>remoteTime+1000){
   let coverPath=p.coverPath||remote?.cover_path||null;
   if(p.cover){
    const ext=(p.cover.type||'image/jpeg').includes('png')?'png':'jpg';
    coverPath=`${user.id}/playlists/${p.id}.${ext}`;
    const cu=await supabase.storage.from(BUCKET).upload(coverPath,p.cover,{upsert:true,contentType:p.cover.type||'image/jpeg'});
    if(cu.error)throw cu.error;
   }
   const stamp=localTime||Date.now();
   const u=await supabase.from('playlists').upsert({id:p.id,user_id:user.id,name:p.name,song_ids:p.ids||[],cover_path:coverPath,updated_at:new Date(stamp).toISOString()},{onConflict:'id'});
   if(u.error)throw u.error;
   p.updatedAt=stamp;p.coverPath=coverPath;await put(P,p);
  }else if(remoteTime>localTime+1000){
   let cover=null;
   if(remote.cover_path){const c=await supabase.storage.from(BUCKET).download(remote.cover_path);if(!c.error)cover=c.data}
   await put(P,{id:remote.id,name:remote.name,ids:remote.song_ids||[],cover,coverPath:remote.cover_path||null,updatedAt:remoteTime});
  }
 }
 // Bring down playlists created on the other device.
 for(const remote of remoteRows){
  if(!local.some(p=>p.id===remote.id)){
   let cover=null;
   if(remote.cover_path){const c=await supabase.storage.from(BUCKET).download(remote.cover_path);if(!c.error)cover=c.data}
   await put(P,{id:remote.id,name:remote.name,ids:remote.song_ids||[],cover,coverPath:remote.cover_path||null,updatedAt:remote.updated_at?new Date(remote.updated_at).getTime():0});
  }
 }
}
async function syncCloud(showMessage=false){
 if(!user||syncBusy||!navigator.onLine)return;
 syncBusy=true;$('cloudStatus').textContent='Syncing your music…';
 try{
  const remote=await supabase.from('songs').select('*');if(remote.error)throw remote.error;
  const cloudRows=remote.data||[],cloudIds=new Set(cloudRows.map(x=>x.id)),local=await all(T);
  const pendingUploads=local.filter(s=>!cloudIds.has(s.id));
  // Upload a few tracks concurrently to reduce total wait time without flooding mobile connections.
  let uploadIndex=0;
  const workers=Array.from({length:Math.min(3,pendingUploads.length)},async()=>{
   while(uploadIndex<pendingUploads.length){const item=pendingUploads[uploadIndex++];await uploadSong(item)}
  });
  await Promise.all(workers);
  for(const s of local){if(cloudIds.has(s.id)){const r=cloudRows.find(x=>x.id===s.id);if(r&&!!r.liked!==!!s.liked){const u=await supabase.from('songs').update({liked:!!s.liked}).eq('id',s.id);if(u.error)throw u.error}}}
  const refreshed=await supabase.from('songs').select('*');if(refreshed.error)throw refreshed.error;
  const localIds=new Set((await all(T)).map(x=>x.id));
  for(const r of refreshed.data||[]){if(!localIds.has(r.id))await downloadSong(r)}
  await syncPlaylists();await refresh();$('cloudStatus').textContent='Synced · '+new Date().toLocaleTimeString();
  if(showMessage)say('Cloud library synced');
 }catch(e){console.error('Cloud sync failed',e);$('cloudStatus').textContent='Sync issue: '+(e.message||'check setup');if(showMessage)say('Sync failed: '+(e.message||'check setup'))}
 finally{syncBusy=false}
}
async function playId(k){let s=songs.find(x=>x.id===k);if(!s)return;queue=songs.map(x=>x.id);qi=queue.indexOf(k);play(s)}
async function play(s){try{if(window.currentUrl)URL.revokeObjectURL(window.currentUrl);window.currentUrl=URL.createObjectURL(s.blob);a.src=window.currentUrl;current=s.id;await a.play();$('title').textContent=s.name;$('artist').textContent=s.artist||'Your music';$('art').innerHTML=s.cover?`<img src="${URL.createObjectURL(s.cover)}">`:'♫';$('likeCurrent').textContent=s.liked?'♥':'♡';save()}catch(e){say('This song could not be played')}}
function save(){localStorage.setItem('mellow-player',JSON.stringify({current,queue,qi,repeat,shuffle,volume:a.volume}))}
async function next(dir=1){if(!queue.length)return;let n=shuffle?Math.floor(Math.random()*queue.length):qi+dir;if(n<0)n=0;if(n>=queue.length){if(repeat==='all')n=0;else{a.pause();return}}qi=n;let s=songs.find(x=>x.id===queue[qi]);if(s)play(s)}
async function like(k){let s=songs.find(x=>x.id===k);s.liked=!s.liked;await put(T,s);if(current===k)$('likeCurrent').textContent=s.liked?'♥':'♡';refresh();if(user){const u=await supabase.from('songs').update({liked:s.liked}).eq('id',k);if(u.error)say('Like saved locally; cloud update failed')}}
async function offline(k){let s=songs.find(x=>x.id===k);s.download=true;await put(T,s);refresh();say('Saved for offline listening on this device')}
async function remove(k){if(!confirm('Remove this song from your library?'))return;const s=songs.find(x=>x.id===k);await del(T,k);for(let p of lists){p.ids=p.ids.filter(x=>x!==k);await put(P,p)}if(user){await supabase.from('songs').delete().eq('id',k);if(s){await supabase.storage.from(BUCKET).remove([`${user.id}/${s.id}.${s.ext||'mp3'}`,`${user.id}/covers/${s.id}.jpg`])}}if(current===k){a.pause();current=null;$('title').textContent='Nothing playing'}refresh()}
function page(k){document.querySelectorAll('.page').forEach(x=>x.classList.add('hidden'));$(k).classList.remove('hidden');document.querySelectorAll('[data-page]').forEach(x=>x.classList.toggle('active',x.dataset.page===k));$('heading').textContent=({home:'Good music, good mood.',library:'Your songs, your space.',playlists:'Your playlists.',liked:'Songs you love.',downloads:'Your music goes with you.'})[k]}
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>page(b.dataset.page));
$('importA').onclick=$('importB').onclick=()=>$('files').click();$('files').onchange=e=>{importFiles(e.target.files);e.target.value=''};
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;draw()});
$('createPlaylist').onclick=async()=>{let n=prompt('Playlist name?');if(n&&n.trim()){await put(P,{id:id(),name:n.trim(),ids:[],cover:null,updatedAt:Date.now()});await refresh();if(user)syncCloud()}};
function openList(k){
 let p=lists.find(x=>x.id===k);if(!p)return;
 let target=$('playlistSongs'),items=p.ids.map(i=>songs.find(s=>s.id===i)).filter(Boolean);
 target.innerHTML=`<div class="playlist-detail-head"><div class="playlist-detail-cover">${p.cover?`<img src="${URL.createObjectURL(p.cover)}">`:'♫'}</div><div><h2>${safe(p.name)}</h2><small>${items.length} songs</small></div></div>
 <p class="playlist-tools"><button id="addSongs">＋ Add songs</button> <button id="playlistPicture">▧ Change picture</button> <button id="rename">Rename</button> <button id="deleteList">Delete playlist</button></p>
 <div class="list">${items.length?items.map(row).join(''):'<div class="empty">No songs in this playlist yet.</div>'}</div>`;
 bind(target);
 $('addSongs').onclick=()=>{
  const available=songs.filter(s=>!p.ids.includes(s.id));
  if(!available.length){say('All your songs are already in this playlist');return}
  const overlay=document.createElement('div');overlay.className='song-picker-backdrop';
  overlay.innerHTML=`<div class="song-picker"><div class="picker-head"><div><h3>Add songs</h3><small>Select the songs you want to add.</small></div><button type="button" id="closePicker">×</button></div><input id="pickerSearch" placeholder="Search songs..."><div class="picker-list">${available.map(s=>`<label class="picker-song"><input type="checkbox" value="${s.id}"><span class="picker-thumb">${s.cover?`<img src="${URL.createObjectURL(s.cover)}">`:'♫'}</span><span><b>${safe(s.name)}</b><small>${safe(s.artist||'Your music')}</small></span></label>`).join('')}</div><div class="picker-actions"><span id="selectedCount">0 selected</span><button type="button" id="confirmSongs">Add selected songs</button></div></div>`;
  document.body.appendChild(overlay);
  const checks=()=>{const n=overlay.querySelectorAll('.picker-list input:checked').length;overlay.querySelector('#selectedCount').textContent=n+' selected'};
  overlay.querySelectorAll('.picker-list input').forEach(c=>c.onchange=checks);
  overlay.querySelector('#pickerSearch').oninput=e=>{const q=e.target.value.toLowerCase();overlay.querySelectorAll('.picker-song').forEach(label=>label.hidden=!label.textContent.toLowerCase().includes(q))};
  overlay.querySelector('#closePicker').onclick=()=>overlay.remove();
  overlay.onclick=e=>{if(e.target===overlay)overlay.remove()};
  overlay.querySelector('#confirmSongs').onclick=async()=>{const selected=[...overlay.querySelectorAll('.picker-list input:checked')].map(c=>c.value);p.ids.push(...selected);p.updatedAt=Date.now();await put(P,p);overlay.remove();await refresh();openList(k);if(user)syncCloud();say(selected.length+' song(s) added')};
 };
 $('playlistPicture').onclick=()=>{playlistCoverFor=k;$('playlistCoverFile').click()};
 $('rename').onclick=async()=>{let n=prompt('New playlist name',p.name);if(n&&n.trim()){p.name=n.trim();p.updatedAt=Date.now();await put(P,p);await refresh();openList(k);if(user)syncCloud()}};
 $('deleteList').onclick=async()=>{if(confirm('Delete playlist?')){await del(P,k);target.innerHTML='';await refresh();if(user){const r=await supabase.from('playlists').delete().eq('id',k);if(r.error)say('Playlist deleted locally; cloud update failed')}}};
}
let playlistCoverFor=null;
$('playlistCoverFile').onchange=async e=>{const f=e.target.files[0],p=lists.find(x=>x.id===playlistCoverFor);if(f&&p){p.cover=f;p.coverPath=null;p.updatedAt=Date.now();await put(P,p);await refresh();openList(p.id);if(user){try{await syncPlaylists();say('Playlist picture synced')}catch(err){say('Picture saved locally; cloud sync failed')}}}e.target.value=''};
$('cover').onchange=async e=>{let f=e.target.files[0],s=songs.find(x=>x.id===coverFor);if(f&&s){s.cover=f;await put(T,s);refresh();if(user){try{await uploadSong(s)}catch(err){say('Cover saved locally; cloud upload failed')}}}e.target.value=''};
$('play').onclick=()=>current?(a.paused?a.play():a.pause()):songs[0]&&playId(songs[0].id);a.onplay=()=>$('play').textContent='Ⅱ';a.onpause=()=>$('play').textContent='▶';$('next').onclick=()=>next(1);$('prev').onclick=()=>{if(a.currentTime>3)a.currentTime=0;else next(-1)};
$('repeat').onclick=()=>{repeat=repeat==='off'?'all':repeat==='all'?'one':'off';$('repeat').classList.toggle('active',repeat!=='off');$('repeatMode').textContent=repeat==='one'?'1':'';$('repeat').title='Repeat '+repeat;save()};
$('shuffle').onclick=()=>{shuffle=!shuffle;$('shuffle').classList.toggle('active',shuffle);save()};a.onended=()=>repeat==='one'?(a.currentTime=0,a.play()):next(1);
a.ontimeupdate=()=>{if(a.duration){$('progress').value=a.currentTime/a.duration*1000;$('elapsed').textContent=clock(a.currentTime);$('duration').textContent=clock(a.duration)}};
$('progress').oninput=()=>{if(a.duration)a.currentTime=$('progress').value/1000*a.duration};$('volume').oninput=()=>{a.volume=+$('volume').value;save()};$('likeCurrent').onclick=()=>current&&like(current);
$('search').oninput=()=>{let q=$('search').value.toLowerCase();page('library');let hits=songs.filter(s=>(s.name+' '+s.artist).toLowerCase().includes(q));$('songs').innerHTML=hits.length?hits.map(row).join(''):'<div class="empty">No matching songs.</div>';bind($('songs'))};
function scheduleRealtimeSync(){
 if(syncTimer)clearTimeout(syncTimer);
 syncTimer=setTimeout(()=>{syncTimer=null;if(user&&navigator.onLine)syncCloud()},900);
}
function startRealtime(){
 if(realtimeChannel){supabase.removeChannel(realtimeChannel);realtimeChannel=null}
 if(!user||!navigator.onLine)return;
 realtimeChannel=supabase.channel('kuxi-cloud-'+user.id)
  .on('postgres_changes',{event:'*',schema:'public',table:'songs'},scheduleRealtimeSync)
  .on('postgres_changes',{event:'*',schema:'public',table:'playlists'},scheduleRealtimeSync)
  .subscribe((status)=>{if(status==='SUBSCRIBED'){$('cloudStatus').textContent='Live sync connected · '+new Date().toLocaleTimeString()}});
}
function net(){$('network').textContent=navigator.onLine?'● Online':'● Offline';if(navigator.onLine&&user){startRealtime();syncCloud() }else if(!navigator.onLine&&realtimeChannel){supabase.removeChannel(realtimeChannel);realtimeChannel=null}}
addEventListener('online',net);addEventListener('offline',net);
makeAuthUI();
(async()=>{
 db=await new Promise((ok,no)=>{let r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{r.result.createObjectStore(T,{keyPath:'id'});r.result.createObjectStore(P,{keyPath:'id'})};r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
 await refresh();net();let st=JSON.parse(localStorage.getItem('mellow-player')||'{}');repeat=st.repeat||'off';shuffle=!!st.shuffle;a.volume=st.volume??.8;$('volume').value=a.volume;$('repeatMode').textContent=repeat==='one'?'1':'';$('repeat').classList.toggle('active',repeat!=='off');$('shuffle').classList.toggle('active',shuffle);
 if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
 const session=await supabase.auth.getSession();user=session.data.session?.user||null;setAuthUI();if(user){await syncCloud();startRealtime()}
 supabase.auth.onAuthStateChange((_event,session)=>{user=session?.user||null;setAuthUI();if(user)setTimeout(()=>{startRealtime();syncCloud()},0);else if(realtimeChannel){supabase.removeChannel(realtimeChannel);realtimeChannel=null}});
 if(st.current){let s=songs.find(x=>x.id===st.current);if(s){current=s.id;$('title').textContent=s.name;$('artist').textContent=s.artist||'Your music';queue=st.queue||songs.map(x=>x.id);qi=st.qi||0}}
})();
