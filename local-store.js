/* 너의 계절 — on-device storage for the phone app build.
   Gives the app the same storage calls it uses inside Claude (db, assets, user, downloads),
   but keeps everything in this phone's IndexedDB. Nothing is sent to a server. */
(function(){
  if(window.claude&&window.claude.use)return; // running inside Claude: use Claude storage
  const DBN='yourseason',VER=1;
  let dbp=null;
  function open(){
    if(dbp)return dbp;
    dbp=new Promise((ok,no)=>{
      const r=indexedDB.open(DBN,VER);
      r.onupgradeneeded=()=>{const d=r.result;
        if(!d.objectStoreNames.contains('docs')){const s=d.createObjectStore('docs',{keyPath:'k'});s.createIndex('p','p')}
        if(!d.objectStoreNames.contains('blobs'))d.createObjectStore('blobs')};
      r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
    return dbp;
  }
  const req=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
  const done=t=>new Promise((ok,no)=>{t.oncomplete=()=>ok();t.onerror=()=>no(t.error);t.onabort=()=>no(t.error||new Error('abort'))});
  async function tx(stores,mode,fn){const d=await open(),t=d.transaction(stores,mode),out=fn(t);await done(t);return out}
  const plain=o=>JSON.parse(JSON.stringify(o)); // stored records hold only plain data

  /* ---- files (photos, pages, thumbnails) ---- */
  const urls=new Map();
  const newId=()=>'b'+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
  async function putBlob(b){const id=newId();await tx(['blobs'],'readwrite',t=>t.objectStore('blobs').put(b,id));urls.set(id,URL.createObjectURL(b));return {id}}
  async function getBlob(id){const b=await tx(['blobs'],'readonly',t=>req(t.objectStore('blobs').get(id)));const v=await b;if(!v)throw new Error('missing file');return v}
  async function delBlob(id){await tx(['blobs'],'readwrite',t=>t.objectStore('blobs').delete(id));const u=urls.get(id);if(u){URL.revokeObjectURL(u);urls.delete(id)}}
  async function preload(ids){
    ids=[...new Set(ids.filter(id=>id&&!urls.has(id)))];if(!ids.length)return;
    const d=await open(),t=d.transaction(['blobs'],'readonly'),s=t.objectStore('blobs');
    await Promise.all(ids.map(id=>req(s.get(id)).then(b=>{if(b)urls.set(id,URL.createObjectURL(b))})));
  }
  window.__blobURL=id=>urls.get(id)||'';
  window.__blobGet=getBlob;
  window.__zipSrc='vendor/jszip.min.js';

  /* ---- records (pages, kids, settings) ---- */
  const shown=v=>v?[v.pageId,v.thumbId,v.photoId,!v.thumbId&&v.origIds?v.origIds[0]:null]:[];
  const subs=new Map(); // collection path -> callbacks
  async function list(p){const rows=await tx(['docs'],'readonly',t=>req(t.objectStore('docs').index('p').getAll(p)));return (await rows).map(r=>r.v)}
  const snap=arr=>({docs:arr.map(v=>({id:v&&v.id,data:()=>v}))});
  const pending=new Set();
  function notify(p){if(pending.has(p))return;pending.add(p);setTimeout(async()=>{pending.delete(p);const cbs=subs.get(p);if(!cbs||!cbs.size)return;const arr=await list(p);cbs.forEach(cb=>{try{cb(snap(arr))}catch(e){console.error(e)}})},0)}
  function collection(p){
    return {
      doc(id){const k=p+'\u0001'+id;return {
        async get(){const r=await tx(['docs'],'readonly',t=>req(t.objectStore('docs').get(k)));const v=await r;return {exists:!!v,id,data:()=>v?v.v:undefined}},
        async set(o){await tx(['docs'],'readwrite',t=>t.objectStore('docs').put({k,p,v:plain(o)}));await preload(shown(o));notify(p)},
        async delete(){await tx(['docs'],'readwrite',t=>t.objectStore('docs').delete(k));notify(p)}
      }},
      onSnapshot(cb,err){
        if(!subs.has(p))subs.set(p,new Set());subs.get(p).add(cb);
        list(p).then(async arr=>{await preload(arr.flatMap(shown));cb(snap(arr))}).catch(e=>err&&err(e));
        return ()=>subs.get(p).delete(cb);
      }
    };
  }

  /* ---- saving files out (page images, backup zip) ---- */
  const cap=()=>window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform()?window.Capacitor.Plugins:null;
  const b64=b=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=()=>no(r.error);r.readAsDataURL(b)});
  async function save({filename,data}){
    const P=cap();
    if(P&&P.Filesystem&&P.Share){ // phone app: hand the file to the share sheet (save to photos, files, send…)
      const w=await P.Filesystem.writeFile({path:filename,data:await b64(data),directory:'CACHE'});
      await P.Share.share({title:filename,files:[w.uri]});return;
    }
    const u=URL.createObjectURL(data),a=document.createElement('a');a.href=u;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);
  }

  const api={
    db:{collection},
    assets:{upload:putBlob,delete:delBlob},
    user:{id:async()=>'me'},
    downloads:{save}
  };
  window.claude={use:n=>open().then(()=>api[n]||null).catch(()=>null)};
  try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}

  /* ---- Android back button: close the open sheet first, then go back, then leave ---- */
  document.addEventListener('DOMContentLoaded',()=>{
    const P=cap();if(!P||!P.App)return;
    P.App.addListener('backButton',()=>{
      if(document.querySelector('.sheet.on,#guide.on,#ask.on,#menu.on')){document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return}
      if(location.hash&&location.hash!=='#'){history.back();return}
      P.App.exitApp();
    });
  });
})();
