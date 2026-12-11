# CircuLab · gestión de la Biblioteca de las cosas, la Bolsa de material y el Taller

Proyecto para la asignatura **Gestión de Proyectos** (UAB).

**Autoras:** Gisel·la Dalmau, Paula Paz y Cristina Alonso.

Web para el CircuLab de UAB Open Labs con tres apartados:

- **Biblioteca de las cosas**: objetos en préstamo de 5, 10 o 30 días, con reservas, fecha de devolución y penalización por retraso (2 días sin reservar por cada día tarde).
- **Bolsa de material reutilizable**: material que no se devuelve, adjudicado según las prioridades oficiales de la UAB.
- **Taller**: cita previa para usar el espacio y las máquinas (lunes a jueves, franjas de 2 horas, aforo de 20).

## Abrirlo en Visual Studio Code

Doble clic en `CircuLab.code-workspace` (o *Archivo → Abrir carpeta…* y elegir esta carpeta). VS Code ofrecerá instalar las extensiones recomendadas (Live Server, Prettier y el corrector en español).

## Usar la web

| Qué | Archivo |
|---|---|
| Web del CircuLab | `5_prototipo/webapp/index.html` |
| Dashboard con escenarios | `5_prototipo/dashboard/dashboard.html` |

Se abren con doble clic o desde GitHub Pages. La web funciona completa: buscar y reservar objetos, prestar y devolver, solicitar material de la bolsa y pedir cita en el taller.

- **Acceso del personal:** botón *Acceso del personal*, o el enlace directo `…/5_prototipo/webapp/index.html#personal`. Clave **`circulab`**.
- El inventario de la Biblioteca (24 objetos, 84 unidades) y de la Bolsa (13 materiales, 72 unidades) se carga la primera vez.
- Cada objeto y cada material muestra el **CO2e que se evita** al pedirlo prestado o reutilizarlo en lugar de comprarlo nuevo. Son estimaciones aproximadas de las emisiones de fabricar el producto; las cifras están en `CO2_PRODUCTO`, en `apps-script/index.html`, y se pueden cambiar.
- **Impacto**, inspirado en el apartado «tu impacto» de Too Good To Go:
  - *Mi impacto*: cada persona escribe su email o NIU y ve el CO2e evitado, el dinero ahorrado y la lista de lo que ha pedido prestado o se ha llevado de la bolsa.
  - *Impacto del CircuLab*: totales de toda la comunidad (CO2e, euros, préstamos, unidades reutilizadas y personas), separados por Biblioteca y Bolsa, y los objetos que más ahorran.
  - Cuenta todo lo que se ha pedido aunque no se haya recogido: préstamos, reservas y solicitudes de la bolsa (menos las canceladas). Una reserva que se convierte en préstamo cuenta una sola vez.
  - El ahorro económico usa el precio aproximado de comprar cada producto nuevo (`PRECIO_PRODUCTO` en `apps-script/index.html`). Igual que el CO2e, son estimaciones y el máximo ahorro posible.
- Los datos se guardan en el navegador de quien la usa. Para que todo el mundo comparta los mismos datos, se publica con Google Sheets (apartado siguiente).

## Publicarla con Google Sheets (datos compartidos)

El código está en `apps-script/`:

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
python herramientas/construir_web.py
```

Regenera `5_prototipo/webapp/index.html` a partir de `apps-script/` y actualiza el dashboard con `inventario/biblioteca_objetos.csv`.

## Estructura

```
CircuLab/
├── 5_prototipo/
│   ├── webapp/index.html        web del CircuLab           
│   └── dashboard/dashboard.html escenarios e indicadores (doble clic)
├── apps-script/                 código para Google Apps Script 
├── inventario/                  listados en CSV y fotos de los objetos
├── herramientas/                script que genera la web
└── docs/                        instalación y capturas
```

## Supuestos

El inventario es el real del proyecto. Los socios, el uso, las compras evitadas y los factores de CO2e del dashboard son supuestos del grupo pendientes de validar; están en la tabla del final del dashboard.
