/**
 * Biblioteca de las Cosas · Backend en Google Apps Script
 * --------------------------------------------------------
 * 1. Crea una Google Sheet vacía → Extensiones → Apps Script.
 * 2. Pega este código, guarda y ejecuta la función `setup` una vez (acepta los permisos).
 * 3. Cambia la clave del personal en Configuración del proyecto → Propiedades del script → CLAVE.
 * 4. En Apps Script: + → HTML, llámalo exactamente «index» y pega index.html.
 * 5. Implementar → Nueva implementación → Aplicación web
 *      Ejecutar como: Yo   ·   Quién tiene acceso: Cualquier persona
 * 6. La URL que termina en /exec ES la web. Compártela tal cual.
 *
 * Si ya tenías una versión anterior instalada, las pestañas nuevas
 * (Reservas y Usuarios) se crean solas la primera vez que se usan.
 */

const TZ = 'Europe/Madrid';
const COLS = {
  Objetos:   ['id','codigo','nombre','categoria','unidades','estado','ubicacion','dias','procedencia','descripcion','alta','foto'],
  Prestamos: ['id','itemId','persona','contacto','telefono','salida','devolucion','notas','devuelto','reservaId','retraso'],
  Reservas:  ['id','itemId','nombre','contacto','telefono','recogida','notas','estado','creada','prestamoId'],
  Usuarios:  ['id','nombre','contacto','telefono','tipo','estado','alta','notas','sancionHasta','retrasos','consentimiento'],
  // Bolsa de material reutilizable (material que se regala)
  Material:    ['id','codigo','nombre','categoria','cantidad','estado','descripcion','alta','situacion','foto'],
  Solicitudes: ['id','codigo','materialId','nombre','contacto','telefono','tipo','entidad','motivo','unidades','creada','estado','ronda','adjudicada','limite','notas'],
  // Taller con cita previa
  Maquinas:    ['id','codigo','nombre','zona','formacion','estado','descripcion'],
  Citas:       ['id','codigo','fecha','franja','nombre','contacto','telefono','proyecto','maquinas','personas','estado','creada','notas']
};

/* ---------- reglas (ajústalas a vuestro funcionamiento) ---------- */
const RESERVA_MAX_DIAS = 14;        // con cuánta antelación se puede reservar
const RESERVA_MARGEN_DIAS = 2;      // días de cortesía tras la fecha de recogida antes de caducar
const RESERVA_MAX_POR_PERSONA = 2;  // reservas activas a la vez por persona
const PENALIZACION_POR_DIA = 2;     // días sin poder reservar por cada día de retraso al devolver
const DIAS_RECOGIDA = [1, 2, 3, 4]; // 1 = lunes … 4 = jueves (horario del CircuLab)

/* ---------- reglas de la Bolsa de material (Procedimiento de la Borsa de material reutilitzable UAB) ----------
   Las solicitudes se ordenan, de más a menos importante, por:
     1) tipo de solicitante (1 → 5)
     2) no haber recibido material en las dos últimas adjudicaciones
     3) fecha de la solicitud (la más antigua primero)                                         */
const TIPOS_SOLICITANTE = {
  1: 'Unidad de gestión de la UAB',
  2: 'Institución pública',
  3: 'Entidad sin ánimo de lucro vinculada a la UAB',
  4: 'Entidad sin ánimo de lucro no vinculada a la UAB',
  5: 'Particular o empresa privada'
};
const BOLSA_MAX_PARTICULAR = 3;     // productos por adjudicación (si hay más de un solicitante)
const BOLSA_MAX_ENTIDAD = 5;
const BOLSA_DIAS_RECOGIDA = 7;      // días naturales para recoger tras la adjudicación
const BOLSA_DIAS_CADUCIDAD = 30;    // sin solicitudes en 30 días → sale de la bolsa (reciclaje)
const ORDENADOR = /ordenador|port[aàá]til|\bpc\b|sobremesa|computador/i; // monitores, teclados… no cuentan como ordenador

/* ---------- reglas del taller (cita previa) ----------
   Horario del CircuLab: de lunes a jueves, de 9:30 a 13:30 y de 15:00 a 17:00. */
const FRANJAS = ['09:30-11:30', '11:30-13:30', '15:00-17:00'];
const TALLER_DIAS = [1, 2, 3, 4];          // lunes a jueves
const TALLER_AFORO = 20;                   // personas a la vez en el taller
const TALLER_MAX_PERSONAS = 6;             // personas por cita (grupo)
const TALLER_ANTELACION = 21;              // días que se pueden reservar por adelantado
const TALLER_MAX_CITAS = 3;                // citas futuras activas por persona
const TALLER_PENAL_NO_PRESENTADO = 7;      // días sin reservar si no se presenta

/* ---------- configuración inicial ---------- */
function setup() {
  Object.keys(COLS).forEach(n => hoja(n));
  carpetaFotos(); // pide el permiso de Google Drive y crea la carpeta de fotos
  if (!leer('Maquinas').length) maquinasIniciales();
  const inv = inventarioInicial();   // objetos de la Biblioteca y material de la Bolsa
  Logger.log('Inventario cargado: ' + inv.objetos + ' objetos, ' + inv.material + ' materiales (0 = ya había datos)');
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('CLAVE')) props.setProperty('CLAVE', 'cambia-esta-clave');
}

function hoja(nombre) {
  const ss = SpreadsheetApp.getActive();
  const cols = COLS[nombre];
  let sh = ss.getSheetByName(nombre);
  if (!sh) sh = ss.insertSheet(nombre);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');
  } else {
    // añade columnas nuevas si la hoja venía de una versión anterior
    const head = sh.getRange(1, 1, 1, Math.max(sh.getLastColumn(), 1)).getValues()[0];
    if (head.length < cols.length || cols.some((c, i) => head[i] !== c)) {
      sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    }
  }
  return sh;
}

/* ---------- utilidades ---------- */
const hoy = () => Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
const nuevoId = () => Utilities.getUuid().replace(/-/g, '').slice(0, 10);
const norm = s => String(s || '').trim().toLowerCase();

function sumarDias(fecha, dias) {
  const d = new Date(fecha + 'T12:00:00');
  d.setDate(d.getDate() + Number(dias));
  return Utilities.formatDate(d, TZ, 'yyyy-MM-dd');
}
function diaSemana(fecha) { return new Date(fecha + 'T12:00:00').getDay(); }
function diasEntre(a, b) { return Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000); }
const fechaES = f => String(f).split('-').reverse().join('/');
const sancionado = u => !!(u && u.sancionHasta && u.sancionHasta >= hoy());

function leer(nombre) {
  const sh = hoja(nombre), cols = COLS[nombre];
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, cols.length).getValues()
    .filter(r => r[0] !== '')
    .map(r => {
      const o = {};
      cols.forEach((c, i) => {
        const v = r[i];
        o[c] = v instanceof Date ? Utilities.formatDate(v, TZ, 'yyyy-MM-dd') : String(v);
      });
      return o;
    });
}

function filaDe(nombre, id) {
  const sh = hoja(nombre);
  if (sh.getLastRow() < 2) return -1;
  const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return -1;
}

function escribir(nombre, obj, fila) {
  const sh = hoja(nombre), cols = COLS[nombre];
  if (fila == null) fila = filaDe(nombre, obj.id);
  if (fila < 0) fila = sh.getLastRow() + 1;
  sh.getRange(fila, 1, 1, cols.length).setNumberFormat('@')
    .setValues([cols.map(c => obj[c] == null ? '' : String(obj[c]))]);
}

function buscar(nombre, id) {
  const o = leer(nombre).find(x => x.id === id);
  if (!o) throw new Error('No se ha encontrado el registro');
  return o;
}

/* ---------- estado de las reservas ---------- */
function estadoReserva(r) {
  if ((r.estado === 'pendiente' || r.estado === 'confirmada') && r.recogida < sumarDias(hoy(), -RESERVA_MARGEN_DIAS)) return 'caducada';
  return r.estado;
}
const reservaActiva = r => ['pendiente', 'confirmada'].includes(estadoReserva(r));

function ocupacion(itemId, excluirReserva) {
  const prestadas = leer('Prestamos').filter(p => p.itemId === itemId && !p.devuelto).length;
  const reservadas = leer('Reservas').filter(r => r.itemId === itemId && reservaActiva(r) && r.id !== excluirReserva).length;
  return { prestadas, reservadas };
}

