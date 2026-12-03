'use strict';
const detailEl = id => document.getElementById(id);
let detailPlant = null, detailUser = null, sendingAdoption = false, adoptionSent = false;
let adoptionCheck = 'pending';
function canAdopt(plant, user) {
  return Boolean(plant && user && Number(plant.id_usuario) !== Number(user.id_usuario) && plant.estado_planta === 'DISPONIBLE' && plant.visible === true && !plant.eliminada && plant.puede_solicitar === true);
}
async function detailRequest(path, options = {}) {
  const token = sessionStorage.getItem('token');
  if (!token) { window.location.replace('/views/index.html'); throw new Error('Inicia sesión para continuar.'); }
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 60000);
  try {
    const r = await fetch(window.ADOPPLANT_API_URL + path, {...options, headers:{Authorization:'Bearer '+token,...options.headers},signal:controller.signal,cache:'no-store'});
    if (r.status === 401) { sessionStorage.removeItem('token');window.location.replace('/views/index.html');throw new Error('Tu sesión venció.'); }
    const data = await r.json();
    if (!r.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'No se pudo completar la operación.');
    if (sessionStorage.getItem('token') !== token) throw new Error('Tu sesión cambió. Recarga la página.');
    return data;
  } catch(error) { if(error.name === 'AbortError') throw new Error('El servidor tardó demasiado. Vuelve a consultar el estado antes de reintentar.'); throw error; }
  finally {clearTimeout(timer);}
}
function mayRequestAdoption() {
  return adoptionCheck === 'ready' && !adoptionSent && canAdopt(detailPlant, detailUser);
}

