# Biblioteca de las Cosas · versión sin GitHub

Toda la aplicación (web + datos) vive en una Google Sheet. La URL de la aplicación web es la página que compartes.

## Instalación (unos 10 minutos)

1. Crea una **Google Sheet** nueva → menú **Extensiones → Apps Script**.
2. En `Código.gs`, borra lo que haya y pega el contenido de **`Code.gs`**. Guarda.
3. Pulsa **+ → HTML**, ponle de nombre exactamente **`index`** (sin `.html`) y pega el contenido de **`index.html`**. Guarda.
4. Arriba, elige la función **`setup`** y pulsa **Ejecutar**. Acepta los permisos. Se crean las pestañas `Objetos` y `Prestamos`.
5. ⚙️ **Configuración del proyecto → Propiedades del script → `CLAVE`**: cambia `cambia-esta-clave` por la contraseña del personal.
6. **Implementar → Nueva implementación → ⚙️ Aplicación web**
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier persona**
7. Copia la URL que termina en **`/exec`**: esa es la web. Compártela, ponla en un QR o en la bio de Instagram.

> Si con la cuenta de la UAB no aparece «Cualquier persona», usa una cuenta Gmail del laboratorio.

## Si cambias algo más adelante

Después de editar `Code.gs` o `index`: **Implementar → Gestionar implementaciones → ✏️ → Versión: Nueva versión → Implementar**. Así la URL sigue siendo la misma.

## Reglas de las reservas

Se pueden cambiar al principio de `Code.gs`:

- `RESERVA_MAX_DIAS` (14): con cuánta antelación se puede reservar.
- `DIAS_RECOGIDA` ([1,2,3,4]): días en que se puede recoger (lunes a jueves).
- `RESERVA_MAX_POR_PERSONA` (2): reservas activas a la vez.
- `RESERVA_MARGEN_DIAS` (2): si nadie la recoge, la reserva caduca pasados estos días y la unidad se libera sola.

No se puede reservar si la persona está bloqueada o tiene un préstamo con retraso.

## Inventario inicial

El listado de objetos de la Biblioteca (24 objetos, 84 unidades) y el de la Bolsa de material (13 materiales, 72 unidades) están dentro de `Code.gs` (`OBJETOS_INICIALES` y `MATERIAL_INICIAL`). La web no depende de ningún archivo externo: `setup` los copia a la hoja la primera vez, **solo si la pestaña está vacía**, así que ejecutarlo de nuevo no duplica nada. A partir de ahí el stock lo controla el personal desde la web. Las fotos se suben desde la web editando cada objeto.

## Protección de datos

- Nadie queda registrado sin aceptar la protección de datos: en reservas, solicitudes y citas lo acepta la propia persona; en un préstamo o un usuario creado a mano, el personal marca que la persona lo ha aceptado.
- La ficha de cada usuario guarda la fecha de aceptación (columna `consentimiento`). Si ya aceptó, no se le vuelve a pedir.
- Cada casilla tiene el enlace «Ver protección de datos» con el texto básico: quién trata los datos, para qué, qué datos, quién los ve y cómo pedir que se borren.

## Fecha de devolución y penalización por retraso

- Al **reservar**, la persona ve en el formulario y en la confirmación hasta qué día tiene que devolver el objeto (5, 10 o 30 días desde la recogida).
- Al **prestar**, el personal ve un comprobante con la fecha de devolución para enseñárselo a la persona.
- Si se **devuelve tarde**, la persona queda **sin poder reservar ni llevarse objetos 2 días por cada día de retraso**. Se ve en *Usuarios* («Sin reservas hasta el …»), con el filtro «Con penalización» y el botón «Quitar penalización».
- Mientras tenga un préstamo vencido sin devolver, tampoco puede reservar.
- La cifra se cambia en `PENALIZACION_POR_DIA`, al principio de `Code.gs`. La hoja guarda los días de retraso de cada préstamo (columna `retraso`) y, en Usuarios, `sancionHasta` y `retrasos`.

## Taller con cita previa

Apartado naranja «Taller» para reservar el espacio y la maquinaria del CircuLab.