/* ---------- datos para la página ---------- */
function datos(completo) {
  const items = leer('Objetos');
  const prestamos = leer('Prestamos');
  const reservas = leer('Reservas').map(r => Object.assign(r, { estado: estadoReserva(r) }));
  const prest = {}, res = {};
  prestamos.filter(p => !p.devuelto).forEach(p => prest[p.itemId] = (prest[p.itemId] || 0) + 1);
  reservas.filter(r => r.estado === 'pendiente' || r.estado === 'confirmada')
    .forEach(r => res[r.itemId] = (res[r.itemId] || 0) + 1);
  items.forEach(i => {
    i.unidades = Number(i.unidades) || 0;
    i.dias = Number(i.dias) || 14;
    i.prestadas = prest[i.id] || 0;
    i.reservadas = res[i.id] || 0;
  });
  const reglas = { maxDias: RESERVA_MAX_DIAS, diasRecogida: DIAS_RECOGIDA, penalizacion: PENALIZACION_POR_DIA,
    bolsa: { tipos: TIPOS_SOLICITANTE, maxParticular: BOLSA_MAX_PARTICULAR, maxEntidad: BOLSA_MAX_ENTIDAD,
             diasRecogida: BOLSA_DIAS_RECOGIDA, diasCaducidad: BOLSA_DIAS_CADUCIDAD,
             ronda: Number(PropertiesService.getScriptProperties().getProperty('RONDA') || 0),
             ultima: PropertiesService.getScriptProperties().getProperty('RONDA_FECHA') || '' } };
  const bolsa = datosBolsa(completo);
  const taller = datosTaller(completo);
  reglas.taller = { franjas: FRANJAS, dias: TALLER_DIAS, aforo: TALLER_AFORO, maxPersonas: TALLER_MAX_PERSONAS,
                    antelacion: TALLER_ANTELACION, penalNoPresentado: TALLER_PENAL_NO_PRESENTADO };
  const impacto = impactoGlobal(items, prestamos);
  // La consulta pública NUNCA incluye datos personales
  if (!completo) return { ok: true, staff: false, items, reglas, material: bolsa.material,
                          maquinas: taller.maquinas, ocupacionTaller: taller.ocupacion, impacto };
  return { ok: true, staff: true, items, prestamos, reservas, usuarios: leer('Usuarios'), reglas, impacto,
           material: bolsa.material, solicitudes: bolsa.solicitudes,
           maquinas: taller.maquinas, ocupacionTaller: taller.ocupacion, citas: taller.citas };
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- la web ---------- */
function doGet(e) {
  if (e && e.parameter && e.parameter.api === '1') return json(datos(false));
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('Biblioteca de las Cosas · CircuLab')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ---------- funciones públicas (sin clave) ---------- */
function apiPublico() {
  return datos(false);
}

function apiReservar(d) {
  d = d || {};
  if (d.web) return { ok: true, mensaje: 'Reserva enviada' }; // trampa anti-bots (campo oculto)
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Servidor ocupado, inténtalo de nuevo' };
  try {
    const nombre = String(d.nombre || '').trim().slice(0, 80);
    const contacto = String(d.contacto || '').trim().slice(0, 80);
    if (!nombre || !contacto) throw new Error('Pon tu nombre y tu email o NIU');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contacto) && !/^\d{6,8}$/.test(contacto)) throw new Error('El email o NIU no parece válido');
    if (!d.privacidad) throw new Error('Tienes que aceptar el uso de tus datos para la reserva');

    const item = leer('Objetos').find(i => i.id === d.itemId);
    if (!item) throw new Error('Este objeto ya no está en la biblioteca');
    if (item.estado === 'Necesita reparación') throw new Error('Este objeto está en reparación');
    const oc = ocupacion(item.id);
    if (oc.prestadas + oc.reservadas >= Number(item.unidades)) throw new Error('Vaya, alguien se te ha adelantado: ya no quedan unidades libres');

    const f = String(d.recogida || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || f < hoy() || f > sumarDias(hoy(), RESERVA_MAX_DIAS)) throw new Error('Elige un día de recogida en las próximas ' + RESERVA_MAX_DIAS / 7 + ' semanas');
    if (DIAS_RECOGIDA.indexOf(diaSemana(f)) < 0) throw new Error('El CircuLab abre de lunes a jueves: elige uno de esos días');

    const c = norm(contacto);
    const u = leer('Usuarios').find(x => norm(x.contacto) === c);
    if (u && u.estado === 'bloqueado') throw new Error('Tu cuenta tiene una incidencia. Pásate por el CircuLab o escribe a openlabs@uab.cat');
    if (sancionado(u)) throw new Error('Devolviste un objeto tarde: no puedes reservar hasta el ' + fechaES(u.sancionHasta) + ' (incluido).');
    const vencidos = leer('Prestamos').filter(p => norm(p.contacto) === c && !p.devuelto && p.devolucion < hoy());
    if (vencidos.length) throw new Error('Tienes un préstamo pendiente de devolver. Devuélvelo antes de reservar otra cosa 🙏');
    const suyas = leer('Reservas').filter(r => norm(r.contacto) === c && reservaActiva(r));
    if (suyas.length >= RESERVA_MAX_POR_PERSONA) throw new Error('Ya tienes ' + RESERVA_MAX_POR_PERSONA + ' reservas activas: recoge alguna antes de hacer otra');
    if (suyas.some(r => r.itemId === item.id)) throw new Error('Ya tienes una reserva de este objeto');

    escribir('Reservas', {
      id: nuevoId(), itemId: item.id, nombre, contacto, telefono: String(d.telefono || '').slice(0, 30),
      recogida: f, notas: String(d.notas || '').slice(0, 300), estado: 'pendiente', creada: hoy(), prestamoId: ''
    }, -1);
    const limite = sumarDias(f, item.dias);
    return Object.assign(datos(false), { recogida: f, devolucion: limite, dias: Number(item.dias),
      mensaje: '¡Reservado! Te esperamos el ' + fechaES(f) + ' en el CircuLab. Si lo recoges ese día, devuélvelo como tarde el ' + fechaES(limite) + '.' });
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- funciones del personal (con clave) ---------- */
function apiPersonal(body) {
  body = body || {};
  const clave = PropertiesService.getScriptProperties().getProperty('CLAVE');
  if (!clave || body.clave !== clave) return { ok: false, error: 'Clave incorrecta' };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Servidor ocupado, inténtalo de nuevo' };
  try {
    const d = body.data || {};
    let resultado = null;
    switch (body.action) {
      case 'list': break;
      case 'saveItem': guardarObjeto(d); break;
      case 'deleteItem': borrarObjeto(d.id); break;
      case 'addLoan': resultado = nuevoPrestamo(d); break;
      case 'returnLoan': resultado = devolverPrestamo(d.id, d.notas); break;
      case 'clearSancion': quitarSancion(d.id); break;
      case 'extendLoan': prorrogarPrestamo(d.id, d.dias || 7); break;
      case 'confirmRes': cambiarReserva(d.id, 'confirmada'); break;
      case 'cancelRes': cambiarReserva(d.id, 'cancelada'); break;
      case 'saveUser': guardarUsuario(d); break;
      case 'deleteUser': borrarUsuario(d.id); break;
      case 'saveMat': guardarMaterial(d); break;
      case 'retireMat': cambiarMaterial(d.id, 'retirado'); break;
      case 'reviveMat': cambiarMaterial(d.id, 'disponible', true); break;
      case 'deleteMat': borrarMaterial(d.id); break;
      case 'adjudicar': resultado = adjudicar(); break;
      case 'pickupSol': recogerSolicitud(d.id); break;
      case 'missSol': noRecogida(d.id); break;
      case 'nextSol': pasarAlSiguiente(d.materialId); break;
      case 'cancelSol': cancelarSolicitud(d.id); break;
      case 'saveMaq': guardarMaquina(d); break;
      case 'deleteMaq': borrarMaquina(d.id); break;
      case 'citaEstado': resultado = estadoCita(d.id, d.estado); break;
      default: throw new Error('Acción desconocida');
    }
    return Object.assign(datos(true), resultado ? { resultado } : {});
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- objetos ---------- */
function guardarObjeto(d) {
  if (!d.nombre || !d.categoria) throw new Error('Nombre y categoría son obligatorios');
  const unidades = Math.max(1, parseInt(d.unidades, 10) || 1);
  const actual = d.id ? (leer('Objetos').find(i => i.id === d.id) || {}) : {};
  if (actual.id) {
    const oc = ocupacion(actual.id);
    if (unidades < oc.prestadas + oc.reservadas) throw new Error('No puede haber menos unidades que las prestadas o reservadas');
  }
  escribir('Objetos', Object.assign({}, actual, {
    id: actual.id || nuevoId(),
    codigo: d.codigo || actual.codigo || generarCodigo(d.categoria),
    nombre: d.nombre, categoria: d.categoria, unidades,
    estado: d.estado || 'Buen estado', ubicacion: d.ubicacion || '',
    dias: parseInt(d.dias, 10) || 14, procedencia: d.procedencia || '',
    descripcion: d.descripcion || '', alta: actual.alta || hoy(),
    foto: fotoNueva(d, actual)
  }));
}

/* ---------- fotos de los objetos (se guardan en Google Drive) ---------- */
const CARPETA_FOTOS = 'Biblioteca de las Cosas · fotos';

function carpetaFotos() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CARPETA_FOTOS');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* la borraron: se crea otra */ } }
  const it = DriveApp.getFoldersByName(CARPETA_FOTOS);
  const carpeta = it.hasNext() ? it.next() : DriveApp.createFolder(CARPETA_FOTOS);
  props.setProperty('CARPETA_FOTOS', carpeta.getId());
  return carpeta;
}

// Decide la foto que se guarda: una subida nueva, un enlace pegado, quitarla o dejar la que había
function fotoNueva(d, actual) {
  if (d.fotoData) return subirFoto(d.fotoData, (d.codigo || actual.codigo || d.nombre || 'objeto'));
  if (d.quitarFoto) return '';
  if (d.fotoUrl !== undefined && d.fotoUrl !== null && String(d.fotoUrl).trim() !== '') {
    const u = String(d.fotoUrl).trim();
    if (!/^https:\/\/\S+$/i.test(u)) throw new Error('El enlace de la foto debe empezar por https://');
    return u.slice(0, 500);
  }
  return actual.foto || '';
}

function subirFoto(dataUrl, nombre) {
  const m = /^data:(image\/(jpeg|png|webp));base64,(.+)$/.exec(String(dataUrl));
  if (!m) throw new Error('La foto debe ser una imagen JPG, PNG o WEBP');
  if (m[3].length > 3 * 1024 * 1024) throw new Error('La foto es demasiado grande');
  const ext = m[2] === 'jpeg' ? 'jpg' : m[2];
  const blob = Utilities.newBlob(Utilities.base64Decode(m[3]), m[1],
    String(nombre).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w\-]+/g, '_').slice(0, 40) + '_' + Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmmss') + '.' + ext);
  const file = carpetaFotos().createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); // para que el público la vea en la web
  return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1000';
}

function generarCodigo(cat) {
  const pref = String(cat).normalize('NFD').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'OBJ';
  const n = leer('Objetos').filter(i => i.codigo.indexOf(pref + '-') === 0).length + 1;
  return pref + '-' + String(n).padStart(3, '0');
}

function borrarObjeto(id) {
  const oc = ocupacion(id);
  if (oc.prestadas) throw new Error('Tiene préstamos activos: regístralos como devueltos primero');
  if (oc.reservadas) throw new Error('Tiene reservas activas: cancélalas primero');
  const fila = filaDe('Objetos', id);
  if (fila > 0) hoja('Objetos').deleteRow(fila);
}

/* ---------- préstamos ---------- */
function nuevoPrestamo(d) {
  const item = leer('Objetos').find(i => i.id === d.itemId);
  if (!item) throw new Error('El objeto ya no existe');
  if (item.estado === 'Necesita reparación') throw new Error('El objeto está pendiente de reparación');
  if (!d.persona || !d.contacto) throw new Error('Faltan los datos de la persona');

  let reserva = null;
  if (d.reservaId) {
    reserva = buscar('Reservas', d.reservaId);
    if (!reservaActiva(reserva)) throw new Error('Esta reserva ya no está activa');
  }
  const oc = ocupacion(item.id, d.reservaId);
  if (oc.prestadas + oc.reservadas >= Number(item.unidades)) throw new Error('No quedan unidades libres (están prestadas o reservadas)');

  const usuario = usuarioPara(d.persona, d.contacto, d.telefono, !!d.consentimiento || !!reserva);
  if (usuario.estado === 'bloqueado') throw new Error(usuario.nombre + ' está bloqueado/a. Revísalo en Usuarios');
  if (sancionado(usuario)) throw new Error(usuario.nombre + ' tiene una penalización por retraso hasta el ' + fechaES(usuario.sancionHasta));

  const salida = d.salida || hoy();
  const prestamo = {
    id: nuevoId(), itemId: item.id, persona: d.persona, contacto: d.contacto, telefono: d.telefono || '',
    salida, devolucion: d.devolucion || sumarDias(salida, item.dias), notas: d.notas || '', devuelto: '', reservaId: d.reservaId || ''
  };
  escribir('Prestamos', prestamo, -1);
  if (reserva) escribir('Reservas', Object.assign(reserva, { estado: 'recogida', prestamoId: prestamo.id }));
  return { objeto: item.nombre, persona: prestamo.persona, salida: prestamo.salida, devolucion: prestamo.devolucion };
}

function devolverPrestamo(id, notas) {
  const p = buscar('Prestamos', id);
  if (p.devuelto) throw new Error('Este préstamo ya estaba devuelto');
  p.devuelto = hoy();
  if (notas != null) p.notas = notas;
  const retraso = Math.max(0, diasEntre(p.devolucion, p.devuelto));
  p.retraso = retraso;
  escribir('Prestamos', p);
  if (!retraso) return { retraso: 0 };
  // Penalización: tantos días sin reservar como días de retraso × PENALIZACION_POR_DIA
  const u = usuarioPara(p.persona, p.contacto, p.telefono, true); // aceptó al registrarse el préstamo
  const hasta = sumarDias(hoy(), retraso * PENALIZACION_POR_DIA);
  if (!u.sancionHasta || hasta > u.sancionHasta) u.sancionHasta = hasta;
  u.retrasos = (Number(u.retrasos) || 0) + 1;
  escribir('Usuarios', u);
  return { retraso, sancionHasta: u.sancionHasta, persona: u.nombre };
}

function quitarSancion(id) {
  const u = buscar('Usuarios', id);
  u.sancionHasta = '';
  escribir('Usuarios', u);
}

function prorrogarPrestamo(id, dias) {
  const p = buscar('Prestamos', id);
  p.devolucion = sumarDias(p.devolucion, dias);
  escribir('Prestamos', p);
}

/* ---------- reservas ---------- */
function cambiarReserva(id, estado) {
  const r = buscar('Reservas', id);
  if (r.estado === 'recogida') throw new Error('Esta reserva ya se entregó');
  if (estado === 'confirmada' && !reservaActiva(r)) throw new Error('Esta reserva ya no está activa');
  r.estado = estado;
  escribir('Reservas', r);
}

/* ---------- usuarios ---------- */
// Ficha de la persona. Solo se crea si ha aceptado la protección de datos (consiente = true).
function usuarioPara(nombre, contacto, telefono, consiente) {
  const c = norm(contacto);
  let u = leer('Usuarios').find(x => norm(x.contacto) === c);
  if (!u) {
    if (!consiente) throw new Error('Antes de registrar a ' + nombre + ' tiene que aceptar la protección de datos');
    u = { id: nuevoId(), nombre, contacto, telefono: telefono || '', tipo: '', estado: 'activo', alta: hoy(), notas: '', consentimiento: hoy() };
    escribir('Usuarios', u, -1);
  } else if ((telefono && !u.telefono) || (consiente && !u.consentimiento)) {
    if (telefono && !u.telefono) u.telefono = telefono;
    if (consiente && !u.consentimiento) u.consentimiento = hoy();
    escribir('Usuarios', u);
  }
  if (!u.consentimiento) throw new Error(u.nombre + ' todavía no ha aceptado la protección de datos');
  return u;
}

function guardarUsuario(d) {
  if (!d.nombre || !d.contacto) throw new Error('Nombre y email/NIU son obligatorios');
  const todos = leer('Usuarios');
  const dup = todos.find(x => norm(x.contacto) === norm(d.contacto) && x.id !== d.id);
  if (dup) throw new Error('Ya existe una ficha con ese email/NIU: ' + dup.nombre);
  const actual = d.id ? (todos.find(x => x.id === d.id) || {}) : {};
  if (!actual.consentimiento && !d.consentimiento) throw new Error('Para registrar a una persona tiene que aceptar la protección de datos');
  escribir('Usuarios', Object.assign({}, actual, {
    id: actual.id || nuevoId(), nombre: d.nombre, contacto: d.contacto, telefono: d.telefono || '',
    tipo: d.tipo || '', estado: d.estado === 'bloqueado' ? 'bloqueado' : 'activo',
    alta: actual.alta || hoy(), notas: d.notas || '', consentimiento: actual.consentimiento || hoy()
  }));
}

function borrarUsuario(id) {
  const u = buscar('Usuarios', id);
  const c = norm(u.contacto);
  if (leer('Prestamos').some(p => norm(p.contacto) === c && !p.devuelto)) throw new Error('Tiene préstamos activos');
  if (leer('Reservas').some(r => norm(r.contacto) === c && reservaActiva(r))) throw new Error('Tiene reservas activas');
  hoja('Usuarios').deleteRow(filaDe('Usuarios', id));
}


/* =====================================================================
   BOLSA DE MATERIAL REUTILIZABLE
   ===================================================================== */
const ahora = () => Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');
const esOrdenador = m => ORDENADOR.test((m.nombre || '') + ' ' + (m.categoria || ''));
const quien = s => norm(s.contacto);

function situacionMaterial(m, sols) {
  if (m.situacion !== 'disponible') return m.situacion;
  if (Number(m.cantidad) <= 0) return 'agotado';
  const pedidas = sols.some(x => x.materialId === m.id && x.creada.slice(0, 10) >= m.alta);
  if (!pedidas && m.alta < sumarDias(hoy(), -BOLSA_DIAS_CADUCIDAD)) return 'caducado';
  return 'disponible';
}

function datosBolsa(completo) {
  const sols = leer('Solicitudes');
  const pend = {};
  sols.filter(x => x.estado === 'pendiente').forEach(x => pend[x.materialId] = (pend[x.materialId] || 0) + 1);
  let material = leer('Material').map(m => Object.assign(m, {
    cantidad: Number(m.cantidad) || 0,
    situacion: situacionMaterial(m, sols),
    solicitudes: pend[m.id] || 0,
    ordenador: esOrdenador(m)
  }));
  if (!completo) {
    // El público solo ve lo que se puede pedir, y nunca datos de otras personas
    material = material.filter(m => m.situacion === 'disponible')
      .map(m => ({ id: m.id, codigo: m.codigo, nombre: m.nombre, categoria: m.categoria, cantidad: m.cantidad,
                   estado: m.estado, descripcion: m.descripcion, alta: m.alta, solicitudes: m.solicitudes, ordenador: m.ordenador, foto: m.foto || '' }));
    return { material };
  }
  return { material, solicitudes: ordenarSolicitudes(sols) };
}

/* posición de cada solicitud pendiente según los criterios oficiales */
function beneficiariosRecientes(sols, ronda) {
  const set = {};
  sols.filter(x => (x.estado === 'adjudicada' || x.estado === 'recogida' || x.estado === 'no_recogida')
                   && Number(x.ronda) > ronda - 2)
      .forEach(x => set[quien(x)] = true);
  return set;
}
function clavePrioridad(x, benef) {
  return [Number(x.tipo) || 5, benef[quien(x)] ? 1 : 0, x.creada];
}
function comparar(a, b) {
  for (let i = 0; i < a.length; i++) { if (a[i] < b[i]) return -1; if (a[i] > b[i]) return 1; }
  return 0;
}
function ordenarSolicitudes(sols) {
  const ronda = Number(PropertiesService.getScriptProperties().getProperty('RONDA') || 0) + 1;
  const benef = beneficiariosRecientes(sols, ronda);
  const pend = sols.filter(x => x.estado === 'pendiente')
    .sort((a, b) => comparar(clavePrioridad(a, benef), clavePrioridad(b, benef)));
  const pos = {};
  const porMat = {};
  pend.forEach(x => { porMat[x.materialId] = (porMat[x.materialId] || 0) + 1; pos[x.id] = porMat[x.materialId]; });
  return sols.map(x => Object.assign(x, {
    tipo: Number(x.tipo) || 5, unidades: Number(x.unidades) || 1,
    posicion: pos[x.id] || '', beneficiadoReciente: x.estado === 'pendiente' ? !!benef[quien(x)] : ''
  }));
}

/* ---------- solicitud pública (sin clave) ---------- */
function apiSolicitarMaterial(d) {
  d = d || {};
  if (d.web) return { ok: true, mensaje: 'Solicitud enviada' }; // trampa anti-bots
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Servidor ocupado, inténtalo de nuevo' };
  try {
    const nombre = String(d.nombre || '').trim().slice(0, 80);
    const contacto = String(d.contacto || '').trim().slice(0, 80);
    const tipo = parseInt(d.tipo, 10);
    const entidad = String(d.entidad || '').trim().slice(0, 120);
    if (!nombre || !contacto) throw new Error('Pon tu nombre y tu email');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contacto)) throw new Error('Necesitamos un email válido: el resultado de la adjudicación se envía por correo');
    if (!TIPOS_SOLICITANTE[tipo]) throw new Error('Elige qué tipo de solicitante eres');
    if (tipo <= 4 && !entidad) throw new Error('Indica el nombre del departamento, institución o entidad');
    if (tipo === 1 && !d.acreditacion) throw new Error('Para una unidad de la UAB hace falta la acreditación firmada por la dirección');
    if (!d.privacidad) throw new Error('Tienes que aceptar el uso de tus datos para la solicitud');

    const m = leer('Material').find(x => x.id === d.materialId);
    const sols = leer('Solicitudes');
    if (!m || situacionMaterial(m, sols) !== 'disponible') throw new Error('Este material ya no está disponible');
    if (esOrdenador(m) && (tipo === 1 || tipo === 5)) throw new Error('Los ordenadores solo se ceden a instituciones públicas y entidades sin ánimo de lucro');
    const unidades = Math.max(1, parseInt(d.unidades, 10) || 1);
    if (unidades > Number(m.cantidad)) throw new Error('Solo hay ' + m.cantidad + ' unidad(es) de este material');
    const tope = tipo === 5 ? BOLSA_MAX_PARTICULAR : BOLSA_MAX_ENTIDAD;
    if (unidades > tope) throw new Error('Puedes pedir como máximo ' + tope + ' unidades por adjudicación');
    if (sols.some(x => quien(x) === norm(contacto) && x.materialId === m.id && x.estado === 'pendiente'))
      throw new Error('Ya tienes una solicitud pendiente de este material');

    const codigo = 'S-' + String(sols.length + 1).padStart(4, '0');
    escribir('Solicitudes', {
      id: nuevoId(), codigo, materialId: m.id, nombre, contacto, telefono: String(d.telefono || '').slice(0, 30),
      tipo, entidad, motivo: String(d.motivo || '').slice(0, 400), unidades, creada: ahora(),
      estado: 'pendiente', ronda: '', adjudicada: '', limite: '', notas: ''
    }, -1);
    return Object.assign(datos(false), { codigo,
      mensaje: 'Solicitud ' + codigo + ' registrada. En la próxima adjudicación te escribiremos a ' + contacto + '.' });
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- gestión del material (personal) ---------- */
function guardarMaterial(d) {
  if (!d.nombre || !d.categoria) throw new Error('Nombre y categoría son obligatorios');
  const actual = d.id ? (leer('Material').find(x => x.id === d.id) || {}) : {};
  const n = leer('Material').length + 1;
  escribir('Material', Object.assign({}, actual, {
    id: actual.id || nuevoId(),
    codigo: d.codigo || actual.codigo || ('B-' + String(n).padStart(4, '0')),
    nombre: d.nombre, categoria: d.categoria,
    cantidad: Math.max(0, parseInt(d.cantidad, 10) || 1),
    estado: d.estado || 'Buen estado', descripcion: d.descripcion || '',
    alta: actual.alta || hoy(), situacion: actual.situacion || 'disponible',
    foto: fotoNueva(d, actual)
  }));
}
function cambiarMaterial(id, situacion, renovar) {
  const m = buscar('Material', id);
  if (situacion === 'retirado' && leer('Solicitudes').some(x => x.materialId === id && x.estado === 'adjudicada'))
    throw new Error('Tiene una adjudicación pendiente de recoger');
  m.situacion = situacion;
  if (renovar) m.alta = hoy(); // vuelve a contar los 30 días
  escribir('Material', m);
}
function borrarMaterial(id) {
  if (leer('Solicitudes').some(x => x.materialId === id && (x.estado === 'pendiente' || x.estado === 'adjudicada')))
    throw new Error('Tiene solicitudes en curso: retíralo en lugar de borrarlo');
  hoja('Material').deleteRow(filaDe('Material', id));
}

/* ---------- ADJUDICACIÓN ---------- */
function adjudicar() {
  const props = PropertiesService.getScriptProperties();
  const ronda = Number(props.getProperty('RONDA') || 0) + 1;
  const sols = leer('Solicitudes');
  const mats = {};
  leer('Material').forEach(m => { m.cantidad = Number(m.cantidad) || 0; mats[m.id] = m; });
  const pend = sols.filter(x => x.estado === 'pendiente');
  if (!pend.length) throw new Error('No hay solicitudes pendientes para adjudicar');

  const benef = beneficiariosRecientes(sols, ronda);
  pend.sort((a, b) => comparar(clavePrioridad(a, benef), clavePrioridad(b, benef)));
  const competidores = {};
  pend.forEach(x => competidores[x.materialId] = (competidores[x.materialId] || 0) + 1);

  const recibido = {};            // unidades recibidas en esta adjudicación, por persona
  const limite = sumarDias(hoy(), BOLSA_DIAS_RECOGIDA);
  let adjudicadas = 0, sinMaterial = 0;
  pend.forEach(x => {
    const m = mats[x.materialId];
    const tipo = Number(x.tipo) || 5;
    let dar = 0, motivo = '';
    if (!m || m.situacion !== 'disponible') motivo = 'Material retirado';
    else if (esOrdenador(m) && (tipo === 1 || tipo === 5)) motivo = 'Ordenadores solo para instituciones y entidades';
    else {
      dar = Math.min(Number(x.unidades) || 1, m.cantidad);
      if (competidores[m.id] > 1) {   // los topes solo se aplican cuando hay más de un solicitante
        const tope = tipo === 5 ? BOLSA_MAX_PARTICULAR : BOLSA_MAX_ENTIDAD;
        dar = Math.min(dar, tope - (recibido[quien(x)] || 0));
      }
      if (dar <= 0) motivo = m.cantidad <= 0 ? 'Asignado a una solicitud con más prioridad' : 'Límite de productos por adjudicación';
    }
    if (dar > 0) {
      m.cantidad -= dar;
      recibido[quien(x)] = (recibido[quien(x)] || 0) + dar;
      Object.assign(x, { estado: 'adjudicada', unidades: dar, ronda, adjudicada: hoy(), limite, notas: '' });
      adjudicadas++;
    } else {
      Object.assign(x, { estado: 'no_adjudicada', ronda, notas: motivo });
      sinMaterial++;
    }
    escribir('Solicitudes', x);
  });
  Object.keys(mats).forEach(id => {
    const m = mats[id];
    if (m.situacion === 'disponible' && m.cantidad <= 0) m.situacion = 'adjudicado';
    escribir('Material', m);
  });
  props.setProperty('RONDA', String(ronda));
  props.setProperty('RONDA_FECHA', hoy());
  return { ronda, adjudicadas, sinMaterial };
}

function recogerSolicitud(id) {
  const x = buscar('Solicitudes', id);
  if (x.estado !== 'adjudicada') throw new Error('Esta solicitud no está pendiente de recoger');
  x.estado = 'recogida'; x.notas = 'Recogida el ' + hoy();
  escribir('Solicitudes', x);
  const m = buscar('Material', x.materialId);
  const quedan = leer('Solicitudes').some(s => s.materialId === m.id && s.estado === 'adjudicada');
  if (Number(m.cantidad) <= 0 && !quedan) { m.situacion = 'entregado'; escribir('Material', m); }
}

// No se ha recogido en 7 días: el material vuelve y puede ir al siguiente solicitante
function noRecogida(id) {
  const x = buscar('Solicitudes', id);
  if (x.estado !== 'adjudicada') throw new Error('Esta solicitud no está pendiente de recoger');
  x.estado = 'no_recogida'; x.notas = 'No recogido a tiempo';
  escribir('Solicitudes', x);
  const m = buscar('Material', x.materialId);
  m.cantidad = Number(m.cantidad) + Number(x.unidades);
  if (m.situacion === 'adjudicado' || m.situacion === 'entregado') m.situacion = 'disponible';
  escribir('Material', m);
}

function pasarAlSiguiente(materialId) {
  const m = buscar('Material', materialId);
  if (Number(m.cantidad) <= 0) throw new Error('No quedan unidades libres de este material');
  const sols = leer('Solicitudes');
  const ultima = Math.max.apply(null, sols.filter(x => x.materialId === materialId && x.ronda).map(x => Number(x.ronda)).concat([0]));
  const benef = beneficiariosRecientes(sols, ultima);
  const cand = sols.filter(x => x.materialId === materialId && x.estado === 'no_adjudicada' && Number(x.ronda) === ultima)
    .filter(x => !(esOrdenador(m) && (Number(x.tipo) === 1 || Number(x.tipo) === 5)))
    .sort((a, b) => comparar(clavePrioridad(a, benef), clavePrioridad(b, benef)));
  if (!cand.length) throw new Error('No hay más solicitantes de este material en la última adjudicación');
  const x = cand[0];
  const dar = Math.min(Number(x.unidades) || 1, Number(m.cantidad));
  Object.assign(x, { estado: 'adjudicada', unidades: dar, adjudicada: hoy(), limite: sumarDias(hoy(), BOLSA_DIAS_RECOGIDA), notas: 'Segundo solicitante' });
  escribir('Solicitudes', x);
  m.cantidad = Number(m.cantidad) - dar;
  if (m.cantidad <= 0) m.situacion = 'adjudicado';
  escribir('Material', m);
}

function cancelarSolicitud(id) {
  const x = buscar('Solicitudes', id);
  if (x.estado !== 'pendiente') throw new Error('Solo se pueden cancelar solicitudes pendientes');
  x.estado = 'cancelada';
  escribir('Solicitudes', x);
}


/* =====================================================================
   TALLER CON CITA PREVIA
   ===================================================================== */
function maquinasIniciales() {
  // Equipamiento publicado por el CircuLab (webs.uab.cat/openlabs/equipament/equipament-circulab)
  const L = [
    ['Trituradora 3Devo SHR3D IT', 'Reciclaje de plástico', 'si', 'Tritura plástico para obtener escamas que luego se pueden fundir o extruir.'],
    ['Extrusora de filamento 3Devo Precision 350', 'Reciclaje de plástico', 'si', 'Convierte plástico triturado en filamento para impresión 3D.'],
    ['Secador de plástico 3Devo AirID', 'Reciclaje de plástico', 'si', 'Seca el plástico triturado antes de extruirlo.'],
    ['Prensa de planchas CR Clarke R30', 'Reciclaje de plástico', 'si', 'Prensa en caliente para hacer planchas de plástico reciclado.'],
    ['Inyectora Travin TP2', 'Reciclaje de plástico', 'si', 'Inyectora manual para hacer piezas pequeñas de plástico reciclado con molde.'],
    ['Horno de convección', 'Plástico y biomateriales', 'si', 'Para fundir plástico o secar y curar biomateriales.'],
    ['Grill - plancha', 'Plástico y biomateriales', 'si', 'Plancha caliente para fundir láminas de plástico o prensar biomateriales.'],
    ['Deshidratadora', 'Biomateriales', 'no', 'Para secar materiales orgánicos y biomateriales.'],
    ['Regruesadora', 'Madera y bricolaje', 'si', 'Rebaja y deja a un grosor uniforme tablas de madera.'],
    ['Ingletadora (sierra de cortes en ángulo)', 'Madera y bricolaje', 'si', 'Cortes rectos y en ángulo en listones y tablas.'],
    ['Sierra de cinta Metabo BAS 318 Precision', 'Madera y bricolaje', 'si', 'Cortes curvos y rectos en madera y otros materiales.'],
    ['Detector de pared', 'Madera y bricolaje', 'no', 'Detecta cables, tuberías y vigas antes de taladrar.'],
    ['Mesas de trabajo y herramienta manual', 'Espacio de trabajo', 'no', 'Puesto en el taller con herramientas de mano (destornilladores, sierras, sargentos, lijas…).']
  ];
  L.forEach((m, k) => escribir('Maquinas', { id: nuevoId(), codigo: 'TAL-' + String(k + 1).padStart(3, '0'),
    nombre: m[0], zona: m[1], formacion: m[2], estado: 'disponible', descripcion: m[3] }, -1));
}

const citaActiva = c => c.estado === 'pendiente' || c.estado === 'confirmada';
const listaMaq = c => String(c.maquinas || '').split('|').filter(Boolean);

function datosTaller(completo) {
  const maquinas = leer('Maquinas');
  const citas = leer('Citas');
  const desde = hoy();
  // ocupación sin datos personales: por fecha y franja, personas y máquinas ocupadas
  const ocupacion = {};
  citas.filter(c => citaActiva(c) && c.fecha >= desde).forEach(c => {
    const k = c.fecha + ' ' + c.franja;
    const o = ocupacion[k] || (ocupacion[k] = { personas: 0, maquinas: [] });
    o.personas += Number(c.personas) || 1;
    o.maquinas = o.maquinas.concat(listaMaq(c));
  });
  return completo ? { maquinas, ocupacion, citas } : { maquinas, ocupacion };
}

function comprobarHueco(fecha, franja, personas, maqIds, excluirId) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha < hoy() || fecha > sumarDias(hoy(), TALLER_ANTELACION))
    throw new Error('Elige un día de las próximas ' + Math.round(TALLER_ANTELACION / 7) + ' semanas');
  if (TALLER_DIAS.indexOf(diaSemana(fecha)) < 0) throw new Error('El taller abre de lunes a jueves');
  if (FRANJAS.indexOf(franja) < 0) throw new Error('Elige una de las franjas del horario');
  if (fecha === hoy() && franja.slice(6) <= Utilities.formatDate(new Date(), TZ, 'HH:mm')) throw new Error('Esa franja ya ha terminado');
  const otras = leer('Citas').filter(c => citaActiva(c) && c.fecha === fecha && c.franja === franja && c.id !== excluirId);
  const ocupadas = otras.reduce((a, c) => a + (Number(c.personas) || 1), 0);
  if (ocupadas + personas > TALLER_AFORO) { const q = Math.max(0, TALLER_AFORO - ocupadas); throw new Error(q ? 'No hay sitio para tantas personas: ' + (q === 1 ? 'queda 1 plaza' : 'quedan ' + q + ' plazas') + ' en esa franja' : 'Esa franja está completa'); }
  const maqs = leer('Maquinas');
  const usadas = [].concat.apply([], otras.map(listaMaq));
  maqIds.forEach(id => {
    const m = maqs.find(x => x.id === id);
    if (!m) throw new Error('Una de las máquinas ya no existe');
    if (m.estado !== 'disponible') throw new Error(m.nombre + ' está fuera de servicio');
    if (m.zona !== 'Espacio de trabajo' && usadas.indexOf(id) >= 0) throw new Error(m.nombre + ' ya está reservada en esa franja');
  });
  return maqs.filter(m => maqIds.indexOf(m.id) >= 0);
}

