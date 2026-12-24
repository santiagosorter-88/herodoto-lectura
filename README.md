# Lectura de Heródoto, *Historias* 1

Página para leer el texto griego y marcar palabras o frases. Las marcas no están en este repositorio.

- `datos/libro1.json`: texto y análisis, generado por `herramientas/construir_datos.py` a partir de los XML de Perseus (se descargan en `herramientas/fuentes/` como `texto.xml` y `tb.xml`).
- `apps-script/registrar_marcas_herodoto.gs`: script de la planilla, también generado. Se editan `servidor.js` y `nucleo.js`.
- `fichas.html`, `fichas.js`: ejercicios de gramática. Acá está solo el mecanismo; el contenido se lee de una carpeta privada de Drive, con clave.
- `guardado.js`: guardado y envío, común a las dos páginas.

## Créditos y licencias

- **Texto:** ed. A. D. Godley, [Perseus Digital Library](https://www.perseus.tufts.edu/), [canonical-greekLit](https://github.com/PerseusDL/canonical-greekLit/blob/master/data/tlg0016/tlg001/tlg0016.tlg001.perseus-grc2.xml), CC BY-SA 4.0.
- **Análisis:** *Ancient Greek Dependency Treebank* 2.1, [treebank_data](https://github.com/PerseusDL/treebank_data/blob/master/v2.1/Greek/texts/tlg0016.tlg001.perseus-grc1.1.tb.xml), CC BY-SA 3.0 US.
- **Datos derivados** (`datos/`): CC BY-SA 4.0. Se dividió el texto en palabras, se alineó con el treebank y se agregaron comillas, corchetes y puntos suspensivos a partir del marcado.
- **Tipografía:** Gentium Book Plus, SIL Open Font License 1.1 (`fuente/OFL.txt`).
