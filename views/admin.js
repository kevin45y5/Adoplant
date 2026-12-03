'use strict';

const adm = id => document.getElementById(id);
const adminToken = sessionStorage.getItem('token');
const secciones = {
  ADMINISTRADOR: ['pendientes', 'usuarios', 'plantas', 'reportes', 'metricas', 'historial', 'equipo'],
  MODERADOR: ['pendientes', 'plantas', 'reportes'],
  ANALISTA: ['metricas'],
};
const funciones = {
  ADMINISTRADOR: 'Administración completa',
  MODERADOR: 'Moderación',
  ANALISTA: 'Métricas generales',
  SIN_ACCESO: 'Sin acceso al panel',
};
const columnas = {
  pendientes: ['Recibido', 'Reporte', 'Cuenta reportada', 'Motivo', 'Acción'],
  usuarios: ['Usuario', 'Correo', 'Estado', 'Acción'],
  plantas: ['Publicación', 'Donante', 'Visibilidad', 'Acción'],
  reportes: ['Reporte', 'Cuenta reportada', 'Motivo', 'Estado', 'Acción'],
  historial: ['Fecha', 'Cuenta del equipo', 'Acción', 'Referencia', 'Detalle'],
  equipo: ['Cuenta del equipo', 'Función', 'Estado', 'Acción'],
};
const fechaAdmin = new Intl.DateTimeFormat('es-SV', {dateStyle: 'short', timeStyle: 'short'});
const formatoFecha = value => value ? fechaAdmin.format(new Date(value)) : '—';
const adminNode = (tag, text) => {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
};

let adminUser = null;
let adminTab = 'pendientes';
let adminPage = 1;
let adminBusy = false;
let adminPending = null;
let adminVersion = 0;