/* ---------- pedir cita (público) ---------- */
function apiCitaTaller(d) {
  d = d || {};
  if (d.web) return { ok: true, mensaje: 'Cita enviada' };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Servidor ocupado, inténtalo de nuevo' };
  try {
    const nombre = String(d.nombre || '').trim().slice(0, 80);
    const contacto = String(d.contacto || '').trim().slice(0, 80);
    const proyecto = String(d.proyecto || '').trim().slice(0, 400);
    if (!nombre || !contacto) throw new Error('Pon tu nombre y tu email o NIU');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contacto) && !/^\d{6,8}$/.test(contacto)) throw new Error('El email o NIU no parece válido');
    if (proyecto.length < 10) throw new Error('Cuéntanos en una frase qué vas a hacer en el taller');
    if (!d.privacidad) throw new Error('Tienes que aceptar el uso de tus datos para la cita');
    const personas = Math.max(1, Math.min(TALLER_MAX_PERSONAS, parseInt(d.personas, 10) || 1));
    const maqIds = (Array.isArray(d.maquinas) ? d.maquinas : []).map(String).slice(0, 6);

    const c = norm(contacto);
    const u = leer('Usuarios').find(x => norm(x.contacto) === c);
    if (u && u.estado === 'bloqueado') throw new Error('Tu cuenta tiene una incidencia. Pásate por el CircuLab o escribe a openlabs@uab.cat');
    if (sancionado(u)) throw new Error('Tienes una penalización: no puedes reservar hasta el ' + fechaES(u.sancionHasta) + ' (incluido).');
    const suyas = leer('Citas').filter(x => norm(x.contacto) === c && citaActiva(x) && x.fecha >= hoy());
    if (suyas.length >= TALLER_MAX_CITAS) throw new Error('Ya tienes ' + TALLER_MAX_CITAS + ' citas pendientes en el taller');
    if (suyas.some(x => x.fecha === d.fecha && x.franja === d.franja)) throw new Error('Ya tienes una cita en esa franja');

    const maqs = comprobarHueco(String(d.fecha || ''), String(d.franja || ''), personas, maqIds);
    const formacion = maqs.filter(m => m.formacion === 'si');
    const estado = formacion.length ? 'pendiente' : 'confirmada';
    const codigo = 'T-' + String(leer('Citas').length + 1).padStart(4, '0');
    escribir('Citas', { id: nuevoId(), codigo, fecha: d.fecha, franja: d.franja, nombre, contacto,
      telefono: String(d.telefono || '').slice(0, 30), proyecto, maquinas: maqIds.join('|'), personas,
      estado, creada: ahora(), notas: '' }, -1);
    return Object.assign(datos(false), { codigo, estado, fecha: d.fecha, franja: d.franja,
      formacion: formacion.map(m => m.nombre) });
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- cancelar con el código y el email (público) ---------- */
function apiCancelarCita(d) {
  d = d || {};
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { ok: false, error: 'Servidor ocupado, inténtalo de nuevo' };
  try {
    const codigo = String(d.codigo || '').trim().toUpperCase();
    const cita = leer('Citas').find(x => x.codigo.toUpperCase() === codigo && norm(x.contacto) === norm(d.contacto));
    if (!cita) throw new Error('No encontramos ninguna cita con ese código y ese email o NIU');
    if (!citaActiva(cita)) throw new Error('Esa cita ya no está activa');
    cita.estado = 'cancelada'; cita.notas = 'Cancelada por la persona el ' + fechaES(hoy());
    escribir('Citas', cita);
    return Object.assign(datos(false), { mensaje: 'Cita ' + cita.codigo + ' cancelada. ¡Gracias por avisar!' });
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- impacto: lo que se ha dejado de comprar gracias al CircuLab ----------
   Cuenta todo lo que se ha pedido, aunque todavía no se haya recogido:
   préstamos, reservas (menos las canceladas; las recogidas ya son préstamos)
   y solicitudes de la bolsa (menos las canceladas).
   La web calcula el CO2e y el dinero con las cifras aproximadas de cada producto. */
function impactoGlobal(items, prestamos) {
  items = items || leer('Objetos'); prestamos = prestamos || leer('Prestamos');
  const porObjeto = {}, porMaterial = {}, personas = {};
  prestamos.forEach(p => { porObjeto[p.itemId] = (porObjeto[p.itemId] || 0) + 1; personas[norm(p.contacto)] = 1; });
  leer('Reservas').filter(cuentaReserva).forEach(r => { porObjeto[r.itemId] = (porObjeto[r.itemId] || 0) + 1; personas[norm(r.contacto)] = 1; });
  leer('Solicitudes').filter(cuentaSolicitud).forEach(x => {
    porMaterial[x.materialId] = (porMaterial[x.materialId] || 0) + (Number(x.unidades) || 1); personas[norm(x.contacto)] = 1;
  });
  const objetos = {}; items.forEach(i => objetos[i.id] = i);
  const material = {}; leer('Material').forEach(m => material[m.id] = m);
  const ficha = (o, n) => ({ codigo: o ? o.codigo : '', nombre: o ? o.nombre : 'Objeto dado de baja', categoria: o ? o.categoria : '', n: n });
  return {
    prestamos: Object.keys(porObjeto).map(id => ficha(objetos[id], porObjeto[id])),
    reutilizado: Object.keys(porMaterial).map(id => ficha(material[id], porMaterial[id])),
    personas: Object.keys(personas).filter(Boolean).length   // solo el número, nunca quién
  };
}

// qué peticiones cuentan para el impacto aunque no se hayan recogido
function cuentaReserva(r) { return r.estado !== 'cancelada' && r.estado !== 'recogida'; }   // las recogidas ya cuentan como préstamo
function cuentaSolicitud(x) { return x.estado !== 'cancelada'; }

// «Mi impacto»: lo que ha ahorrado una persona, buscando por su email o NIU
function apiMiImpacto(d) {
  try {
    const contacto = String((d || {}).contacto || '').trim().slice(0, 80);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contacto) && !/^\d{6,8}$/.test(contacto)) throw new Error('Escribe un email o un NIU válido');
    const c = norm(contacto);
    const objetos = {}; leer('Objetos').forEach(i => objetos[i.id] = i);
    const material = {}; leer('Material').forEach(m => material[m.id] = m);
    const lista = [];
    leer('Prestamos').filter(p => norm(p.contacto) === c).forEach(p => {
      const o = objetos[p.itemId] || {};
      lista.push({ tipo: 'prestamo', codigo: o.codigo || '', nombre: o.nombre || 'Objeto dado de baja', categoria: o.categoria || '',
                   fecha: p.salida, unidades: 1, devuelto: !!p.devuelto });
    });
    leer('Reservas').filter(r => cuentaReserva(r) && norm(r.contacto) === c).forEach(r => {
      const o = objetos[r.itemId] || {};
      lista.push({ tipo: 'reserva', codigo: o.codigo || '', nombre: o.nombre || 'Objeto dado de baja', categoria: o.categoria || '',
                   fecha: r.recogida || r.creada, unidades: 1 });
    });
    leer('Solicitudes').filter(x => cuentaSolicitud(x) && norm(x.contacto) === c).forEach(x => {
      const m = material[x.materialId] || {};
      lista.push({ tipo: x.estado === 'recogida' ? 'bolsa' : 'solicitud', codigo: m.codigo || '', nombre: m.nombre || 'Material', categoria: m.categoria || '',
                   fecha: x.adjudicada || x.creada, unidades: Number(x.unidades) || 1 });
    });
    lista.sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));
    return { ok: true, lista };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

