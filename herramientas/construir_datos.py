#!/usr/bin/env python3
"""Arma datos/libro1.json a partir de los XML de Perseus.

Uso: python3 construir_datos.py [--hasta N]     (N = último capítulo que se publica; por defecto, 216)

Siempre procesa y verifica el libro entero; --hasta solo limita lo que se escribe.
Identificador de palabra: libro.capítulo.parágrafo-orden (1.8.1-007). Si una palabra ya
publicada cambiara de identificador, el script se detiene sin escribir nada.
"""
import argparse, difflib, hashlib, json, re, sys, unicodedata
import xml.etree.ElementTree as ET
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parent
T = '{http://www.tei-c.org/ns/1.0}'
PALABRA = re.compile(r'[^\W\d_]+')   # letras griegas y ʼ (U+02BC, marca de elisión)


SIGUE = '\0'


def unir_citas(caps):
    """Donde una cita continúa, quita el cierre anterior; si no hay un cierre pegado, abre comillas."""
    previo = None                                # (lista, índice) del último tramo que no es palabra
    for cap in caps:
        for s in cap['s']:
            toks = s['t']
            for i, t in enumerate(toks):
                if isinstance(t, list):
                    if i + 1 == len(toks) or isinstance(toks[i + 1], list):
                        previo = None
                    continue
                if SIGUE in t:
                    antes, despues = t.split(SIGUE, 1)
                    if '”' in antes:
                        t = ''.join(antes.rsplit('”', 1)) + despues
                    elif not antes.strip() and previo and '”' in previo[0][previo[1]]:
                        l, k = previo
                        l[k] = ''.join(l[k].rsplit('”', 1))
                        t = antes + despues
                    else:
                        t = antes + '“' + despues
                    assert SIGUE not in t
                    toks[i] = t
                previo = (toks, i)
    for cap in caps:
        for s in cap['s']:
            s['t'] = [t for t in s['t'] if t != '']


def tokens_de(nodo, out):
    """Aplana un nodo TEI. Palabras: ['forma']; lo demás: texto. Lo que se agrega va en tuplas."""
    tag = nodo.tag.replace(T, '') if isinstance(nodo.tag, str) else None
    if tag == 'note':               # solo llamadas de nota («1»), sin contenido
        return
    if tag == 'gap':
        out.append(('…',))
        return
    if tag is None:
        return
    abre, cierra = {'del': ('[', ']'), 'q': ('“', '”'), 'l': ('\n', '\n')}.get(tag, ('', ''))
    if tag == 'q' and nodo.get('rend') == 'merge':
        abre = SIGUE            # continúa la cita anterior, aunque sea de otro parágrafo
    if abre:
        out.append((abre,))
    texto(nodo.text, out)
    for h in nodo:
        tokens_de(h, out)
        texto(h.tail, out)
    if cierra:
        out.append((cierra,))


def texto(s, out):
    pos = 0
    s = s or ''
    for m in PALABRA.finditer(s):
        if m.start() > pos:
            out.append(s[pos:m.start()])
        out.append([m.group()])
        pos = m.end()
    if pos < len(s):
        out.append(s[pos:])


def plano(s):
    return re.sub(r'\s+', '', s)


def sin_acentos(s):
    s = unicodedata.normalize('NFD', s.lower())
    return ''.join(c for c in s if not unicodedata.combining(c) and c not in "ʼ’'᾽").replace('ς', 'σ')


def limpiar(toks):
    """Une la puntuación y los espacios contiguos."""
    out = []
    for t in toks:
        if isinstance(t, list):
            out.append(t)
            continue
        t = t[0] if isinstance(t, tuple) else re.sub(r'\s+', ' ', t)
        if out and isinstance(out[-1], str):
            out[-1] += t
        else:
            out.append(t)
    for i, t in enumerate(out):
        if isinstance(t, str):
            t = re.sub(r' *\n[\n ]*', '\n', re.sub(' +', ' ', t))
            t = re.sub(r'([“\[]) ', r'\1', re.sub(r' ([”\]])', r'\1', t))
            out[i] = t
    if out and isinstance(out[0], str):
        out[0] = out[0].lstrip()
    if out and isinstance(out[-1], str):
        out[-1] = out[-1].rstrip()
    return [t for t in out if t != '']


