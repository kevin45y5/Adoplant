'use strict';
const pubEl = id => document.getElementById(id);
const publicationFields = ['nombre','id_categoria','tamano','nivel_cuidado','necesidad_luz','necesidad_agua','estado_salud','ubicacion','descripcion'];
const maxPublicationPhotos = 5;
let publishedPlant = null;
let editingPublication = false;
let publicationUser = null, publishing = false, booting = false;
let selectedPhotos = [], originalPhotoCount = 0;
function pubMessage(text, error=false) {pubEl('formMessage').hidden=false;pubEl('formMessage').textContent=text;pubEl('formMessage').className=error?'error':'';}
function endPublicationSession() {sessionStorage.removeItem('token');window.location.replace('/views/index.html');}
async function publicationRequest(path, options={}) {
 const token=sessionStorage.getItem('token');if(!token){endPublicationSession();throw new Error('Inicia sesión para publicar.');}
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),90000);
 try {const response=await fetch(window.ADOPPLANT_API_URL+path,{...options,headers:{Authorization:'Bearer '+token},signal:controller.signal,cache:'no-store'});
 if(response.status===401||response.status===403){endPublicationSession();throw new Error('Tu sesión no está disponible. Vuelve a iniciar sesión.');}
 if(response.status===413)throw new Error('El servidor no pudo aceptar el tamaño de la carga. Usa fotos más pequeñas.');
 const data=await response.json().catch(()=>{throw new Error('No se pudo confirmar la respuesta. Revisa el catálogo antes de volver a publicar.');});
 if(!response.ok)throw new Error(typeof data.detail==='string'?data.detail:Array.isArray(data.detail)?data.detail.map(d=>d.msg).join('. '):'No se pudo completar la solicitud.');
 if(sessionStorage.getItem('token')!==token)throw new Error('Tu sesión cambió. Recarga la página.');return data;
 }catch(error){if(error.name==='AbortError')throw new Error('El servidor tardó demasiado. Revisa el catálogo antes de volver a publicar para evitar duplicados.');throw error;}finally{clearTimeout(timer);}
}
async function initializePublication() {
 if(booting)return;booting=true;pubEl('retryPage').hidden=true;
 try {publicationUser=await publicationRequest('/usuarios/me');const categories=await publicationRequest('/categorias');if(!Array.isArray(categories))throw new Error('No se pudieron cargar las categorías.');
 const select=pubEl('plantCategory');while(select.options.length>1)select.remove(1);
 categories.filter(c=>c.estado==='ACTIVA').forEach(c=>{const option=document.createElement('option');option.value=c.id_categoria;option.textContent=c.nombre;select.append(option);});
 if(select.options.length===1)throw new Error('No hay categorías activas para publicar. Intenta más tarde.');
 const editId=new URLSearchParams(window.location.search).get('editar');
 if(editId!==null){
  if(!/^[1-9][0-9]*$/.test(editId))throw new Error('La publicación no es válida.');
  const plant=await publicationRequest('/plantas/mias/'+editId);
  if(Number(plant.id_usuario)!==Number(publicationUser.id_usuario)||plant.eliminada||plant.estado_planta!=='DISPONIBLE')throw new Error('Esta publicación no está disponible para editar.');
  beginPublicationEdit(plant);
 }else{
  try {const saved=JSON.parse(sessionStorage.getItem('plantDraft:'+publicationUser.id_usuario)||'null');if(saved){publicationFields.forEach(name=>{if(typeof saved[name]==='string')pubEl('publishForm').elements.namedItem(name).value=saved[name];});pubMessage('Borrador recuperado. Adjunta nuevamente las fotos antes de publicar.');}}catch(_){/* Un borrador inválido no impide publicar. */}
  renderPublicationPhotos();
 }
 pubEl('publishForm').hidden=false;pubEl('pageStatus').textContent='';
 }catch(error){pubEl('pageStatus').textContent=error.message;pubEl('retryPage').hidden=false;}finally{booting=false;}
}
function validatePublicationPhoto(file) {
 if(!file)throw new Error('Adjunta una fotografía de tu planta.');
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw new Error('Selecciona una imagen JPG, PNG o WebP.');
 if(file.size>8*1024*1024)throw new Error('Cada foto debe pesar como máximo 8 MB.');
}
function savedPublicationPhotos(plant) {
 const urls = plant.fotografias?.length ? plant.fotografias : [plant.fotografia_url];
 return [...new Set(urls)].filter(url => {
  try { return ['http:', 'https:'].includes(new URL(url).protocol); }
  catch (_) { return false; }
 });
}
function clearPublicationPhotos() {
 for (const photo of selectedPhotos) {
  if (photo.file) URL.revokeObjectURL(photo.url);
 }
 selectedPhotos = [];
}
function setPreviewImage(image, url) {
 image.onerror = () => { image.onerror = null; image.src = '/views/icon.jpeg'; };
 image.src = url;
}
function renderPublicationPhotos() {
 const preview = pubEl('photoPreview');
 preview.hidden = selectedPhotos.length === 0;
 pubEl('photoPlaceholder').hidden = !preview.hidden;
 if (!preview.hidden) setPreviewImage(preview, selectedPhotos[0].url);
 else preview.removeAttribute('src');
 pubEl('photoCount').textContent = selectedPhotos.length + ' de ' + maxPublicationPhotos + ' fotos';

 const list = pubEl('selectedPhotos');
 list.replaceChildren();
 list.hidden = selectedPhotos.length === 0;
 selectedPhotos.forEach((photo, index) => {
  const item = document.createElement('li');
  const image = document.createElement('img');
  image.alt = index === 0 ? 'Foto principal' : 'Foto ' + (index + 1);
  setPreviewImage(image, photo.url);
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'remove-photo';
  remove.textContent = '×';
  remove.setAttribute('aria-label', 'Quitar foto ' + (index + 1));
  remove.disabled = publishing;
  remove.addEventListener('click', () => {
   if (publishing) return;
   selectedPhotos.splice(index, 1);
   if (photo.file) URL.revokeObjectURL(photo.url);
   pubEl('photoError').hidden = true;
   renderPublicationPhotos();
   const buttons = list.querySelectorAll('button');
   (buttons[Math.min(index, buttons.length - 1)] || pubEl('photograph')).focus();
  });
  item.append(image, remove);
  list.append(item);
 });
}
pubEl('photograph').addEventListener('change', () => {
 const input = pubEl('photograph');
 const files = Array.from(input.files);
 input.value = '';
 if (publishing || !files.length) return;
 pubEl('photoError').hidden = true;
 try {
  if (selectedPhotos.length + files.length > maxPublicationPhotos) {
   throw new Error('Puedes adjuntar hasta 5 fotos. Quita alguna para agregar otra.');
  }
  files.forEach(validatePublicationPhoto);
  for (const file of files) selectedPhotos.push({file, url: URL.createObjectURL(file)});
  renderPublicationPhotos();
 } catch (error) {
  pubEl('photoError').textContent = error.message;
  pubEl('photoError').hidden = false;
 }
});
pubEl('saveDraft').addEventListener('click',()=>{if(!publicationUser||publishing)return;const data=new FormData(pubEl('publishForm'));const draft={};publicationFields.forEach(name=>draft[name]=String(data.get(name)||''));try{sessionStorage.setItem('plantDraft:'+publicationUser.id_usuario,JSON.stringify(draft));pubMessage('Borrador guardado en esta sesión. Las fotos no se guardan.');}catch(_){pubMessage('No se pudo guardar el borrador en este navegador.',true);}});
pubEl('publishForm').addEventListener('submit',async event=>{
 event.preventDefault();if(publishing||!publicationUser||!event.currentTarget.reportValidity())return;
 if (!selectedPhotos.length) {
  pubMessage('Adjunta al menos una foto de tu planta.', true);
  pubEl('photograph').focus();
  return;
 }
 const form=pubEl('publishForm');const data=new FormData(form);
 const keep = selectedPhotos.filter(photo => !photo.file).map(photo => photo.url);
 if (editingPublication && keep.length !== originalPhotoCount) {
  data.set('conservar_fotografias', JSON.stringify(keep));
 }
 for (const photo of selectedPhotos) {
  if (photo.file) data.append('fotografias', photo.file);
 }
 for(const name of publicationFields){const value=String(data.get(name)||'').trim();if(name!=='descripcion'&&!value){pubMessage('Completa todos los campos obligatorios.',true);return;}data.set(name,value);}
 publishing=true;pubEl('publishButton').disabled=true;pubEl('saveDraft').disabled=true;pubEl('photograph').disabled=true;
 const removeButtons = pubEl('selectedPhotos').querySelectorAll('button');
 removeButtons.forEach(button => { button.disabled = true; });
 pubEl('publishButton').textContent='Guardando…';pubMessage('Estamos guardando tu planta y sus fotos.');
 try{const plant=await publicationRequest(editingPublication ? '/plantas/'+publishedPlant.id_planta : '/plantas',{method:editingPublication?'PATCH':'POST',body:data});if(!Number.isInteger(plant.id_planta))throw new Error('No se pudo confirmar la publicación. Revisa el catálogo antes de volver a intentarlo.');
 try{sessionStorage.removeItem('plantDraft:'+publicationUser.id_usuario);}catch(_){}
 showPublicationSuccess(plant);
 form.reset();clearPublicationPhotos();pubEl('publishSuccess').scrollIntoView({behavior:'smooth',block:'center'});
 }catch(error){pubMessage(error instanceof TypeError?'No se pudo confirmar la publicación. Revisa tu conexión y el catálogo antes de reintentar.':error.message,true);}
 finally{
  publishing=false;pubEl('publishButton').disabled=false;pubEl('saveDraft').disabled=false;pubEl('photograph').disabled=false;
  removeButtons.forEach(button => { button.disabled = false; });
  pubEl('publishButton').textContent=editingPublication?'Guardar cambios →':'Publicar planta →';
 }
});
pubEl('retryPage').addEventListener('click',initializePublication);
window.addEventListener('beforeunload',event=>{if(publishing){event.preventDefault();event.returnValue='';}});
function showPublicationSuccess(plant) {
 publishedPlant=plant;
 try {sessionStorage.setItem('catalogPublishedPlant',String(plant.id_planta));}catch(_){}
 pubEl('publishForm').hidden=true;pubEl('publicationHeading').hidden=true;pubEl('publishSuccess').hidden=false;
 pubEl('successTitle').textContent=editingPublication?'¡Publicación actualizada con éxito!':'¡Publicación creada con éxito!';
 pubEl('successMessage').textContent='Tu planta ahora aparece como disponible para adopción en la comunidad de PlantHaven.';
 pubEl('successPlantName').textContent=plant.nombre;
 pubEl('successCategory').textContent=plant.categoria?.nombre || 'Una nueva compañera verde';
 pubEl('successLocation').textContent='⌖ '+(plant.ubicacion || 'Ubicación por consultar');
 pubEl('successSize').textContent='↕ '+(plant.tamano || 'Tamaño por consultar');
 pubEl('successCare').textContent='♧ '+(plant.nivel_cuidado || 'Cuidados por consultar');
 pubEl('successReference').textContent='REF. PH-'+plant.id_planta;
 const photo=pubEl('successPhoto');photo.alt=plant.nombre;
 setPreviewImage(photo, savedPublicationPhotos(plant)[0] || '/views/icon.jpeg');
 pubEl('viewPublication').href='/views/planta.html?id='+plant.id_planta;
 pubEl('successTitle').focus();
}
function beginPublicationEdit(plant){
 publishedPlant=plant;
 editingPublication=true;
 const form=pubEl('publishForm');
 publicationFields.forEach(name=>{form.elements.namedItem(name).value=String(publishedPlant[name] ?? '');});
 clearPublicationPhotos();
 selectedPhotos = savedPublicationPhotos(plant).map(url => ({url}));
 originalPhotoCount = selectedPhotos.length;
 pubEl('photoError').hidden = true;
 renderPublicationPhotos();
 pubEl('publishSuccess').hidden=true;pubEl('publicationHeading').hidden=false;form.hidden=false;
 pubEl('publishButton').textContent='Guardar cambios →';pubEl('saveDraft').hidden=true;
 pubEl('publicationHeading').querySelector('h1').textContent='Editar publicación';
 pubMessage('Puedes conservar, quitar o agregar fotos. Deja al menos una.');
 form.scrollIntoView({behavior:'smooth',block:'start'});
}
pubEl('editPublication').addEventListener('click',()=>{
 if(!publishedPlant || publishing)return;
 beginPublicationEdit(publishedPlant);
});
initializePublication();