/* ---------- gestión (personal) ---------- */
function estadoCita(id, estado) {
  const c = buscar('Citas', id);
  if (['confirmada', 'cancelada', 'asistio', 'no_asistio'].indexOf(estado) < 0) throw new Error('Estado no válido');
  c.estado = estado;
  escribir('Citas', c);
  if (estado !== 'no_asistio') return { estado };
  const u = usuarioPara(c.nombre, c.contacto, c.telefono, true); // aceptó al pedir la cita
  const hasta = sumarDias(hoy(), TALLER_PENAL_NO_PRESENTADO);
  if (!u.sancionHasta || hasta > u.sancionHasta) u.sancionHasta = hasta;
  escribir('Usuarios', u);
  return { estado, sancionHasta: u.sancionHasta, persona: u.nombre };
}

function guardarMaquina(d) {
  if (!d.nombre || !d.zona) throw new Error('Nombre y zona son obligatorios');
  const actual = d.id ? (leer('Maquinas').find(x => x.id === d.id) || {}) : {};
  escribir('Maquinas', Object.assign({}, actual, {
    id: actual.id || nuevoId(),
    codigo: d.codigo || actual.codigo || ('TAL-' + String(leer('Maquinas').length + 1).padStart(3, '0')),
    nombre: d.nombre, zona: d.zona, formacion: d.formacion === 'si' ? 'si' : 'no',
    estado: d.estado === 'fuera de servicio' ? 'fuera de servicio' : 'disponible', descripcion: d.descripcion || ''
  }));
}

