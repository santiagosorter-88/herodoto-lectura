/* Lógica común a la página y al Apps Script (herramientas/construir_datos.py la copia en el .gs).
   Eventos: marca {clave, cambios} · borrado {clave} · analisis {clave} · lectura {cap} · ficha {clave, cambios}
   cambios: comprension | cat.X | ped.X | nota
   clave = 1.8.1-007, o 1.8.1-007..1.8.1-012 si es una frase; infinitivos/3 si es un ejercicio de una ficha.
   cambios de ficha: resp | bien | explica | coincide */
const COMPRENSION = { 'no-entiendo': 'No la entiendo', contexto: 'Solo por contexto', practicar: 'Practicar más' };
const CATEGORIAS = {
  M: ['Memoria', 'es irregular o no se deduce: hay que saberla'],
  U: ['Ubicar', 'la entiendo, pero no sé dónde va en el sistema'],
  C: ['Conjugar / formar', 'la reconozco, pero no sabría producirla'],
  P: ['Por qué', 'no entiendo por qué se usa esta forma y no otra'],
  V: ['Variante', 'conozco otra forma de lo mismo y no sé a qué se debe la diferencia'],
  X: ['Confusión', 'la tomé por otra parecida'],
  S: ['Sintaxis', 'sé cada palabra, pero no cómo se unen'],
  L: ['Léxico', 'no conozco la palabra, o el sentido que conozco no encaja'],
  T: ['Tardé', 'la saqué bien, pero lento'],
  '?': ['No sé qué', 'algo me frena y no identifico qué'],
};
const PEDIDOS = { sinonimos: 'Sinónimos', asociadas: 'Palabras asociadas' };