async function adminApi(path, options = {}) {
  if (!adminToken || sessionStorage.getItem('token') !== adminToken) {
    window.location.replace('/views/index.html');
    throw new Error('Inicia sesión.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(window.ADOPPLANT_API_URL + '/admin' + path, {
      ...options, headers: {Authorization: 'Bearer ' + adminToken, 'Content-Type': 'application/json'},
      cache: 'no-store', signal: controller.signal,
    });
    if (response.status === 401) {
      adminUser = null;
      adm('adminPanel').hidden = true;
      if (sessionStorage.getItem('token') === adminToken) sessionStorage.removeItem('token');
      window.location.replace('/views/index.html');
      throw new Error('Tu sesión venció.');
    }
    const data = await response.json();
    if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'No se pudo completar la operación.');
    if (sessionStorage.getItem('token') !== adminToken) throw new Error('La sesión cambió.');
    return data;
  } catch (error) {
    if (error.name === 'AbortError') throw new Error('El servidor tardó demasiado. Consulta el estado antes de reintentar.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function abrirConfirmacion(action) {
  adminPending = action;
  adm('adminDialogTitle').textContent = action.title;
  adm('adminDialogText').textContent = action.description;
  adm('adminReason').value = '';
  adm('adminReason').hidden = !action.reason;
  adm('adminReasonLabel').hidden = !action.reason;
  adm('adminActionStatus').textContent = '';
  adm('adminDialog').showModal();
}

function definirFila(row) {
  if (adminTab === 'historial') {
    return {values: [formatoFecha(row.fecha), row.actor, row.accion, row.entidad + ' #' + row.id_objetivo, row.detalle || '—']};
  }
  if (adminTab === 'equipo') {
    return {
      values: [row.nombre + ' ' + row.apellido + ' · #' + row.id_usuario, funciones[row.rol], row.estado],
      title: 'Cambiar función',
      disabled: row.id_usuario === adminUser.id_usuario,
      run: () => {
        adm('adminMemberId').value = row.id_usuario;
        adm('adminMemberRole').value = row.rol;
        adm('adminMemberRole').focus();
      },
    };
  }
  if (adminTab === 'usuarios') {
    const activo = row.estado === 'ACTIVO';
    const title = activo ? 'Bloquear usuario' : 'Reactivar usuario';
    return {
      values: [row.nombre + ' ' + row.apellido + ' · #' + row.id_usuario, row.correo, row.estado],
      title,
      disabled: activo && row.id_usuario === adminUser.id_usuario,
      run: () => abrirConfirmacion({
        title, path: '/usuarios/' + row.id_usuario + '/estado',
        body: {estado: activo ? 'BLOQUEADO' : 'ACTIVO'}, description: row.nombre + ' · ' + row.correo,
      }),
    };
  }
  if (adminTab === 'plantas') {
    const title = row.visible ? 'Ocultar publicación' : 'Mostrar publicación';
    return {
      values: [row.nombre + ' · #' + row.id_planta, 'Usuario #' + row.id_usuario,
        row.eliminada ? 'Retirada' : row.visible ? 'Visible' : 'Oculta'],
      title, disabled: row.eliminada,
      run: () => abrirConfirmacion({
        title, path: '/plantas/' + row.id_planta + '/moderacion', reason: true,
        body: {visible: !row.visible, eliminada: false}, description: row.nombre,
      }),
    };
  }
  const pendiente = row.estado === 'EN_REVISION';
  const title = pendiente ? 'Resolver reporte' : 'Reabrir reporte';
  const reporte = ['#' + row.id_reporte, 'Usuario #' + row.id_reportado, row.motivo];
  return {
    values: adminTab === 'pendientes' ? [formatoFecha(row.fecha_creacion), ...reporte]
      : [...reporte, pendiente ? 'En revisión' : 'Resuelto'],
    title,
    run: () => abrirConfirmacion({
      title, path: '/reportes/' + row.id_reporte,
      body: {estado: pendiente ? 'RESUELTO' : 'EN_REVISION'},
      description: 'Reporte #' + row.id_reporte + ' · Usuario #' + row.id_reportado + ' · ' + row.motivo,
    }),
  };
}

function renderAdminRows(rows) {
  const heading = adminNode('tr', '');
  for (const label of columnas[adminTab]) {
    const cell = adminNode('th', label);
    cell.scope = 'col';
    heading.append(cell);
  }
  adm('adminHead').replaceChildren(heading);
  adm('adminRows').replaceChildren(...rows.map(row => {
    const {values, title, disabled, run} = definirFila(row);
    const tr = adminNode('tr', '');
    tr.append(...values.map(value => adminNode('td', value)));
    if (run) {
      const cell = adminNode('td', '');
      const button = adminNode('button', title);
      button.className = 'row-action';
      button.type = 'button';
      button.disabled = Boolean(disabled);
      button.onclick = run;
      cell.append(button);
      tr.append(cell);
    }
    return tr;
  }));
  adm('adminEmpty').textContent = adminTab === 'pendientes' ? 'Estás al día con los reportes.' :
    adminTab === 'historial' ? 'Todavía no hay acciones registradas desde que se activó el historial.' : 'No hay resultados.';
  adm('adminEmpty').hidden = rows.length > 0;
  adm('adminPage').textContent = 'Página ' + adminPage;
  adm('adminPrev').disabled = adminPage === 1;
}

async function loadAdminRows() {
  if (!adminUser || adminTab === 'metricas') return;
  const version = ++adminVersion;
  adm('adminStatus').textContent = 'Cargando…';
  adm('retryAdmin').hidden = true;
  try {
    const pageSize = 20;
    const offset = (adminPage - 1) * pageSize;
    const pageQuery = '?limit=' + pageSize + '&skip=' + offset;
    const search = encodeURIComponent(adm('adminQuery').value.trim());
    const paths = {
      usuarios: '/usuarios?limite=20&pagina=' + adminPage + '&buscar=' + search,
      plantas: '/plantas' + pageQuery + '&q=' + search,
      pendientes: '/reportes/pendientes' + pageQuery,
      reportes: '/reportes' + pageQuery,
      historial: '/historial' + pageQuery,
      equipo: '/equipo' + pageQuery,
    };
    const data = await adminApi(paths[adminTab]);
    if (version !== adminVersion) return;
    const rows = Array.isArray(data) ? data : data.usuarios ?? data.filas;
    if (!Array.isArray(rows)) throw new Error('Respuesta inválida.');
    if (adminTab === 'pendientes') {
      adm('adminReportCount').textContent = data.total + (data.total === 1 ? ' reporte en revisión' : ' reportes en revisión');
    }
    if (!rows.length && adminPage > 1) {
      adminPage--;
      await loadAdminRows();
      return;
    }
    renderAdminRows(rows);
    const more = data.hay_mas ?? (typeof data.total === 'number' ? offset + rows.length < data.total : rows.length === pageSize);
    adm('adminNext').disabled = !more;
    adm('adminStatus').textContent = '';
  } catch (error) {
    if (version !== adminVersion) return;
    adm('adminStatus').textContent = error.message;
    adm('retryAdmin').hidden = false;
  }
}

function mostrarSeccionAdmin(seccion) {
  if (!adminUser || adminBusy || !secciones[adminUser.rol]?.includes(seccion)) return;
  adminTab = seccion;
  adminPage = 1;
  adminVersion++;
  const esMetricas = seccion === 'metricas';
  adm('adminGestion').hidden = esMetricas;
  adm('adminMetricas').hidden = !esMetricas;
  adm('adminStatus').textContent = '';
  adm('retryAdmin').hidden = true;
  document.querySelectorAll('[data-admin-tab]').forEach(button => {
    const activa = button.dataset.adminTab === seccion;
    button.hidden = !secciones[adminUser.rol].includes(button.dataset.adminTab);
    button.classList.toggle('selected', activa);
    button.setAttribute('aria-pressed', String(activa));
  });
  if (esMetricas) {
    panelMetricas.cargar();
    return;
  }
  panelMetricas.cancelarVista();
  adm('adminQuery').value = '';
  adm('adminSearch').hidden = !['usuarios', 'plantas'].includes(seccion);
  adm('adminPendientes').hidden = seccion !== 'pendientes';
  adm('adminReportCount').textContent = '';
  adm('adminMemberForm').hidden = seccion !== 'equipo';
  adm('adminHead').replaceChildren();
  adm('adminRows').replaceChildren();
  adm('adminEmpty').hidden = true;
  adm('adminPrev').disabled = true;
  adm('adminNext').disabled = true;
  loadAdminRows();
}

async function initializeAdmin() {
  try {
    adminUser = await adminApi('/me');
    const disponibles = secciones[adminUser.rol];
    if (!disponibles) throw new Error('Tu cuenta no tiene acceso al panel.');
    adm('adminIdentity').textContent = 'Hola, ' + adminUser.nombre + ' · ' + funciones[adminUser.rol];
    adm('adminPanel').hidden = false;
    const solicitada = window.location.hash.slice(1);
    mostrarSeccionAdmin(disponibles.includes(solicitada) ? solicitada : disponibles[0]);
  } catch (error) {
    adm('adminPanel').hidden = true;
    adm('adminIdentity').textContent = 'Acceso restringido';
    adm('adminStatus').textContent = error.message;
    adm('retryAdmin').hidden = false;
  }
}

document.querySelectorAll('[data-admin-tab]').forEach(button => button.onclick = () => mostrarSeccionAdmin(button.dataset.adminTab));
adm('adminSearch').onsubmit = event => { event.preventDefault(); adminPage = 1; loadAdminRows(); };
adm('adminPrev').onclick = () => { if (adminPage > 1) { adminPage--; loadAdminRows(); } };
adm('adminNext').onclick = () => { adminPage++; loadAdminRows(); };
adm('retryAdmin').onclick = initializeAdmin;
adm('adminMemberForm').onsubmit = event => {
  event.preventDefault();
  const id = Number(adm('adminMemberId').value);
  const rol = adm('adminMemberRole').value;
  abrirConfirmacion({
    path: '/equipo/' + id, body: {rol}, title: 'Cambiar permisos',
    description: 'Usuario #' + id + ' · ' + funciones[rol],
  });
};
adm('adminCancel').onclick = () => {
  if (!adminBusy) { adminPending = null; adm('adminDialog').close(); }
};
adm('adminDialog').addEventListener('cancel', event => {
  if (adminBusy) event.preventDefault();
  else adminPending = null;
});
adm('adminConfirm').onclick = async () => {
  if (adminBusy || !adminPending) return;
  const action = adminPending;
  const body = {...action.body};
  if (action.reason) {
    body.motivo = adm('adminReason').value.trim();
    if (!body.motivo) { adm('adminActionStatus').textContent = 'Escribe el motivo para continuar.'; return; }
  }
  adminBusy = adm('adminConfirm').disabled = adm('adminCancel').disabled = true;
  try {
    await adminApi(action.path, {method: 'PATCH', body: JSON.stringify(body)});
    adm('adminDialog').close();
    adminPending = null;
    if (adminTab === 'equipo') adm('adminMemberForm').reset();
    await loadAdminRows();
  } catch (error) {
    adm('adminActionStatus').textContent = error.message;
  } finally {
    adminBusy = adm('adminConfirm').disabled = adm('adminCancel').disabled = false;
  }
};
initializeAdmin();
