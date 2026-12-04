/* =====================================================================
   MODO DEMO · servidor de Apps Script simulado dentro del navegador
   ---------------------------------------------------------------------
   Permite abrir 5_prototipo/webapp/index.html con doble clic, sin
   Internet ni Google. Ejecuta el mismo Code.gs que la versión real y
   guarda los datos en este navegador (localStorage).
   Este archivo lo inserta herramientas/construir_demo.py: no se edita
   la web de la demo a mano.
   ===================================================================== */
(function () {
  if (typeof google !== 'undefined' && google.script) return; // dentro de Apps Script no se usa

  const KEY = 'circulab-demo-v1';
  let estado = null;
  try { estado = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* sin almacenamiento */ }
  const nuevo = !estado;
  if (!estado) estado = { hojas: {}, props: { CLAVE: 'demo' } };
  const guardar = () => {
    try { localStorage.setItem(KEY, JSON.stringify(estado)); }
    catch (e) { console.warn('Modo demo: no se han podido guardar los datos en el navegador', e); }
  };

  /* ---------- Google Sheets simulado ---------- */
  const filas = n => estado.hojas[n] || (estado.hojas[n] = []);
  function Hoja(nombre) { this.nombre = nombre; }
  Hoja.prototype.getLastRow = function () { return filas(this.nombre).length; };
  Hoja.prototype.getLastColumn = function () { return filas(this.nombre).reduce((m, r) => Math.max(m, r.length), 0); };
  Hoja.prototype.getMaxRows = function () { return 1000; };
  Hoja.prototype.setFrozenRows = function () {};
  Hoja.prototype.deleteRow = function (r) { filas(this.nombre).splice(r - 1, 1); };
  Hoja.prototype.getRange = function (r, c, nr, nc) {
    const rows = filas(this.nombre); nr = nr || 1; nc = nc || 1;
    const rg = {
      setValues(v) {
        for (let i = 0; i < nr; i++) {
          while (rows.length < r + i) rows.push([]);
          for (let j = 0; j < nc; j++) rows[r + i - 1][c + j - 1] = v[i][j];
        }
        return rg;
      },
      getValues() {
        const out = [];
        for (let i = 0; i < nr; i++) {
          const row = rows[r + i - 1] || [], o = [];
          for (let j = 0; j < nc; j++) o.push(row[c + j - 1] === undefined || row[c + j - 1] === null ? '' : row[c + j - 1]);
          out.push(o);
        }
        return out;
      },
      setNumberFormat() { return rg; }, setFontWeight() { return rg; }
    };
    return rg;
  };
  const objHojas = {};
  const SpreadsheetApp = { getActive() { return {
    getSheetByName: n => estado.hojas[n] ? (objHojas[n] || (objHojas[n] = new Hoja(n))) : null,
    insertSheet: n => { estado.hojas[n] = []; return (objHojas[n] = new Hoja(n)); }
  }; } };

  /* ---------- resto de servicios de Google que usa Code.gs ---------- */
  const dos = n => String(n).padStart(2, '0');
  const Utilities = {
    formatDate(d, tz, f) {
      return f.replace('yyyy', d.getFullYear()).replace('MM', dos(d.getMonth() + 1)).replace('dd', dos(d.getDate()))
              .replace('HH', dos(d.getHours())).replace('mm', dos(d.getMinutes())).replace('ss', dos(d.getSeconds()));
    },
    getUuid() { return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(16) + Math.random().toString(16).slice(2)); },
    base64Decode: b => b,
    newBlob: (bytes, mime, name) => ({ bytes, mime, name })
  };
  const PropertiesService = { getScriptProperties() { return {
    getProperty: k => (k in estado.props ? estado.props[k] : null),
    setProperty: (k, v) => { estado.props[k] = String(v); }
  }; } };
  const LockService = { getScriptLock() { return { tryLock() { return true; }, releaseLock() {} }; } };
  const Logger = { log() {} };
  const ContentService = { createTextOutput: t => ({ setMimeType: () => t }), MimeType: { JSON: 'json' } };
  const HtmlService = {};
  const carpeta = { getId: () => 'demo', createFile: () => ({ getId: () => 'demo', setSharing() {} }) };
  const DriveApp = { Access: { ANYONE_WITH_LINK: 1 }, Permission: { VIEW: 1 },
    getFolderById: () => carpeta, getFoldersByName: () => ({ hasNext: () => true, next: () => carpeta }), createFolder: () => carpeta };

  /* ================= Code.gs (el mismo que en Apps Script) ================= */
/*__CODE__*/
  /* ======================================================================== */

  /* ---------- datos de ejemplo para la exposición ---------- */
  const FOTOS = /*__FOTOS__*/;
  function datosDemo() {
    setup();
    leer('Objetos').forEach(o => { if (FOTOS[o.codigo]) { o.foto = FOTOS[o.codigo]; escribir('Objetos', o); } });
    const proxDia = n => { let f = sumarDias(hoy(), n); while (TALLER_DIAS.indexOf(diaSemana(f)) < 0) f = sumarDias(f, 1); return f; };
    const obj = c => leer('Objetos').find(o => o.codigo === c);
    const mat = c => leer('Material').find(m => m.codigo === c);
    const maq = n => leer('Maquinas').find(m => m.nombre.indexOf(n) === 0);
    const pers = (action, data) => apiPersonal({ action, clave: estado.props.CLAVE, data });
    pers('addLoan', { itemId: obj('DEP-004').id, persona: 'Marc Vidal', contacto: 'marc.vidal@autonoma.cat', consentimiento: true,
      salida: sumarDias(hoy(), -15), devolucion: sumarDias(hoy(), -5), notas: 'Ejemplo de préstamo con retraso' });
    pers('addLoan', { itemId: obj('COS-001').id, persona: 'Júlia Soler', contacto: '1599876', consentimiento: true });
    apiReservar({ itemId: obj('PRE-004').id, nombre: 'Laia Puig', contacto: '1601234', recogida: proxDia(1), privacidad: true,
      notas: 'Para organizar el TFG en grupo' });
    apiSolicitarMaterial({ materialId: mat('B-0012').id, tipo: 5, nombre: 'Pau Ferrer', contacto: 'pau.ferrer@gmail.com',
      unidades: 2, motivo: 'Para el piso de estudiantes', privacidad: true });
    apiSolicitarMaterial({ materialId: mat('B-0012').id, tipo: 3, entidad: "Associació d'Estudiants de Geografia", nombre: 'Marta Rius',
      contacto: 'marta@aegeo.cat', unidades: 5, motivo: 'Sillas para el local de la asociación', privacidad: true });
    apiSolicitarMaterial({ materialId: mat('B-0004').id, tipo: 2, entidad: 'Ajuntament de Cerdanyola', nombre: 'Hugo Martín',
      contacto: 'hugo@cerdanyola.cat', unidades: 3, motivo: 'Aula de informática del casal de jóvenes', privacidad: true });
    apiCitaTaller({ fecha: proxDia(1), franja: '09:30-11:30', nombre: 'Laia Puig', contacto: '1601234', personas: 3,
      proyecto: 'Prensar tapones de botella para hacer una plancha y cortarla para un taburete',
      maquinas: [maq('Prensa').id, maq('Trituradora').id], privacidad: true });
    apiCitaTaller({ fecha: proxDia(2), franja: '15:00-17:00', nombre: 'Grupo de Gestión de Proyectos', contacto: 'grupo.gp@autonoma.cat',
      personas: 4, proyecto: 'Construir un estante con madera de palés en las mesas de trabajo', maquinas: [maq('Mesas').id], privacidad: true });
  }
  if (nuevo) { datosDemo(); guardar(); }

  /* ---------- google.script.run: la web llama a estas funciones ---------- */
  const API = { apiPublico, apiPersonal, apiReservar, apiSolicitarMaterial, apiCitaTaller, apiCancelarCita };
  const copia = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  window.google = { script: { get run() {
    let ok = () => {}, ko = () => {};
    const r = new Proxy({}, { get(_, fn) {
      if (fn === 'withSuccessHandler') return f => { ok = f; return r; };
      if (fn === 'withFailureHandler') return f => { ko = f; return r; };
      return arg => setTimeout(() => {
        try { const res = copia(API[fn](copia(arg))); guardar(); ok(res); }
        catch (e) { console.error(e); ko(e); }
      }, 80);
    } });
    return r;
  } } };

  /* ---------- aviso de modo demo ---------- */
  window.CIRCULAB_DEMO = { reiniciar() {
    if (!confirm('¿Volver a los datos de ejemplo? Se perderá lo que hayas hecho en esta demo.')) return;
    try { localStorage.removeItem(KEY); } catch (e) {}
    location.reload();
  } };
  document.addEventListener('DOMContentLoaded', () => {
    const d = document.createElement('div');
    d.className = 'demobar';
    d.innerHTML = '<span><b>Modo demo.</b> Funciona sin Internet y guarda los datos solo en este navegador. Clave del personal: <code>demo</code></span>' +
                  '<button type="button" onclick="CIRCULAB_DEMO.reiniciar()">Reiniciar la demo</button>';
    const main = document.querySelector('.main');
    if (main) main.insertBefore(d, main.firstChild);
  });
})();