function borrarMaquina(id) {
  if (leer('Citas').some(c => citaActiva(c) && c.fecha >= hoy() && listaMaq(c).indexOf(id) >= 0))
    throw new Error('Tiene citas futuras: márcala como fuera de servicio en lugar de borrarla');
  hoja('Maquinas').deleteRow(filaDe('Maquinas', id));
}


/* =====================================================================
   INVENTARIO INICIAL DEL CIRCULAB
   Se carga en la hoja la primera vez que se ejecuta setup() (solo si la
   pestaña está vacía, así nunca se duplica). Después, el stock se controla
   desde la web: añadir, editar, prestar, retirar…
   ===================================================================== */
// [código, nombre, categoría, unidades, estado, días de préstamo, descripción]
const OBJETOS_INICIALES = [
    ["ELE-001", "Impresora láser Brother HL-1212W", "Electrónica", 2, "Buen estado", 10, "Impresora láser monocromo (blanco y negro) con wifi. Ideal para imprimir apuntes o el TFG. Se presta con su cable de corriente; tóner y papel no incluidos."],
    ["PRE-001", "Proyector de diapositivas", "Presentaciones", 2, "Usado", 5, "Proyector de diapositivas clásico de color blanco, para diapositivas de 35 mm. Para exposiciones, clases o actividades con un toque vintage."],
    ["PRE-002", "Proyector de diapositivas Kodak Carousel", "Presentaciones", 2, "Usado", 5, "Proyector Kodak Carousel (S-AV 2010 y modelo similar) para carrusel de diapositivas de 35 mm, montado sobre soporte metálico."],
    ["PRE-003", "Retroproyector 3M con carro", "Presentaciones", 4, "Usado", 5, "Retroproyector de transparencias 3M sobre carro metálico con ruedas. Útil para talleres, murales y para proyectar plantillas a gran tamaño."],
    ["PRE-004", "Pizarra blanca magnética", "Presentaciones", 3, "Buen estado", 30, "Pizarra blanca con marco de aluminio y bandeja para rotuladores. Para organizar un proyecto, estudiar en grupo o planificar el piso. Rotuladores no incluidos."],
    ["PRE-005", "Pantalla de proyección enrollable con funda", "Presentaciones", 2, "Buen estado", 5, "Pantalla de proyección portátil celexon que se guarda en su funda de tela negra con correa para el hombro. Para presentaciones, cine al aire libre o eventos junto con un proyector."],
    ["SEG-001", "Guantes de trabajo (tallas S, M y L)", "Seguridad (EPI)", 12, "Usado", 10, "Guantes de protección con palma recubierta, para bricolaje, jardinería o taller. Hay pares de talla S, M y L: indica tu talla en las notas de la reserva."],
    ["SEG-002", "Gafas de protección", "Seguridad (EPI)", 6, "Usado", 10, "Gafas de seguridad transparentes para trabajos de bricolaje, corte o lijado."],
    ["SEG-003", "Protectores auditivos (orejeras)", "Seguridad (EPI)", 4, "Buen estado", 10, "Orejeras antirruido con diadema regulable, para trabajar con herramientas ruidosas como el taladro, la sierra o la lijadora."],
    ["SEG-004", "Cubrecalzado con puntera de seguridad", "Seguridad (EPI)", 4, "Usado", 10, "Cubrezapatos con puntera protectora que se ajusta sobre tu propio calzado con una tira. Para trabajos con riesgo de golpes en los pies."],
    ["VIA-001", "Maleta de cabina Travelite roja", "Viaje", 3, "Buen estado", 10, "Maleta de cabina blanda con 2 ruedas, asa telescópica, bolsillo frontal y candado de combinación. Medida de equipaje de mano."],
    ["LIM-001", "Aspiradora de trineo", "Limpieza y plancha", 2, "Buen estado", 5, "Aspiradora de trineo azul y negra con manguera flexible y accesorios guardados bajo la tapa (boquilla para rendijas y cepillo). Para una limpieza a fondo del piso."],
    ["LIM-002", "Centro de planchado Rowenta", "Limpieza y plancha", 2, "Buen estado", 5, "Plancha con generador de vapor Rowenta (Silence Technology) y depósito de agua extraíble. Mucho vapor para planchar rápido camisas y ropa de vestir."],
    ["COC-001", "Horno eléctrico de sobremesa", "Cocina", 2, "Buen estado", 10, "Mini horno eléctrico negro con mandos de temperatura, función y temporizador, rejilla y bandeja. Ideal si tu piso no tiene horno."],
    ["COS-001", "Máquina de coser Viola Prêt-à-porter 34", "Costura", 3, "Buen estado", 10, "Máquina de coser con varios tipos de puntada y mesa extensible para telas grandes. Para arreglos, disfraces o proyectos textiles."],
    ["COC-002", "Grill eléctrico Braun MultiGrill con placas", "Cocina", 2, "Buen estado", 5, "Grill y plancha de contacto Braun con pantalla digital y 3 juegos de placas intercambiables: lisas, de grill y para gofres."],
    ["DEP-001", "Patines en línea con bolsa (varias tallas)", "Deporte", 4, "Buen estado", 10, "Patines en línea negros con hebilla y cordones, con bolsa de transporte. Hay varias tallas: indica la tuya en las notas de la reserva."],
    ["DEP-002", "Botas de esquí Atomic Hawx Magna 75 (varias tallas)", "Deporte", 4, "Buen estado", 10, "Botas de esquí de pista Atomic Hawx Magna 75 con 4 hebillas y correa. Hay varias tallas: indica la tuya en las notas de la reserva."],
    ["DEP-003", "Esquís de travesía Blizzard Zero G Approach 84", "Deporte", 3, "Buen estado", 10, "Esquís de travesía de 171 cm con fijaciones de travesía montadas. Necesitan botas compatibles con fijación de travesía."],
    ["DEP-004", "Patinete plegable Kesser Racer Pro", "Deporte", 3, "Buen estado", 10, "Patinete urbano plegable con ruedas grandes, manillar regulable, freno trasero y correa para llevarlo al hombro. Ideal para moverse por el campus."],
    ["LAB-001", "Contenedor para objetos punzantes 10 L", "Laboratorio", 5, "Nuevo", 30, "Contenedor amarillo homologado de 10 litros para agujas, cuchillas y objetos cortantes, con tapa de cierre. Para talleres o laboratorios."],
    ["FIE-001", "Lote de vasos de plástico reutilizables", "Fiestas y eventos", 5, "Buen estado", 5, "Cada lote incluye vasos de plástico translúcidos reutilizables para fiestas, jornadas o actividades. Se devuelven limpios para el siguiente evento."],
    ["COC-003", "Microondas Klarstein retro crema", "Cocina", 2, "Buen estado", 30, "Microondas de estilo retro en color crema, con mandos de potencia y temporizador, grill y modos combinados. Para el piso mientras te instalas."],
    ["COC-004", "Microondas negro", "Cocina", 3, "Buen estado", 30, "Microondas negro con mando de potencia, temporizador de hasta 30 minutos y función de descongelar. Sencillo y fácil de usar."]
  ];

