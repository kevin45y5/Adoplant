(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const token = sessionStorage.getItem('token');
  const login = () => window.location.replace('/views/index.html');
  if (!token) { login(); return; }

  const filters = byId('guideFilters');
  const cards = byId('guideCards');
  const status = byId('guideStatus');
  const feedback = byId('guideFeedback');
  const more = byId('moreGuides');
  const form = byId('guideForm');
  const formStatus = byId('guideFormStatus');
  const dialog = byId('guidePublisher');
  const publish = byId('publishGuide');
  const careFields = byId('guideCareFields');
  const dateFormat = new Intl.DateTimeFormat('es-SV', {dateStyle: 'medium'});
  let listController;
  let nextPage;
  let activeFilters;
  let isAdmin = false;

  function element(tag, content, className = '') {
    const node = document.createElement(tag);
    node.textContent = content;
    if (className) node.className = className;
    return node;
  }

  async function request(path, options = {}) {
    const response = await fetch(window.ADOPPLANT_API_URL + path, {
      ...options,
      signal: options.signal || AbortSignal.timeout(15000),
      headers: {Authorization: 'Bearer ' + token, ...options.headers},
      cache: 'no-store',
    });
    if (response.status === 401) {
      sessionStorage.removeItem('token');
      login();
      throw new Error('Tu sesión venció.');
    }
    return response;
  }

  function renderGuide(guide) {
    const article = element('article', '', guide.oficial ? 'guide-card is-official' : 'guide-card');
    article.append(
      element('span', guide.tipo === 'guia' ? 'Guía' : 'Consejo', 'guide-label'),
      element('h2', guide.titulo),
    );
    if (guide.planta) article.append(element('p', guide.planta, 'guide-plant'));
    article.append(element('p', guide.autor + ' · ' + dateFormat.format(new Date(guide.fecha_publicacion)), 'guide-byline'));

    const details = element('details', '');
    details.append(element('summary', guide.tipo === 'guia' ? 'Leer guía' : 'Leer consejo'));
    const care = element('dl', '');
    for (const [label, value] of [['Luz', guide.luz], ['Riego', guide.riego], ['Sustrato y drenaje', guide.sustrato]]) {
      if (value) care.append(element('dt', label), element('dd', value));
    }
    if (care.childElementCount) details.append(care);
    details.append(element('p', guide.contenido, 'guide-content'));
    if (guide.fuente) {
      const source = element('a', 'Consultar fuente');
      source.href = guide.fuente;
      source.target = '_blank';
      source.rel = 'noopener noreferrer';
      details.append(source);
    }
    if (isAdmin || guide.propia && !guide.oficial) {
      const remove = element('button', 'Retirar publicación', 'guide-plain guide-remove');
      remove.type = 'button';
      remove.addEventListener('click', () => removeGuide(guide, remove));
      details.append(remove);
    }
    article.append(details);
    return article;
  }

  async function loadGuides(append = false) {
    listController?.abort();
    const controller = new AbortController();
    listController = controller;
    if (!append) {
      activeFilters = new URLSearchParams(new FormData(filters));
      if (!activeFilters.get('tipo')) activeFilters.delete('tipo');
      if (!activeFilters.get('origen')) activeFilters.delete('origen');
      cards.replaceChildren();
      nextPage = null;
    }
    const query = new URLSearchParams(activeFilters);
    if (append) query.set('antes_de', nextPage);
    more.hidden = true;
    status.textContent = 'Cargando publicaciones…';
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await request('/guias?' + query, {signal: controller.signal});
      if (!response.ok) throw new Error();
      const page = await response.json();
      if (listController !== controller) return;
      cards.append(...page.guias.map(renderGuide));
      nextPage = page.siguiente;
      status.textContent = cards.childElementCount ? '' : 'No hay publicaciones con estos filtros.';
    } catch (_) {
      if (listController === controller) status.textContent = 'No pudimos cargar la biblioteca. Intenta buscar nuevamente.';
    } finally {
      clearTimeout(timeout);
      if (listController === controller) more.hidden = nextPage == null;
    }
  }

  async function removeGuide(guide, button) {
    if (!window.confirm('¿Retirar «' + guide.titulo + '» de la biblioteca?')) return;
    button.disabled = true;
    try {
      const response = await request('/guias/' + guide.id_guia, {method: 'DELETE'});
      if (!response.ok && response.status !== 404) throw new Error();
      feedback.textContent = 'Se retiró la publicación.';
      await loadGuides();
    } catch (_) {
      button.disabled = false;
      feedback.textContent = 'No pudimos retirar la publicación. Intenta nuevamente.';
    }
  }

  function updateForm() {
    const isGuide = byId('guideType').value === 'guia';
    careFields.hidden = !isGuide;
    byId('plantOptional').hidden = isGuide;
    form.elements.planta.required = isGuide;
    for (const input of careFields.querySelectorAll('input')) {
      input.required = isGuide;
      input.disabled = !isGuide;
    }
  }

  filters.addEventListener('submit', event => {
    event.preventDefault();
    feedback.textContent = '';
    loadGuides();
  });
  byId('clearGuideFilters').addEventListener('click', () => {
    filters.reset();
    feedback.textContent = '';
    loadGuides();
  });
  more.addEventListener('click', () => loadGuides(true));
  byId('guideType').addEventListener('change', updateForm);
  byId('openGuideForm').addEventListener('click', () => {
    formStatus.textContent = '';
    updateForm();
    dialog.showModal();
  });
  byId('cancelGuide').addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (publish.disabled) event.preventDefault(); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (publish.disabled) return;
    const data = Object.fromEntries(new FormData(form));
    for (const key of Object.keys(data)) data[key] = data[key].trim() || null;
    publish.disabled = byId('cancelGuide').disabled = true;
    formStatus.textContent = 'Publicando…';
    try {
      const official = isAdmin && byId('officialGuide').checked;
      const response = await request(official ? '/guias/equipo' : '/guias', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(data),
      });
      if (!response.ok) {
        const message = response.status === 422
          ? 'Revisa el título, los cuidados requeridos, el texto y el enlace antes de publicar.'
          : 'No pudimos publicar tu aporte. Intenta nuevamente.';
        throw new Error(message);
      }
      form.reset();
      dialog.close();
      filters.reset();
      feedback.textContent = 'Tu aporte se publicó en la biblioteca.';
      await loadGuides();
    } catch (error) {
      formStatus.textContent = error.name === 'TimeoutError'
        ? 'La conexión tardó demasiado. Revisa la biblioteca antes de volver a publicar.'
        : error.message;
    } finally {
      publish.disabled = byId('cancelGuide').disabled = false;
    }
  });

  async function start() {
    byId('guideSearch').value = (new URLSearchParams(window.location.search).get('q') || '').slice(0, 110);
    byId('guideLibrary').hidden = false;
    try {
      const profile = await request('/admin/me', {signal: AbortSignal.timeout(2500)});
      isAdmin = profile.ok && (await profile.json()).administrador === true;
      byId('officialOption').hidden = !isAdmin;
    } catch (_) { /* A failed role check leaves community publishing available. */ }
    if (sessionStorage.getItem('token') === token) await loadGuides();
  }

  start();
})();
