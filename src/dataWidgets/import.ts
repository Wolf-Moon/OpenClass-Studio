import * as XLSX from 'xlsx';
import { validateRows, type Rows } from './model';
export type ImportedSheet = { name: string; rows: Rows };
export async function importWorkbook(file: File): Promise<ImportedSheet[]> {
  if (file.size > 50 * 1024 * 1024) throw Error('电子表格导入上限50MB，请先缩小数据范围');
  const ext = file.name.split('.').at(-1)?.toLowerCase();
  if (
    !['xls', 'xlsx', 'xlsm', 'xlsb', 'ods', 'et', 'csv', 'tsv', 'dbf', 'json'].includes(ext ?? '')
  )
    throw Error('支持XLS/XLSX/XLSB/ODS、兼容ET、CSV/TSV、DBF、JSON');
  if (ext === 'json') {
    const value = JSON.parse(await file.text());
    let rows: Rows;
    if (Array.isArray(value) && Array.isArray(value[0])) rows = value;
    else if (
      Array.isArray(value) &&
      value.length &&
      value.every((r) => r && typeof r === 'object' && !Array.isArray(r))
    ) {
      const keys = Array.from(new Set(value.flatMap((r) => Object.keys(r))));
      rows = [keys, ...value.map((r) => keys.map((k) => r[k] ?? null))];
    } else throw Error('JSON须为二维数组或记录数组');
    validateRows(rows);
    return [{ name: '数据', rows }];
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (
    ext === 'et' &&
    !(
      (bytes[0] === 0x50 && bytes[1] === 0x4b) ||
      (bytes[0] === 0xd0 && bytes[1] === 0xcf) ||
      new TextDecoder().decode(bytes.slice(0, 100)).trimStart().startsWith('<?xml')
    )
  )
    throw Error('此ET为未支持的原生格式，请在WPS中另存为XLSX后导入');
  let book: XLSX.WorkBook;
  try {
    book = XLSX.read(bytes, {
      type: 'array',
      cellDates: false,
      cellFormula: false,
      cellHTML: false,
      cellStyles: false,
      bookVBA: false,
      sheetRows: 202,
      raw: true,
    });
  } catch {
    throw Error('文件格式不支持或已加密/损坏；ET请另存为XLSX');
  }
  const sheets: ImportedSheet[] = [];
  for (const name of book.SheetNames) {
    const sheet = book.Sheets[name];
    if (!sheet['!ref']) continue;
    const range = XLSX.utils.decode_range(sheet['!fullref'] ?? sheet['!ref']);
    if (range.e.r - range.s.r + 1 > 201 || range.e.c - range.s.c + 1 > 32)
      throw Error('工作表“' + name + '”超过201行或32列，请先缩小范围');
    const raw = XLSX.utils.sheet_to_json<any[]>(sheet, {
      header: 1,
      defval: null,
      raw: true,
      blankrows: true,
    });
    const width = Math.max(1, ...raw.map((r) => r.length));
    const rows = raw.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? null));
    validateRows(rows);
    sheets.push({ name, rows });
  }
  if (!sheets.length) throw Error('文件没有可读取的数据');
  return sheets;
}
