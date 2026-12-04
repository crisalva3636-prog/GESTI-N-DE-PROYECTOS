# CircuLab · gestión de la Biblioteca de las cosas, la Bolsa de material y el Taller

Prototipo para la asignatura **Gestión de Proyectos** (UAB).

**Autoras:** Gisel·la Dalmau, Paula Paz y Cristina Alonso.

Web para el CircuLab de UAB Open Labs con tres apartados:

- **Biblioteca de las cosas**: objetos en préstamo de 5, 10 o 30 días, con reservas, fecha de devolución y penalización por retraso (2 días sin reservar por cada día tarde).
- **Bolsa de material reutilizable**: material que no se devuelve, adjudicado según las prioridades oficiales de la UAB.
- **Taller**: cita previa para usar el espacio y las máquinas (lunes a jueves, franjas de 2 horas, aforo de 20).

## Abrirlo en Visual Studio Code

Doble clic en `CircuLab.code-workspace` (o *Archivo → Abrir carpeta…* y elegir esta carpeta). VS Code ofrecerá instalar las extensiones recomendadas (Live Server, Prettier y el corrector en español).

## Probar sin instalar nada (para la exposición)

| Qué | Archivo | Cómo |
|---|---|---|
| Web en modo demo | `5_prototipo/webapp/index.html` | Doble clic. Se puede buscar, reservar, prestar y devolver. |
| Dashboard con escenarios | `5_prototipo/dashboard/dashboard.html` | Doble clic. Escenarios Pesimista / Base / Optimista y controles. |

- La clave del personal en la demo es **`demo`** (botón *Personal*).
- La demo guarda los cambios en el navegador; el botón **Reiniciar demo** de la barra superior lo deja como al principio.
- La demo trae ya casos preparados: un préstamo con retraso, una reserva, solicitudes de la bolsa y citas del taller pendientes.

## La versión real (Google Sheets + Apps Script)

El código de verdad está en `apps-script/`:

- `Code.gs`: servidor (hojas, reglas, prioridades, inventario inicial).
- `index.html`: la web.
- `appsscript.json`: configuración del proyecto.

Para instalarlo, dos opciones:

1. **Copiar y pegar** en *Extensiones → Apps Script* de una Google Sheet. Paso a paso en `docs/instalacion_apps_script.md`.
2. **Con clasp** desde la terminal de VS Code:
   ```
   npm install -g @google/clasp
   clasp login
   copy .clasp.json.ejemplo .clasp.json   (y pega el ID del script)
   clasp push
   ```

Después, ejecutar la función `setup` una vez: crea las pestañas y carga el inventario.

## Si cambiáis el código o el inventario

```
python herramientas/construir_demo.py
```

Regenera la demo a partir de `apps-script/` y actualiza el dashboard con `inventario/biblioteca_objetos.csv`.

## Estructura

```
CircuLab/
├── 5_prototipo/
│   ├── webapp/index.html        web en modo demo (doble clic)
│   └── dashboard/dashboard.html escenarios e indicadores (doble clic)
├── apps-script/                 código real para Google Apps Script
├── inventario/                  listados en CSV y fotos de los objetos
├── herramientas/                script que genera la demo
└── docs/                        instalación y capturas
```

## Supuestos

El inventario es el real del proyecto. Los socios, el uso, las compras evitadas y los factores de CO2e del dashboard son supuestos del grupo pendientes de validar; están en la tabla del final del dashboard.