// [código, nombre, categoría, unidades, estado, descripción]
const MATERIAL_INICIAL = [
    ["B-0001", "Escritorio en L con cajonera", "Mobiliario", 2, "Buen estado", "Escritorio esquinero en forma de L, blanco con detalles en roble claro. Módulo bajo con 2 cajones y 2 huecos abiertos. Ideal para estudio o habitación. Material reutilizado y gratuito: es para quedárselo, no hay que devolverlo."],
    ["B-0002", "Mesa de escritorio roble (Rívoli)", "Mobiliario", 3, "Buen estado", "Mesa de escritorio modelo Rívoli en acabado roble. Medidas: 76 x 155 x 68 cm (alto x ancho x fondo). Con faldón frontal, sin cajones. Material reutilizado y gratuito: es para quedárselo, no hay que devolverlo."],
    ["B-0003", "Mesa de escritorio blanca (Rívoli)", "Mobiliario", 3, "Buen estado", "Mesa de escritorio modelo Rívoli en blanco. Medidas: 76 x 155 x 68 cm (alto x ancho x fondo). Con faldón frontal, sin cajones. Material reutilizado y gratuito: es para quedárselo, no hay que devolverlo."],
    ["B-0004", "Ordenador de sobremesa (torre)", "Informática", 12, "Funciona (sin garantía)", "Torres de PC de sobremesa, la mayoría marca HP (gama empresa). Se entregan sin monitor, teclado ni ratón. Se comprueba que encienden, pero no se garantiza su funcionamiento ni el sistema operativo. Solo para instituciones públicas y entidades sin ánimo de lucro. Material reutilizado y gratuito: es para quedárselo, no hay que devolverlo."],
    ["B-0005", "Kit teclado y ratón con cable", "Informática", 6, "Funciona (sin garantía)", "Teclado Trust con distribución española (con ñ) y ratón óptico, ambos con cable USB. Color negro. Material reutilizado y gratuito: es para quedárselo, no hay que devolverlo."],
    ["B-0006", "Cable de alimentación", "Informática", 10, "Funciona (sin garantía)", "Cable de corriente negro con enchufe schuko y conector C13 (el típico de torres de PC, monitores e impresoras). Material reutilizado y gratuito: es para quedárselo, no hay que devolverlo."],
    ["B-0007", "Sillón de oficina marrón giratorio", "Mobiliario", 2, "Buen estado", "Sillón giratorio tapizado en piel sintética marrón efecto envejecido, con reposabrazos acolchados. Altura regulable. Base metálica negra de 4 patas, sin ruedas. Material reutilizado y gratuito: es para quedárselo, no hay que devolverlo."],
    ["B-0008", "Estantería de 6 cubos", "Mobiliario", 3, "Buen estado", "Estantería tipo cubo con 6 huecos (2 x 3) en madera color nogal oscuro. Sirve como librería, separador de ambientes o para cajas organizadoras. Material reutilizado y gratuito: es para quedárselo, no hay que devolverlo."],
    ["B-0009", "Vitrina baja con puertas de cristal", "Mobiliario", 2, "Buen estado", "Mueble aparador bajo acabado roble rústico, con 2 puertas de cristal translúcido, tiradores metálicos y balda interior. Material reutilizado y gratuito: es para quedárselo, no hay que devolverlo."],
    ["B-0010", "Mesita de noche de 2 cajones", "Mobiliario", 3, "Buen estado", "Mesita o cajonera baja blanca con 2 cajones en acabado roble claro. Válida como mesita de noche o archivador junto al escritorio. Material reutilizado y gratuito: es para quedárselo, no hay que devolverlo."],
    ["B-0011", "Silla de oficina negra con ruedas", "Mobiliario", 6, "Buen estado", "Silla giratoria de oficina tapizada en negro, con reposabrazos, altura regulable y base cromada de 5 ruedas. Material reutilizado y gratuito: es para quedárselo, no hay que devolverlo."],
    ["B-0012", "Silla de reuniones apilable naranja", "Mobiliario", 10, "Buen estado", "Silla fija tapizada en tela naranja con estructura metálica negra. Apilable. Ideal para aulas, salas de reuniones o espacios de asociación. Material reutilizado y gratuito: es para quedárselo, no hay que devolverlo."],
    ["B-0013", "Silla de reuniones apilable azul", "Mobiliario", 10, "Buen estado", "Silla fija tapizada en tela azul con estructura metálica negra. Apilable, soporta hasta 120 kg. Ideal para aulas, salas de reuniones o espacios de asociación. Material reutilizado y gratuito: es para quedárselo, no hay que devolverlo."]
  ];

function inventarioInicial() {
  const cargado = { objetos: 0, material: 0 };
  if (!leer('Objetos').length) {
    OBJETOS_INICIALES.forEach(o => escribir('Objetos', { id: nuevoId(), codigo: o[0], nombre: o[1], categoria: o[2],
      unidades: o[3], estado: o[4], ubicacion: '', dias: o[5], procedencia: '', descripcion: o[6], alta: hoy(), foto: '' }, -1));
    cargado.objetos = OBJETOS_INICIALES.length;
  }
  if (!leer('Material').length) {
    MATERIAL_INICIAL.forEach(m => escribir('Material', { id: nuevoId(), codigo: m[0], nombre: m[1], categoria: m[2],
      cantidad: m[3], estado: m[4], descripcion: m[5], alta: hoy(), situacion: 'disponible', foto: '' }, -1));
    cargado.material = MATERIAL_INICIAL.length;
  }
  return cargado;
}
