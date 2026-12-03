const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
function setup({own=false,pending=false,pendingResponse,unavailable=false,postStatus=201,photos,cover}={}) {
  const elements=new Map(),calls=[];
  const node=()=>({hidden:true,children:[],handlers:{},value:'Quiero darle un hogar',addEventListener(k,v){this.handlers[k]=v;},setAttribute(key,value){this[key]=value;},append(...children){this.children.push(...children);},replaceChildren(...children){this.children=children;},showModal(){this.open=true;},close(){this.open=false;},reportValidity(){return true;}});
  const el=id=>{if(!elements.has(id))elements.set(id,node());return elements.get(id);};
  const plant={id_planta:7,id_usuario:own?1:2,nombre:'Monstera',estado_planta:unavailable?'ADOPTADA':'DISPONIBLE',visible:true,eliminada:false,puede_solicitar:true,fotografias:photos,fotografia_url:cover};
  const context={document:{getElementById:el,createElement:node},window:{ADOPPLANT_API_URL:'https://api.example/api',location:{search:'?id=7',replace(){}}},sessionStorage:{getItem:()=> 'token',removeItem(){}},URL,URLSearchParams,AbortController,setTimeout,clearTimeout,
    async fetch(url,options){calls.push({url,options});const post=options.method==='POST';return {ok:!post||postStatus===201,status:post?postStatus:200,json:async()=>post?(postStatus===201?{id_solicitud:9}:{detail:'La planta no está disponible'}):url.endsWith('/usuarios/me')?{id_usuario:1}:url.includes('/solicitudes?')?(pendingResponse ?? (pending?[{id_solicitud:9}]:[])):plant};}};
  vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname,'../views/planta.js'),'utf8'),context);
  return {context,el,calls};
}
const tick=()=>new Promise(r=>setImmediate(r));
test('la foto aparece mientras se comprueban las solicitudes y el envío sigue bloqueado', async () => {
  const cover = 'https://example.com/portada.jpg';
  let finishCheck;
  const pendingResponse = new Promise(resolve => { finishCheck = resolve; });
  const s = setup({cover, pendingResponse});
  await tick();
  assert.equal(s.el('plantDetail').hidden, false);
  assert.equal(s.el('plantImage').src, cover);
  assert.equal(s.el('requestAdoption').disabled, true);
  s.el('requestAdoption').handlers.click();
  assert.equal(s.el('adoptionDialog').open, undefined);
  finishCheck([]);
  await tick();
  assert.equal(s.el('requestAdoption').disabled, false);
});
test('la ficha permite ver cada foto y muestra cuál está seleccionada', async () => {
  const cover = 'https://example.com/primera.jpg', other = 'https://example.com/segunda.png';
  const s = setup({photos:[cover, other], cover}); await tick();
  const gallery = s.el('plantPhotoGallery');
  assert.equal(gallery.hidden, false);
  assert.equal(gallery.children.length, 2);
  assert.equal(s.el('plantImage').src, cover);
  gallery.children[1].handlers.click();
  assert.equal(s.el('plantImage').src, other);
  assert.equal(s.el('plantPhotoCaption').textContent, 'Foto 2 de 2');
  assert.equal(gallery.children[0]['aria-pressed'], 'false');
  assert.equal(gallery.children[1]['aria-pressed'], 'true');
});
test('una publicación antigua muestra su foto principal sin controles extra', async () => {
  const cover = 'https://example.com/portada.jpg';
  const s = setup({cover}); await tick();
  assert.equal(s.el('plantImage').src, cover);
  assert.equal(s.el('plantPhotoGallery').hidden, true);
});
test('planta propia no permite abrir ni enviar solicitud incluso si la API indica permiso',async()=>{const s=setup({own:true});await tick();assert.equal(s.el('requestAdoption').disabled,true);assert.match(s.el('adoptionNotice').textContent,/tú publicaste/);s.el('requestAdoption').handlers.click();await s.el('adoptionForm').handlers.submit({preventDefault(){},currentTarget:s.el('adoptionForm')});assert.equal(s.el('adoptionDialog').open,undefined);assert.equal(s.calls.filter(c=>c.options.method==='POST').length,0);});
test('otra planta permite enviar mensaje y bloquea envíos duplicados',async()=>{const s=setup();await tick();assert.equal(s.el('requestAdoption').disabled,false);s.el('requestAdoption').handlers.click();assert.equal(s.el('adoptionDialog').open,true);const event={preventDefault(){},currentTarget:s.el('adoptionForm')};await s.el('adoptionForm').handlers.submit(event);await s.el('adoptionForm').handlers.submit(event);const posts=s.calls.filter(c=>c.options.method==='POST');assert.equal(posts.length,1);assert.deepEqual(JSON.parse(posts[0].options.body),{id_planta:7,mensaje:'Quiero darle un hogar'});assert.equal(s.el('requestAdoption').disabled,true);assert.equal(s.el('adoptionDialog').open,false);});
test('solicitud pendiente y planta adoptada bloquean nuevas solicitudes',async()=>{for(const options of [{pending:true},{unavailable:true}]){const s=setup(options);await tick();assert.equal(s.el('requestAdoption').disabled,true);}});
test('fallo del servidor no anuncia solicitud enviada',async()=>{const s=setup({postStatus:409});await tick();s.el('requestAdoption').handlers.click();await s.el('adoptionForm').handlers.submit({preventDefault(){},currentTarget:s.el('adoptionForm')});assert.equal(s.el('adoptionDialog').open,true);assert.match(s.el('requestStatus').textContent,/no está disponible/);assert.notEqual(s.el('requestAdoption').textContent,'Solicitud enviada');});