- **Franjas de 2 horas** dentro del horario: lunes a jueves, 9:30–11:30, 11:30–13:30 y 15:00–17:00.
- **Aforo de 20 personas** por franja; cada cita, hasta 6 personas. Cada máquina, para un solo grupo a la vez (las mesas y la herramienta manual se comparten).
- **Formación:** si la cita incluye una máquina marcada con ⚠️, queda *pendiente* hasta que el personal la confirma (comprobad antes que la persona tiene la formación).
- **Código de cita** (T-0001…): sirve para cancelarla desde la web con el mismo email o NIU.
- **Asistencia:** el día de la cita, el personal marca «Vino» o «No vino». No presentarse supone **7 días sin poder reservar** (también en la Biblioteca).
- **Máquinas:** la primera vez que se ejecuta `setup` se carga la lista publicada por el CircuLab. El personal puede editarlas, marcar si requieren formación o ponerlas *fuera de servicio*.
- Reglas en `Code.gs`: `FRANJAS`, `TALLER_DIAS`, `TALLER_AFORO`, `TALLER_MAX_PERSONAS`, `TALLER_ANTELACION`, `TALLER_MAX_CITAS`, `TALLER_PENAL_NO_PRESENTADO`.
- ⚠️ Al actualizar, **ejecuta `setup` otra vez** para crear las pestañas `Maquinas` y `Citas` y cargar las máquinas.

## Fotos de los objetos (Biblioteca de las cosas)

- Al añadir o editar un objeto, pulsa **📷 Hacer o elegir foto**. Desde el móvil abre directamente la cámara.
- La foto se reduce sola (1000 px, JPG) y se guarda en la carpeta **«Biblioteca de las Cosas · fotos»** de tu Google Drive, compartida como «cualquiera con el enlace puede ver» para que el público la vea en la web.
- También puedes pegar el enlace de una imagen (https://…) o pulsar **Quitar foto**.
- ⚠️ Al actualizar a esta versión, **vuelve a ejecutar `setup` una vez** en Apps Script y acepta el nuevo permiso de **Google Drive**. Si no, no se podrán subir fotos.
- Si la cuenta no permite compartir archivos con «cualquiera con el enlace» (pasa en algunas cuentas de la UAB), las fotos no se verán desde fuera: usa una cuenta Gmail del laboratorio.

## Bolsa de material reutilizable

Es el apartado pequeño de la web («Bolsa de material»). A diferencia de la Biblioteca de las cosas, el material **se regala** y no se devuelve.

**Cómo funciona**
1. El personal añade el material (con su clave) desde la propia web.
2. Cualquiera lo solicita indicando qué tipo de solicitante es. Recibe un número (S-0001…) para la recogida.
3. Cada cierto tiempo (cada semana o cada dos semanas), el personal pulsa **Ejecutar adjudicación**.
4. Hay que avisar por email a las personas adjudicadas: tienen **7 días** para recoger con identificación y firma.
5. Si alguien no recoge, se marca «No recogido» y se puede dar **al siguiente** solicitante.

**Prioridades** (Procedimiento de la Borsa de material reutilitzable de la UAB), de más a menos importante:
1. Tipo de solicitante: 1) unidad de gestión de la UAB, 2) institución pública, 3) entidad sin ánimo de lucro vinculada a la UAB, 4) entidad sin ánimo de lucro no vinculada, 5) particular o empresa privada.
2. No haber recibido material en las dos últimas adjudicaciones.
3. Fecha de la solicitud (la más antigua primero).

**Otras reglas**
- Máximo 3 productos por adjudicación para particulares y 5 para entidades, cuando hay más de un solicitante.
- Los ordenadores solo se ceden a instituciones públicas y entidades sin ánimo de lucro.
- Las unidades de la UAB deben traer una acreditación firmada por la dirección.
- Lo que nadie pide en 30 días deja de mostrarse (va a reciclaje). El personal puede reactivarlo.

Estos valores se cambian al principio de `Code.gs` (`TIPOS_SOLICITANTE`, `BOLSA_MAX_PARTICULAR`, `BOLSA_MAX_ENTIDAD`, `BOLSA_DIAS_RECOGIDA`, `BOLSA_DIAS_CADUCIDAD`).
La hoja de cálculo tendrá dos pestañas nuevas: `Material` y `Solicitudes`. Se crean solas.

## Uso

- Cualquiera ve el catálogo y puede **reservar** un objeto libre para un día de recogida.
- El personal pulsa **🔑 Acceso personal** e introduce la clave para gestionar objetos, préstamos, reservas y usuarios.
- Al entregar una reserva se convierte en préstamo; las fichas de usuario se crean solas al prestar.
- Los datos también se pueden ver y filtrar directamente en la hoja.