def sellar():
    """Arma el .gs (parte propia + nucleo.js) y pone en sw.js una versión nueva si cambió algún archivo de la página."""
    gs = RAIZ / 'apps-script'
    (gs / 'registrar_marcas_herodoto.gs').write_text((gs / 'servidor.js').read_text() + '\n' + (RAIZ / 'nucleo.js').read_text())
    h = hashlib.sha256()
    for f in ('index.html', 'fichas.html', 'estilo.css', 'nucleo.js', 'guardado.js', 'app.js', 'fichas.js', 'datos/libro1.json'):
        h.update((RAIZ / f).read_bytes())
    sw = RAIZ / 'sw.js'
    sw.write_text(re.sub(r"VERSION = '[^']*'", f"VERSION = '{h.hexdigest()[:10]}'", sw.read_text()))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--hasta', type=int, default=216)
    hasta = ap.parse_args().hasta

    raiz = ET.parse(AQUI / 'fuentes/texto.xml').getroot()
    libro = next(d for d in raiz.iter(T + 'div') if d.get('subtype') == 'book' and d.get('n') == '1')
    caps, palabras = [], []
    for c in libro.findall(T + 'div'):
        cap = {'n': int(c.get('n')), 's': []}
        for s in c.findall(T + 'div'):
            toks = []
            for p in s:
                tokens_de(p, toks)
                toks.append(' ')
            # Control: nada perdido respecto de la fuente (solo se omiten las llamadas de nota)
            for nota in s.iter(T + 'note'):
                assert (nota.text or '').strip().isdigit() and len(nota) == 0, 'nota con contenido'
                nota.text = ''
            propio = ''.join(t[0] if isinstance(t, list) else t for t in toks if not isinstance(t, tuple))
            assert plano(propio) == plano(''.join(s.itertext())), f"texto distinto en 1.{cap['n']}.{s.get('n')}"
            toks = limpiar(toks)
            k = 0
            for t in toks:
                if isinstance(t, list):
                    k += 1
                    palabras.append((f"1.{cap['n']}.{s.get('n')}-{k:03d}", t))
            cap['s'].append({'n': int(s.get('n')), 't': toks})
        suelto = plano(''.join([c.text or ''] + [d.tail or '' for d in c]))
        assert not suelto, f"texto fuera de parágrafo en 1.{cap['n']}: {suelto}"
        ns = [s['n'] for s in cap['s']]
        if ns != list(range(ns[0], ns[0] + len(ns))):
            print('Aviso: parágrafos no correlativos en capítulo', cap['n'], ns)
        caps.append(cap)
    unir_citas(caps)
    assert [c['n'] for c in caps] == list(range(1, 217)), 'faltan capítulos o están desordenados'
    assert len({i for i, _ in palabras}) == len(palabras), 'identificadores repetidos'

    tb = [w for w in ET.parse(AQUI / 'fuentes/tb.xml').getroot().iter('word')
          if not w.get('artificial') and PALABRA.search(w.get('form', ''))]
    a = [sin_acentos(t[0]) for _, t in palabras]
    b = [sin_acentos(w.get('form')) for w in tb]
    alin = 0
    dudosas, sueltas = [], set(range(len(a)))
    for i, j, n in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks():
        for d in range(n):
            ident, tok = palabras[i + d]
            w = tb[j + d]
            if not w.get('lemma') and not w.get('postag'):      # anotación vacía en el treebank
                continue
            # Lemas con el espíritu antepuesto como signo suelto (̓Ασία): se recompone la letra
            lema = re.sub(r'^([\u0300-\u036f]+)(\w)', r'\2\1', w.get('lemma', ''))
            tok += [unicodedata.normalize('NFC', lema), w.get('postag', '')]
            sueltas.discard(i + d)
            alin += 1
            f1, f2 = (unicodedata.normalize('NFD', x.lower()).replace('\u0300', '\u0301') for x in (tok[0], w.get('form')))
            if 'ʼ' not in f1 and f1.replace('\u0301', '') != f2.replace('\u0301', ''):
                tok.append(w.get('form'))       # el treebank leyó otros diacríticos: se avisa al mostrarlo
                dudosas.append((ident, tok[0], w.get('form'), tok[1], tok[2]))
    print(f'Capítulos: {len(caps)}. Parágrafos: {sum(len(c["s"]) for c in caps)}. Palabras: {len(palabras)}.')
    print(f'Con análisis: {alin}. Sin análisis: {len(sueltas)}.')
    (AQUI / 'fuentes/informe.json').write_text(json.dumps({
        'sin_analisis': [(palabras[i][0], palabras[i][1][0]) for i in sorted(sueltas)],
        'diacriticos_distintos': dudosas}, ensure_ascii=False, indent=0))

    destino = RAIZ / 'datos/libro1.json'
    nuevos = {i: t[0] for i, t in palabras if int(i.split('.')[1]) <= hasta}
    if destino.exists():
        for c in json.loads(destino.read_text())['caps']:
            for s in c['s']:
                for k, t in enumerate((t for t in s['t'] if isinstance(t, list)), 1):
                    ident = f"1.{c['n']}.{s['n']}-{k:03d}"
                    if nuevos.get(ident) != t[0]:
                        sys.exit(f'ALTO: {ident} era «{t[0]}» y ahora sería «{nuevos.get(ident)}». No se escribió nada.')
    destino.write_text(json.dumps({'caps': [c for c in caps if c['n'] <= hasta]}, ensure_ascii=False, separators=(',', ':')))
    sellar()
    print(f'Escrito {destino.name}: capítulos 1 a {hasta}, {len(nuevos)} palabras, {destino.stat().st_size // 1024} KB.')


main()
