const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const photo = {type: 'image/jpeg', size: 100};
const secondPhoto = {type: 'image/png', size: 200};
const oldPhotos = ['https://example.com/primera.jpg', 'https://example.com/segunda.jpg'];

function setup(status = 201, config = {}) {
  const elements = new Map(), calls = [], revoked = [];
  const values = {nombre:'Monstera', id_categoria:'1', tamano:'Mediana', nivel_cuidado:'Bajo', necesidad_luz:'Indirecta', necesidad_agua:'Semanal', estado_salud:'Excelente', ubicacion:'San Salvador', descripcion:''};
  const node = (tag = '') => ({
    tag, hidden: true, handlers: {}, children: [], options: [{}], files: [], value: '',
    elements: {namedItem: name => ({value: values[name]})},
    addEventListener(key, handler) { this.handlers[key] = handler; },
    setAttribute(key, value) { this[key] = value; },
    removeAttribute(key) { delete this[key]; },
    append(...children) { this.children.push(...children); this.options.push(...children); },
    replaceChildren(...children) { this.children = children; },
    querySelector: selector => el(tag + selector),
    reportValidity: () => true, reset() {}, scrollIntoView() {}, focus() {}
  });
  const el = id => {
    if (!elements.has(id)) elements.set(id, node(id));
    return elements.get(id);
  };
  el('selectedPhotos').querySelectorAll = selector =>
    el('selectedPhotos').children.flatMap(item => item.children).filter(child => child.tag === selector);
  class Form {
    constructor() { this.data = new Map(Object.entries(values).map(([key, value]) => [key, [value]])); }
    get(key) { return this.getAll(key)[0]; }
    getAll(key) { return this.data.get(key) || []; }
    set(key, value) { this.data.set(key, [value]); }
    append(key, value) { this.data.set(key, [...this.getAll(key), value]); }
  }
  class TestURL extends URL {
    static createObjectURL(file) { return 'blob:photo-' + file.size; }
    static revokeObjectURL(url) { revoked.push(url); }
  }
  const respond = (statusCode, data) => ({status: statusCode, ok: statusCode < 400, json: async () => data});
  const ctx = {
    document: {getElementById: el, createElement: node},
    window: {ADOPPLANT_API_URL:'https://api.example/api', addEventListener(){}, location:{search: config.search || '', replace(){}}},
    sessionStorage: {getItem: key => key === 'token' ? 'test-token' : null, removeItem(){}, setItem(){}},
    FormData: Form, AbortController, setTimeout, clearTimeout, URL: TestURL, URLSearchParams,
    async fetch(url, options) {
      calls.push({url, options});
      if (url.includes('/plantas/mias/')) {
        return config.ownStatus ? respond(config.ownStatus, {detail:'Publicación propia no encontrada'}) : respond(200, {
          id_planta: 4, id_usuario: config.owner || 1, nombre:'Monstera', estado_planta:'DISPONIBLE', eliminada:false,
          fotografia_url: oldPhotos[0], fotografias: config.photos
        });
      }
      if (['POST', 'PATCH'].includes(options.method)) {
        return status === 201 ? respond(201, {id_planta:4, nombre:'Monstera', fotografia_url:oldPhotos[0]}) :
          respond(status, {detail:'No se pudo guardar la fotografía'});
      }
      return respond(200, url.endsWith('/usuarios/me') ? {id_usuario:1} : [{id_categoria:1, nombre:'Interior', estado:'ACTIVA'}]);
    }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../views/publicar.js'), 'utf8'), ctx);
  return {
    ctx, el, calls, revoked,
    pick(...files) { el('photograph').files = files; el('photograph').handlers.change(); },
    submit() { return el('publishForm').handlers.submit({preventDefault(){}, currentTarget:el('publishForm')}); }
  };
}

const tick = () => new Promise(resolve => setImmediate(resolve));

test('publica varias fotos elegidas juntas o por separado con autenticación', async () => {
  const s = setup(); await tick();
  s.pick(photo);
  s.pick(secondPhoto);
  assert.equal(s.el('photoCount').textContent, '2 de 5 fotos');
  await s.submit();
  const call = s.calls.find(c => c.options.method === 'POST');
  assert.equal(call.options.headers.Authorization, 'Bearer test-token');
  assert.equal(call.options.headers['Content-Type'], undefined);
  assert.deepEqual(call.options.body.getAll('fotografias'), [photo, secondPhoto]);
  assert.equal(call.options.body.get('fotografia'), undefined);
  assert.equal(call.options.body.get('necesidad_agua'), 'Semanal');
  assert.equal(s.el('viewPublication').href, '/views/planta.html?id=4');
  assert.equal(s.el('publishSuccess').hidden, false);
  assert.equal(s.el('publishForm').hidden, true);
});

test('no anuncia éxito cuando falla la API y conserva la selección para reintentar', async () => {
  const s = setup(503); await tick();
  s.pick(photo, secondPhoto);
  await s.submit();
  assert.equal(s.el('publishSuccess').hidden, true);
  assert.equal(s.el('publishForm').hidden, false);
  assert.match(s.el('formMessage').textContent, /fotografía/);
  assert.equal(s.el('publishButton').disabled, false);
  assert.equal(s.el('photoCount').textContent, '2 de 5 fotos');
});

test('rechaza publicar sin fotos y no reemplaza la selección con archivos inválidos o más de cinco fotos', async () => {
  const s = setup(); await tick();
  await s.submit();
  assert.match(s.el('formMessage').textContent, /al menos una/);
  assert.equal(s.calls.some(c => c.options.method === 'POST'), false);
  s.pick(photo);
  s.pick({type:'text/plain', size:20});
  assert.match(s.el('photoError').textContent, /JPG/);
  s.pick({type:'image/png', size:9 * 1024 * 1024});
  assert.match(s.el('photoError').textContent, /8 MB/);
  s.pick(...Array(5).fill(secondPhoto));
  assert.match(s.el('photoError').textContent, /hasta 5/);
  assert.equal(s.el('photoCount').textContent, '1 de 5 fotos');
});

test('puede editar tras publicar sin perder la foto existente', async () => {
  const s = setup(); await tick();
  s.pick(photo);
  await s.submit();
  s.el('editPublication').handlers.click();
  await s.submit();
  const call = s.calls.find(c => c.options.method === 'PATCH');
  assert.equal(call.url, 'https://api.example/api/plantas/4');
  assert.deepEqual(call.options.body.getAll('fotografias'), []);
  assert.equal(call.options.body.get('conservar_fotografias'), undefined);
  assert.equal(s.el('publishSuccess').hidden, false);
  assert.match(s.el('successTitle').textContent, /actualizada/);
});

test('al editar envía las fotos existentes que conserva y las fotos nuevas por separado', async () => {
  const s = setup(201, {search:'?editar=4', photos:oldPhotos}); await tick();
  assert.ok(s.calls.some(c => c.url.endsWith('/plantas/mias/4')));
  s.el('selectedPhotos').querySelectorAll('button')[0].handlers.click();
  s.pick(secondPhoto);
  await s.submit();
  const call = s.calls.find(c => c.options.method === 'PATCH');
  assert.equal(call.url, 'https://api.example/api/plantas/4');
  assert.deepEqual(JSON.parse(call.options.body.get('conservar_fotografias')), [oldPhotos[1]]);
  assert.deepEqual(call.options.body.getAll('fotografias'), [secondPhoto]);
  assert.equal(s.calls.filter(c => c.options.method === 'POST').length, 0);
});

test('no habilita el formulario para una planta ajena o inexistente', async () => {
  for (const config of [{search:'?editar=4', ownStatus:404}, {search:'?editar=4', owner:2}]) {
    const s = setup(201, config); await tick();
    assert.equal(s.el('publishForm').hidden, true);
    assert.equal(s.calls.filter(c => ['POST','PATCH'].includes(c.options.method)).length, 0);
  }
});
