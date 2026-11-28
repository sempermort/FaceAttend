// Excel export is wired in the reports milestone. This starter uses CSV, which Excel opens.
export function exportCSV(rows, filename = 'attendance.csv') {
  const columns = ['Employee No', 'Name', 'Department', 'Status', 'Time'];
  const values = rows.map(r => [r.employee_number, r.name, r.department, r.status, r.time]);
  const quote = v => '"' + String(v ?? '').replaceAll('"', '""') + '"';
  const csv = [columns, ...values].map(row => row.map(quote).join(',')).join('\r\n');
  const blob = new Blob([csv], {
    type: 'text/csv;charset=utf-8'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}