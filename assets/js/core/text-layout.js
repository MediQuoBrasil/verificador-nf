/**
 * @file Reconstrução de linhas a partir dos itens de texto do pdf.js.
 *
 * O pdf.js devolve fragmentos posicionados (x, y), não linhas. Agrupamos por
 * coordenada vertical e ordenamos por x. Lacunas horizontais grandes viram o
 * separador " | " para preservar a fronteira entre colunas (rótulo × valor
 * de outra coluna), o que evita "vazar" valores entre campos vizinhos.
 */

/**
 * Subconjunto do TextItem do pdf.js usado aqui.
 * @typedef {Object} PdfTextItem
 * @property {string} str
 * @property {number[]} transform  Matriz [a, b, c, d, e(x), f(y)].
 * @property {number} width
 * @property {number} height
 */

/**
 * @typedef {Object} PositionedText
 * @property {string} text
 * @property {number} x
 * @property {number} y
 * @property {number} width
 * @property {number} fontSize
 */

/** Lacuna (em múltiplos do tamanho da fonte) que indica outra coluna. */
const COLUMN_GAP_FACTOR = 1.6;
/** Lacuna mínima (em múltiplos do tamanho da fonte) que indica espaço entre palavras. */
const WORD_GAP_FACTOR = 0.12;

/**
 * Normaliza um item do pdf.js; descarta itens vazios ou malformados.
 * @param {PdfTextItem} item
 * @returns {PositionedText|null}
 */
const toPositioned = (item) => {
  if (!item || typeof item.str !== 'string' || !Array.isArray(item.transform)) return null;
  if (item.str.trim() === '') return null;
  const [a, b, , , x, y] = item.transform;
  const fontSize = Math.hypot(a, b) || item.height || 10;
  return {
    text: item.str, x, y, width: Number(item.width) || 0, fontSize,
  };
};

/**
 * Junta fragmentos de uma mesma linha, inserindo espaço ou separador de coluna.
 * @param {PositionedText[]} fragments  Já ordenados por x.
 * @returns {string}
 */
const joinFragments = (fragments) => fragments.reduce((line, fragment, index) => {
  if (index === 0) return fragment.text;
  const previous = fragments[index - 1];
  const gap = fragment.x - (previous.x + previous.width);
  const unit = Math.max(previous.fontSize, fragment.fontSize);
  if (gap > unit * COLUMN_GAP_FACTOR) return `${line} | ${fragment.text}`;
  const needsSpace = gap > unit * WORD_GAP_FACTOR && !/\s$/.test(line) && !/^\s/.test(fragment.text);
  return `${line}${needsSpace ? ' ' : ''}${fragment.text}`;
}, '');

/**
 * Agrupa itens de texto do pdf.js em linhas legíveis (de cima para baixo).
 * @param {ReadonlyArray<PdfTextItem>} items
 * @returns {string[]}
 */
export const groupItemsIntoLines = (items) => {
  const positioned = items
    .map(toPositioned)
    .filter(/** @returns {p is PositionedText} */ (p) => p !== null)
    .sort((left, right) => (right.y - left.y) || (left.x - right.x));

  /** @type {PositionedText[][]} */
  const rows = [];
  positioned.forEach((fragment) => {
    const current = rows[rows.length - 1];
    const tolerance = Math.max(2, fragment.fontSize * 0.45);
    if (current && Math.abs(current[0].y - fragment.y) <= tolerance) {
      current.push(fragment);
    } else {
      rows.push([fragment]);
    }
  });

  return rows
    .map((row) => joinFragments([...row].sort((left, right) => left.x - right.x)).trim())
    .filter((line) => line.length > 0);
};

/**
 * Quebra o texto do OCR em linhas não vazias. Sequências de 3+ espaços
 * (colunas preservadas pelo Tesseract) viram o separador " | ", igualando o
 * formato do texto digital.
 * @param {string} text
 * @returns {string[]}
 */
export const splitOcrLines = (text) => String(text ?? '')
  .split(/\r?\n/)
  .map((line) => line.trim().replace(/[ \t]{3,}/g, ' | '))
  .filter((line) => line.length > 0);
