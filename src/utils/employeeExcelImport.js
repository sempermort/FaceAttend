const REQUIRED_HEADERS = ['Employee ID', 'First Name', 'Last Name', 'Department Name', 'Position Name'];
const HEADER_ALIASES = {
  'Employee ID': ['Employee ID', 'Employee No.', 'Employee Number'],
  'First Name': ['First Name'],
  'Last Name': ['Last Name'],
  'Department Name': ['Department Name', 'Department'],
  'Position Name': ['Position Name', 'Position']
};

function clean(value) {
  return String(value ?? '').trim();
}

function normalizeHeader(value) {
  return clean(value).toLowerCase().replace(/[^a-z0-9]/g, '');
}

export async function parseEmployeeWorkbook(file) {
  if (!window.XLSX) throw new Error('Excel library did not load. Check your internet connection and reload.');
  const buffer = await file.arrayBuffer();
  const workbook = window.XLSX.read(buffer, {
    type: 'array',
    cellText: true,
    cellDates: false
  });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!firstSheet) throw new Error('The workbook has no worksheet.');
  const matrix = window.XLSX.utils.sheet_to_json(firstSheet, {
    header: 1,
    defval: '',
    raw: false
  });
  if (!matrix.length) throw new Error('The worksheet is empty.');
  const headers = matrix[0].map(clean);
  const normalizedHeaders = headers.map(normalizeHeader);
  const indexes = {};

  for (const requiredHeader of REQUIRED_HEADERS) {
    const aliases = HEADER_ALIASES[requiredHeader];
    const normalizedAliasIndex = aliases
      .map(normalizeHeader)
      .map(name => normalizedHeaders.indexOf(name))
      .find(index => index !== -1);
    indexes[requiredHeader] = normalizedAliasIndex ?? -1;
  }

  const missing = REQUIRED_HEADERS.filter(h => indexes[h] === -1);
  if (missing.length) throw new Error(
    `Missing required column(s): ${missing.join(', ')}. Download and use the current template or one of the supported header names.`);
  const seen = new Set();
  const rows = [];
  const issues = [];
  matrix.slice(1).forEach((cells, i) => {
    const rowNumber = i + 2;
    const employee_number = clean(cells[indexes['Employee ID']]);
    const first_name = clean(cells[indexes['First Name']]);
    const last_name = clean(cells[indexes['Last Name']]);
    const department = clean(cells[indexes['Department Name']]);
    const position = clean(cells[indexes['Position Name']]);
    if (!employee_number && !first_name && !last_name && !department && !position) return;
    const errors = [];
    if (!employee_number) errors.push('Employee ID is required');
    if (!first_name) errors.push('First Name is required');
    if (!last_name) errors.push('Last Name is required');
    if (employee_number && seen.has(employee_number)) errors.push('Duplicate Employee ID in this file');
    if (employee_number) seen.add(employee_number);
    if (errors.length) {
      issues.push({
        row: rowNumber,
        employee_number,
        errors
      });
      return;
    }
    rows.push({
      employee_number,
      first_name,
      last_name,
      department: department || null,
      position: position || null,
      active: true
    });
  });
  return {
    rows,
    issues,
    total: matrix.length - 1
  };
}