const nucleo = {
  ordenar: evs => evs.sort((a, b) => a.t < b.t ? -1 : a.t > b.t ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0),

  /* Estado vigente: cada campo se combina por separado, así dos dispositivos no se pisan */
  plegar(evs) {
    const marcas = new Map(), lecturas = new Map();
    for (const e of nucleo.ordenar(evs)) {
      if (e.tipo === 'marca') marcas.set(e.clave, { fecha: e.t, ...marcas.get(e.clave), ...e.cambios });
      else if (e.tipo === 'borrado') marcas.delete(e.clave);
      else if (e.tipo === 'lectura') lecturas.set(e.cap, e.t);
    }
    for (const [k, m] of marcas) if (!m.comprension) marcas.delete(k);
    return { marcas, lecturas };
  },
  /* Último intento de cada ejercicio, con la cantidad de intentos. Está sabido si lo respondió bien y supo explicarlo */
  fichas(evs) {
    const out = new Map();
    for (const e of nucleo.ordenar(evs)) if (e.tipo === 'ficha') {
      const x = out.get(e.clave) || { intentos: 0 };
      out.set(e.clave, { ...x, ...e.cambios, fecha: e.t, intentos: x.intentos + ('resp' in e.cambios ? 1 : 0) });
    }
    return out;
  },
  sabido: x => Boolean(x && x.bien && x.coincide),
  categorias: m => Object.keys(CATEGORIAS).filter(c => m['cat.' + c]),
  pedidos: m => Object.keys(PEDIDOS).filter(p => m['ped.' + p]),

  /* Capítulo como lista: {id, d: [forma, lema, morfología]} para palabras y {s} para lo demás */
  items(cap) {
    const out = [];
    for (const s of cap.s) {
      if (out.length) out.push({ s: ' ' });
      let n = 0;
      for (const t of s.t) out.push(typeof t === 'string' ? { s: t } : { id: `1.${cap.n}.${s.n}-${String(++n).padStart(3, '0')}`, d: t });
    }
    return out;
  },
  extremos: clave => { const e = clave.split('..'); return [e[0], e[e.length - 1]]; },
  capitulo: clave => Number(clave.split('.')[1]),
  unir: its => its.map(i => i.id ? i.d[0] : i.s).join('').replace(/\s+/g, ' ').trim(),

  /* Selección, oración (corta en punto y en signo de pregunta, no en punto alto), lema y referencia */
  datos(items, clave) {
    const [a, b] = nucleo.extremos(clave).map(x => items.findIndex(i => i.id === x));
    if (a < 0 || b < a) return null;
    let i = a, j = b, antes = '', despues = '';
    while (--i >= 0) { const m = !items[i].id && /^[^]*[.;][”\])]*([^.;]*)$/.exec(items[i].s); if (m) { antes = m[1]; break; } }
    while (++j < items.length) { const m = !items[j].id && /^[^.;]*[.;][”\])]*/.exec(items[j].s); if (m) { despues = m[0]; break; } }
    const [r1, n1] = items[a].id.split('-'), [r2, n2] = items[b].id.split('-');
    return {
      referencia: r1 === r2 ? r1 : `${r1} a ${r2}`,
      posicion: a === b ? `palabra ${+n1}` : r1 === r2 ? `palabras ${+n1} a ${+n2}` : `palabra ${+n1} de ${r1} a palabra ${+n2} de ${r2}`,
      seleccion: nucleo.unir(items.slice(a, b + 1)),
      oracion: nucleo.unir([{ s: antes }, ...items.slice(i + 1, j), { s: despues }]),
      lema: a === b ? items[a].d[1] || '' : '',
      morfologia: a === b ? items[a].d[2] || '' : '',
    };
  },

  /* .md con los capítulos leídos o marcados. dia: función que pasa una fecha ISO a aaaa-mm-dd */
  markdown(caps, marcas, lecturas, dia) {
    const limpio = s => s.replace(/\s+/g, ' ').replace(/\[\[|\]\]/g, m => m[0]).trim();
    const caja = (m, partes) => ' [[' + [...partes[0], m.comprension, nucleo.categorias(m).join(', '), ...partes[1], dia(m.fecha),
      nucleo.pedidos(m).map(p => PEDIDOS[p].toLowerCase()).join(', '), m.nota && 'nota: ' + limpio(m.nota)].filter(Boolean).join(' | ') + ']]';
    const alFinal = new Map();
    for (const [k, m] of marcas) {
      const fin = nucleo.extremos(k)[1];
      if (!alFinal.has(fin)) alFinal.set(fin, []);
      alFinal.get(fin).push([k, m]);
    }
    const conMarca = new Set([...marcas.keys()].map(nucleo.capitulo));
    let out = '# Heródoto, Historias, libro 1: texto marcado\n\nIncluye los capítulos leídos o con marcas. Cada marca va entre dobles corchetes, después de la palabra o de la última palabra de la frase.\n\n'
      + 'Categorías: ' + Object.entries(CATEGORIAS).map(([c, x]) => `${c} = ${x[0]}`).join(', ') + '.\n\n'
      + 'Texto: ed. Godley, Perseus Digital Library, CC BY-SA 4.0. Lemas: Ancient Greek Dependency Treebank 2.1, CC BY-SA 3.0 US.\n';
    for (const cap of caps) {
      if (!conMarca.has(cap.n) && !lecturas.has(cap.n)) continue;
      out += `\n## 1.${cap.n}${lecturas.has(cap.n) ? ` (leído: ${dia(lecturas.get(cap.n))})` : ''}\n`;
      const items = nucleo.items(cap);
      let sec = '';
      for (const it of items) {
        if (!it.id) { out += it.s.replace(/\n/g, '  \n'); continue; }
        const r = it.id.split('-')[0];
        if (r !== sec) { out = out.trimEnd() + `\n\n**${r}** `; sec = r; }
        out += it.d[0];
        for (const [k, m] of (alFinal.get(it.id) || []).sort((x, y) => x[0].length - y[0].length)) {
          const d = nucleo.datos(items, k);
          if (d) out += caja(m, k === it.id ? [[], [d.lema && 'lema: ' + d.lema]] : [[`frase: «${d.seleccion}»`], []]);
        }
      }
      out = out.trimEnd() + '\n';
    }
    return out;
  },
};
