"""
Genera 5_prototipo/webapp/index.html (la web lista para usar sin desplegar) y actualiza el
inventario de 5_prototipo/dashboard/dashboard.html a partir de:
  - apps-script/index.html  (la web real)
  - apps-script/Code.gs     (el servidor real)
  - herramientas/servidor_local.js (ejecuta Code.gs en el navegador)
  - inventario/fotos        (fotos de los objetos)

Uso, desde la carpeta del proyecto:   python herramientas/construir_web.py
Hay que volver a ejecutarlo cada vez que se cambie apps-script/.
"""
import csv, json, re
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
web = (RAIZ / 'apps-script' / 'index.html').read_text(encoding='utf-8')
code = (RAIZ / 'apps-script' / 'Code.gs').read_text(encoding='utf-8')
local = (RAIZ / 'herramientas' / 'servidor_local.js').read_text(encoding='utf-8')

# En la versión web la foto subida se guarda en el navegador en lugar de en Google Drive
FOTO_DRIVE = "return 'https://drive.google.com/thumbnail?id=' + file.getId() + '&sz=w1000';"
assert FOTO_DRIVE in code, 'No se encuentra la línea de subida de fotos en Code.gs'
code = code.replace(FOTO_DRIVE, "return dataUrl; // la foto queda guardada en el navegador")

# Fotos del inventario, con ruta relativa desde 5_prototipo/webapp/
fotos = {f.name.split('_')[0]: '../../inventario/fotos/' + f.name
         for f in sorted((RAIZ / 'inventario' / 'fotos').glob('*.jpg'))}

local = local.replace('/*__CODE__*/', code).replace('/*__FOTOS__*/', json.dumps(fotos, ensure_ascii=False))
marca = '<script>\nconst KEY_CLAVE'
assert marca in web, 'No se encuentra el script principal en apps-script/index.html'
salida = web.replace(marca, '<script>\n' + local + '\n</script>\n' + marca, 1)

destino = RAIZ / '5_prototipo' / 'webapp' / 'index.html'
destino.write_text(salida, encoding='utf-8')
print(f'Web generada en {destino.relative_to(RAIZ)} ({len(fotos)} fotos, {len(salida)//1024} KB)')

# Dashboard: copia el inventario real de la Biblioteca
filas = list(csv.DictReader((RAIZ / 'inventario' / 'biblioteca_objetos.csv').open(encoding='utf-8')))
inv = [{'codigo': r['codigo'], 'nombre': r['nombre'], 'categoria': r['categoria'],
        'unidades': int(r['unidades']), 'dias': int(r['dias'])} for r in filas]
dash = RAIZ / '5_prototipo' / 'dashboard' / 'dashboard.html'
html = dash.read_text(encoding='utf-8')
bloque = '// INVENTARIO-INICIO (lo regenera herramientas/construir_web.py desde inventario/biblioteca_objetos.csv)\n' + \
         'const INVENTARIO = ' + json.dumps(inv, ensure_ascii=False, indent=1) + ';\n// INVENTARIO-FIN'
html, n = re.subn(r'// INVENTARIO-INICIO.*?// INVENTARIO-FIN', lambda m: bloque, html, flags=re.S)
assert n == 1, 'No se encuentran las marcas INVENTARIO-INICIO/FIN en el dashboard'
dash.write_text(html, encoding='utf-8')
print(f'Dashboard actualizado con {len(inv)} objetos')