function updateAdoptionButton() {
  const button = detailEl('requestAdoption');
  const notice = detailEl('adoptionNotice');
  if (canAdopt(detailPlant, detailUser) && adoptionCheck !== 'ready') {
    button.disabled = true;
    button.textContent = adoptionCheck === 'pending' ? 'Comprobando disponibilidad…' : 'Disponibilidad por comprobar';
    notice.textContent = adoptionCheck === 'failed' ? 'Reintenta la consulta para poder solicitar la adopción.' : '';
    return;
  }
  const own = detailPlant && detailUser && Number(detailPlant.id_usuario) === Number(detailUser.id_usuario);
  const allowed = mayRequestAdoption();
  button.disabled = !allowed;
  button.textContent = own ? 'Esta es tu publicación' : adoptionSent ? 'Solicitud enviada' : allowed ? 'Solicitar adopción →' : 'No disponible para solicitar';
  notice.textContent = own ? 'No puedes solicitar la adopción de una planta que tú publicaste.' : adoptionSent ? 'Tu solicitud está pendiente de respuesta de la persona donante.' : !allowed ? 'Esta planta no está disponible para nuevas solicitudes.' : '';
}
function renderPlantPhotos(plant) {
  const candidates = Array.isArray(plant.fotografias) ? plant.fotografias : [];
  const photos = [...new Set([...candidates, plant.fotografia_url].flatMap(source => {
    try {
      const url = new URL(source);
      return ['http:', 'https:'].includes(url.protocol) ? [url.href] : [];
    } catch (_) { return []; }
  }))];
  const img = detailEl('plantImage');
  const frame = detailEl('plantPhotoFrame');
  const caption = detailEl('plantPhotoCaption');
  const gallery = detailEl('plantPhotoGallery');
  const motion = window.plantMotion;
  const thumbnails = [];
  let selected = -1;
  let pointer;
  let stopEntrance;
  let slide;

  const fallback = () => {
    img.onerror = null;
    img.src = '/views/icon.jpeg';
    img.className = 'fallback';
    img.alt = 'Fotografía no disponible';
  };
  function showPhoto(index) {
    if (index === selected || index < 0 || (index > 0 && index >= photos.length)) return;
    const previous = selected;
    selected = index;
    stopEntrance?.();
    slide?.cancel();
    thumbnails.forEach((button, position) => {
      button.setAttribute('aria-pressed', String(position === index));
    });
    caption.textContent = photos.length > 1
      ? 'Foto ' + (index + 1) + ' de ' + photos.length
      : photos.length ? 'Fotografía de la publicación' : 'Sin fotografía';
    if (!photos.length) { fallback(); return; }
    img.onerror = fallback;
    img.alt = photos.length > 1 ? plant.nombre + ', ' + caption.textContent : plant.nombre;
    img.className = photos.length > 1 ? 'gallery-photo' : '';
    img.src = photos[index];
    if (previous >= 0 && motion && img.decode) {
      img.decode().then(() => {
        if (selected === index && img.src === photos[index]) {
          slide = motion.slidePhoto(img, Math.sign(index - previous));
        }
      }).catch(() => {});
    }
  }

  const swipe = photos.length > 1;
  frame.setAttribute('data-swipe', String(swipe));
  frame.tabIndex = swipe ? 0 : -1;
  frame.onkeydown = swipe ? event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    showPhoto(selected + (event.key === 'ArrowLeft' ? -1 : 1));
  } : null;
  frame.onpointerdown = swipe ? event => {
    if (event.isPrimary === false || event.button !== 0) return;
    pointer = {id: event.pointerId, x: event.clientX, y: event.clientY};
    frame.setPointerCapture?.(event.pointerId);
  } : null;
  frame.onpointerup = swipe ? event => {
    if (!pointer || pointer.id !== event.pointerId) return;
    const x = event.clientX - pointer.x, y = event.clientY - pointer.y;
    pointer = null;
    if (Math.abs(x) < 36 || Math.abs(x) <= Math.abs(y) * 1.35) return;
    showPhoto(selected + (x < 0 ? 1 : -1));
  } : null;
  frame.onpointercancel = frame.onlostpointercapture = () => { pointer = null; };
  if (photos.length > 1) {
    photos.forEach((source, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-label', 'Ver foto ' + (index + 1));
      button.setAttribute('aria-controls', 'plantImage');
      const thumb = document.createElement('img');
      thumb.alt = '';
      thumb.loading = 'lazy';
      thumb.onerror = () => { thumb.onerror = null; thumb.src = '/views/icon.jpeg'; };
      thumb.src = source;
      button.append(thumb);
      button.addEventListener('click', () => showPhoto(index));
      thumbnails.push(button);
    });
  }
  gallery.replaceChildren(...thumbnails);
  gallery.hidden = thumbnails.length === 0;
  showPhoto(0);
  if (photos.length) stopEntrance = motion?.expandPhoto(plant.id_planta, img);
}
function renderPlant() {
  const p = detailPlant;
  detailEl('plantTitle').textContent=p.nombre;document.title=p.nombre+' · PlantHaven';
  detailEl('plantCareGuide').href = '/views/guias.html?q=' + encodeURIComponent(p.nombre);
  detailEl('plantType').textContent=p.categoria?.nombre || 'Planta en adopción';
  detailEl('plantRef').textContent='REF. PH-'+p.id_planta;
  const state = p.estado_planta === 'DISPONIBLE' ? '● Disponible para adopción' : p.estado_planta === 'ADOPTADA' ? 'Adoptada' : 'Adopción en proceso';
  detailEl('plantState').textContent=detailEl('photoState').textContent=state;
  renderPlantPhotos(p);
  detailEl('plantFacts').replaceChildren();
  [['Tipo',p.categoria?.nombre],['Tamaño',p.tamano],['Luz',p.necesidad_luz],['Cuidado',p.nivel_cuidado],['Salud',p.estado_salud],['Zona',p.ubicacion]].forEach(([label,value])=>{const box=document.createElement('div'),title=document.createElement('small'),text=document.createElement('strong');box.className='fact';title.textContent=label;text.textContent=value || 'No especificado';box.append(title,text);detailEl('plantFacts').append(box);});
  detailEl('plantDescription').textContent=p.descripcion || 'La persona donante no añadió una descripción.';
  detailEl('waterNeed').textContent=p.necesidad_agua;detailEl('lightNeed').textContent=p.necesidad_luz;detailEl('careNeed').textContent=p.nivel_cuidado;
  detailEl('ownerNote').textContent=Number(p.id_usuario)===Number(detailUser.id_usuario)?'Publicada por ti · Esta planta está buscando una nueva familia.':'Tu solicitud llegará a la persona que publicó esta planta.';
  updateAdoptionButton();
}
async function loadPlantDetail() {
  detailEl('retryDetail').hidden=true;detailEl('plantDetail').hidden=true;detailEl('detailStatus').textContent='Cargando la planta…';
  try {
    const id=new URLSearchParams(window.location.search).get('id');
    if(!/^[1-9][0-9]*$/.test(id || ''))throw new Error('La publicación no es válida. Vuelve al catálogo y selecciona una planta.');
    [detailUser, detailPlant] = await Promise.all([detailRequest('/usuarios/me'), detailRequest('/plantas/' + id)]);
    adoptionSent = false;
    adoptionCheck = canAdopt(detailPlant, detailUser) ? 'pending' : 'ready';
    renderPlant();detailEl('plantDetail').hidden=false;detailEl('detailStatus').textContent='';
    if (adoptionCheck === 'pending') {
      const pending = await detailRequest('/solicitudes?tipo=enviadas&estado=PENDIENTE&id_planta=' + id + '&limite=1');
      if (!Array.isArray(pending)) throw new Error('No se pudo comprobar si ya enviaste una solicitud.');
      adoptionSent = pending.length > 0;
      adoptionCheck = 'ready';
      updateAdoptionButton();
    }
  } catch (error) {
    if (!detailEl('plantDetail').hidden) {
      adoptionCheck = 'failed';
      updateAdoptionButton();
    }
    detailEl('detailStatus').textContent = error.message;
    detailEl('retryDetail').hidden = false;
  }
}
detailEl('requestAdoption').addEventListener('click',()=>{if(!mayRequestAdoption())return;detailEl('requestStatus').textContent='';detailEl('adoptionDialog').showModal();});
detailEl('closeAdoption').addEventListener('click',()=>{if(!sendingAdoption)detailEl('adoptionDialog').close();});
detailEl('adoptionDialog').addEventListener('cancel',event=>{if(sendingAdoption)event.preventDefault();});
detailEl('adoptionForm').addEventListener('submit',async event=>{
  event.preventDefault();if(sendingAdoption||!mayRequestAdoption()||!event.currentTarget.reportValidity())return;
  const message=detailEl('adoptionMessage').value.trim();if(!message){detailEl('requestStatus').textContent='Escribe un mensaje para la persona donante.';return;}
  sendingAdoption=true;detailEl('sendAdoption').disabled=true;detailEl('requestStatus').className='';detailEl('requestStatus').textContent='Enviando solicitud…';
  try {const result=await detailRequest('/solicitudes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id_planta:detailPlant.id_planta,mensaje:message})});if(!Number.isInteger(result.id_solicitud))throw new Error('No se pudo confirmar la solicitud. Recarga la página para consultar su estado.');adoptionSent=true;updateAdoptionButton();detailEl('adoptionDialog').close();window.location.href='/views/solicitudes.html?tipo=enviadas&vista=enviada&id='+result.id_solicitud;}
  catch(error){detailEl('requestStatus').className='error';detailEl('requestStatus').textContent=error.message;}
  finally{sendingAdoption=false;detailEl('sendAdoption').disabled=false;}
});
detailEl('retryDetail').addEventListener('click',loadPlantDetail);
loadPlantDetail();
