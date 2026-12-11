/* =====================================================================
   SERVIDOR LOCAL · ejecuta Code.gs dentro del navegador
   ---------------------------------------------------------------------
   Permite usar 5_prototipo/webapp/index.html directamente (doble clic o
   GitHub Pages) sin desplegar Apps Script. Ejecuta el mismo Code.gs que
   la versión con Google Sheets y guarda los datos en el navegador
   (localStorage). Lo inserta herramientas/construir_web.py.
   ===================================================================== */
(function () {
  if (typeof google !== 'undefined' && google.script) return; // dentro de Apps Script no se usa

  const KEY = 'circulab-v1';
  let estado = null;
  try { estado = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* sin almacenamiento */ }
  const nuevo = !estado;
  if (!estado) estado = { hojas: {}, props: { CLAVE: 'circulab' } };
  const guardar = () => {
    try { localStorage.setItem(KEY, JSON.stringify(estado)); }
    catch (e) { console.warn('CircuLab: no se han podido guardar los datos en el navegador', e); }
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
  const carpeta = { getId: () => 'local', createFile: () => ({ getId: () => 'local', setSharing() {} }) };
  const DriveApp = { Access: { ANYONE_WITH_LINK: 1 }, Permission: { VIEW: 1 },
    getFolderById: () => carpeta, getFoldersByName: () => ({ hasNext: () => true, next: () => carpeta }), createFolder: () => carpeta };

  /* ================= Code.gs (el mismo que en Apps Script) ================= */
/*__CODE__*/
  /* ======================================================================== */

  /* ---------- primera vez: hojas, inventario y fotos ---------- */
  const FOTOS = /*__FOTOS__*/;
  function iniciar() {
    setup();
    leer('Objetos').forEach(o => { if (FOTOS[o.codigo]) { o.foto = FOTOS[o.codigo]; escribir('Objetos', o); } });
    leer('Material').forEach(m => { if (FOTOS[m.codigo]) { m.foto = FOTOS[m.codigo]; escribir('Material', m); } });
  }
  if (nuevo) { iniciar(); guardar(); }
  else {
    let cambio = false;
    hoja('Material'); // añade la columna foto si los datos guardados eran de una versión anterior
    leer('Material').forEach(m => { if (!m.foto && FOTOS[m.codigo]) { m.foto = FOTOS[m.codigo]; escribir('Material', m); cambio = true; } });
    if (cambio) guardar();
  }

  /* ---------- google.script.run: la web llama a estas funciones ---------- */
  const API = { apiPublico, apiPersonal, apiReservar, apiSolicitarMaterial, apiCitaTaller, apiCancelarCita, apiMiImpacto };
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

  /* ---------- borrar todos los datos de este navegador (desde la consola) ---------- */
  window.CIRCULAB = { reiniciar() {
    if (!confirm('¿Borrar todos los datos guardados en este navegador y empezar de cero?')) return;
    try { localStorage.removeItem(KEY); } catch (e) {}
    location.reload();
  } };
})();
