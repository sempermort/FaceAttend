import {
  signIn,
  signOut,
  getSession
} from './services/authService.js';
import {
  listPeople,
  addPerson,
  updatePerson,
  deletePerson,
  importPeople,
  enrollFacePhoto
} from './services/peopleService.js';
import {
  parseEmployeeWorkbook
} from './utils/employeeExcelImport.js';
import {
  listToday,
  recordFaceAttendance
} from './services/attendanceService.js';
import {
  exportCSV
} from './utils/excelExport.js';
import {
  SUPABASE_CONFIGURED,
  ATTENDANCE_API_URL
} from './config/supabase.js';
const $ = s => document.querySelector(s);
const app = $('#app'),
  auth = $('#auth-screen'),
  content = $('#page-content');
let page = 'dashboard';
let attendanceStream;
$('#today-label').textContent = new Date().toLocaleDateString(undefined, {
  weekday: 'short',
  year: 'numeric',
  month: 'short',
  day: 'numeric'
});
$('#auth-message').textContent = SUPABASE_CONFIGURED ? 'Sign in using your workspace account.' :
  'Demo UI only — configure Supabase credentials to enable sign-in.';
$('#login-form').addEventListener('submit', async e => {
  e.preventDefault();
  $('#auth-message').textContent = 'Signing in…';
  try {
    await signIn($('#email').value, $('#password').value);
    await showApp();
  } catch (err) {
    $('#auth-message').textContent = err.message;
  }
});
$('#logout').addEventListener('click', async () => {
  stopAttendanceCamera();
  await signOut();
  app.classList.add('hidden');
  auth.classList.remove('hidden');
});
$('#nav').addEventListener('click', e => {
  const b = e.target.closest('[data-page]');
  if (!b) return;
  if (page === 'attendance' && b.dataset.page !== 'attendance') stopAttendanceCamera();
  page = b.dataset.page;
  $('#sidebar').classList.remove('open');
  $('#menu-toggle').setAttribute('aria-expanded', 'false');
  render();
});
$('#menu-toggle').addEventListener('click', () => {
  const isOpen = $('#sidebar').classList.toggle('open');
  $('#menu-toggle').setAttribute('aria-expanded', String(isOpen));
});
$('#sidebar-backdrop').addEventListener('click', () => {
  $('#sidebar').classList.remove('open');
  $('#menu-toggle').setAttribute('aria-expanded', 'false');
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  $('#sidebar').classList.remove('open');
  $('#menu-toggle').setAttribute('aria-expanded', 'false');
});
async function showApp() {
  auth.classList.add('hidden');
  app.classList.remove('hidden');
  render();
}
const heading = {
  dashboard: ['Dashboard', 'Attendance overview'],
  people: ['People', 'Manage enrolled people'],
  attendance: ['Attendance', '1:1 face check and attendance recording'],
  records: ['Records', 'Attendance history'],
  reports: ['Reports', 'Export attendance data']
};
async function render() {
  const [title, subtitle] = heading[page];
  $('#page-title').textContent = title;
  $('#page-subtitle').textContent = subtitle;
  document.querySelectorAll('.nav-item[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page ===
    page));
  try {
    if (page === 'dashboard') await dashboard();
    else if (page === 'people') await people();
    else if (page === 'attendance') await attendance();
    else if (page === 'records') await records();
    else reports();
  } catch (e) {
    content.innerHTML = `<div class="card"><p class="danger">${escapeHTML(e.message)}</p></div>`;
  }
}

function escapeHTML(v) {
  return String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  } [c]));
}

function personName(person) {
  return [person?.first_name, person?.last_name].filter(Boolean).join(' ');
}

function speakThankYou() {
  if (!window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') return 'unavailable';

  const synthesis = window.speechSynthesis;
  const voices = synthesis.getVoices();
  const feminineVoice = voices.find(voice =>
    /\b(female|woman|zira|samantha|victoria|ava|jenny|aria|susan|karen|serena|tessa|moira|emma|libby)\b/i
      .test(voice.name));
  const utterance = new SpeechSynthesisUtterance('Thank you.');

  if (feminineVoice) {
    utterance.voice = feminineVoice;
    utterance.lang = feminineVoice.lang;
  } else {
    utterance.pitch = 1.2;
  }
  utterance.rate = 0.95;
  synthesis.cancel();
  synthesis.speak(utterance);
  return feminineVoice ? 'feminine' : 'default';
}

function showEnrollmentSuccess(person, modalRoot) {
  modalRoot.innerHTML =
    `<div class="modal-backdrop"><section class="modal enrollment-success" role="status" aria-live="polite"><div class="success-mark" aria-hidden="true">✓</div><h3>Photo uploaded successfully</h3><p class="muted">Thank you, ${escapeHTML(personName(person))}.</p><p id="enrollment-voice-status" class="muted small"></p><button class="btn primary" id="enrollment-done">Done</button></section></div>`;

  const voiceStatus = speakThankYou();
  $('#enrollment-voice-status').textContent = {
    feminine: 'Thank-you message played using a feminine voice.',
    default: 'No feminine voice was detected; your browser’s default voice was used.',
    unavailable: 'Speech playback is not available in this browser.'
  }[voiceStatus];
  $('#enrollment-done').onclick = async () => {
    modalRoot.innerHTML = '';
    await people();
  };
}

async function dashboard() {
  const [p, a] = await Promise.all([listPeople(), listToday()]);
  content.innerHTML =
    `<div class="grid"><div class="card"><div class="stat-label">Registered people</div><div class="stat-value">${p.length}</div><div class="stat-foot">Active roster</div></div><div class="card"><div class="stat-label">Present today</div><div class="stat-value">${a.length}</div><div class="stat-foot">Recorded entries</div></div><div class="card"><div class="stat-label">Attendance rate</div><div class="stat-value">${p.length?Math.round(a.length/p.length*100):0}%</div><div class="stat-foot">Based on roster size</div></div><div class="card"><div class="stat-label">Verification</div><div class="stat-value">—</div><div class="stat-foot">Face verification integration pending</div></div></div><div class="section-head"><h3>Recent attendance</h3><button class="btn" data-action="records">View records</button></div>${attendanceTable(a)}`;
  content.insertAdjacentHTML(
    'afterbegin',
    '<div class="section-head"><div><h3>Employee roster</h3><p class="muted small">Download the template or import an employee Excel workbook.</p></div><button class="btn primary" data-action="people">Import employees</button></div>'
  );
  content.querySelector('[data-action="people"]').onclick = () => {
    page = 'people';
    render();
  };
  content.querySelector('[data-action="records"]').onclick = () => {
    page = 'records';
    render();
  };
}

function attendanceTable(rows) {
  if (!rows.length) return '<div class="card empty">No attendance records yet.</div>';
  return `<div class="table-wrap"><table><thead><tr><th>Employee No.</th><th>Name</th><th>Department</th><th>Time</th><th>Method</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${escapeHTML(r.people?.employee_number)}</td><td>${escapeHTML(personName(r.people))}</td><td>${escapeHTML(r.people?.department)}</td><td>${r.check_in?new Date(r.check_in).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):'—'}</td><td><span class="status">${escapeHTML(r.verification_method||'Recorded')}</span></td></tr>`).join('')}</tbody></table></div>`;
}
async function people() {
  const rows = await listPeople();
  content.innerHTML =
    `<div class="section-head"><div><h3>Employee register</h3><p class="muted small">Import the employee master list from Excel, then enroll faces individually.</p></div><div class="actions"><button class="btn" id="download-template">Download template</button><label class="btn" for="employee-file">Choose Excel file</label><input id="employee-file" type="file" accept=".xlsx,.xls" hidden><button class="btn" id="add-person">Add employee</button></div></div><div id="import-panel"></div><div class="toolbar filter-toolbar people-filters"><input id="people-search" class="form-control" type="search" aria-label="Search employees" placeholder="Search employee or ID"><select id="people-department" class="form-control" aria-label="Filter by department"><option value="">All departments</option></select><select id="people-position" class="form-control" aria-label="Filter by position"><option value="">All positions</option></select><select id="people-status" class="form-control" aria-label="Filter by status"><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select><select id="people-page-size" class="form-control" aria-label="Employees per page"><option value="50">50 per page</option><option value="300">300 per page</option><option value="500">500 per page</option></select><button class="btn" id="people-clear-filters" type="button">Clear filters</button></div><p id="people-count" class="muted small"></p><div id="people-table"></div><div id="people-pagination"></div><div id="modal"></div>`;

  let currentPage = 1;
  const uniqueDepartments = [...new Set(rows.map(r => r.department).filter(Boolean))].sort();
  const uniquePositions = [...new Set(rows.map(r => r.position).filter(Boolean))].sort();
  $('#people-department').insertAdjacentHTML('beforeend', uniqueDepartments.map(value =>
    `<option value="${escapeHTML(value)}">${escapeHTML(value)}</option>`).join(''));
  $('#people-position').insertAdjacentHTML('beforeend', uniquePositions.map(value =>
    `<option value="${escapeHTML(value)}">${escapeHTML(value)}</option>`).join(''));

  const renderPeopleTable = () => {
    const query = $('#people-search').value.trim().toLowerCase();
    const department = $('#people-department').value;
    const position = $('#people-position').value;
    const status = $('#people-status').value;
    const pageSize = Number($('#people-page-size').value);

    const filtered = rows.filter(r => {
      const matchesQuery = !query || [
        r.employee_number,
        r.first_name,
        r.last_name,
        personName(r),
        r.department,
        r.position
      ].some(value => String(value ?? '').toLowerCase().includes(query));
      const matchesDepartment = !department || r.department === department;
      const matchesPosition = !position || r.position === position;
      const matchesStatus = !status || (status === 'active' ? r.active : !r.active);
      return matchesQuery && matchesDepartment && matchesPosition && matchesStatus;
    });

    const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
    currentPage = Math.min(currentPage, totalPages);
    const start = (currentPage - 1) * pageSize;
    const pageRows = filtered.slice(start, start + pageSize);

    $('#people-count').textContent =
      `${filtered.length} employee${filtered.length === 1 ? '' : 's'} found`;
    $('#people-table').innerHTML = pageRows.length ?
      `<p class="table-scroll-hint muted small">Swipe horizontally to see all employee details and actions.</p><div class="table-wrap people-table-wrap"><table class="people-table"><thead><tr><th>Employee ID</th><th>First name</th><th>Last name</th><th>Department</th><th>Position</th><th>Face enrollment</th><th>Status</th><th>Actions</th></tr></thead><tbody>${pageRows.map(r=>`<tr><td>${escapeHTML(r.employee_number)}</td><td>${escapeHTML(r.first_name||'')}</td><td>${escapeHTML(r.last_name||'')}</td><td>${escapeHTML(r.department)}</td><td>${escapeHTML(r.position)}</td><td>${r.face_enrolled?'<span class="status">Enrolled</span>':'<span class="muted">Not enrolled</span>'}</td><td>${r.active?'Active':'Inactive'}</td><td><div class="row-actions"><button class="btn" data-enroll="${escapeHTML(r.id)}">${r.face_enrolled?'Re-enroll':'Enroll face'}</button><button class="btn" data-edit-person="${escapeHTML(r.id)}">Edit</button><button class="btn danger-button" data-delete-person="${escapeHTML(r.id)}">Delete</button></div></td></tr>`).join('')}</tbody></table></div>` :
      '<div class="card empty">No employees match the selected filters.</div>';
    $('#people-pagination').innerHTML =
      `<div class="pagination"><button class="btn" id="people-prev" ${currentPage === 1 ? 'disabled' : ''}>Previous</button><span>Page ${currentPage} of ${totalPages}</span><button class="btn" id="people-next" ${currentPage === totalPages ? 'disabled' : ''}>Next</button></div>`;

    $('#people-prev').onclick = () => {
      if (currentPage > 1) {
        currentPage--;
        renderPeopleTable();
      }
    };
    $('#people-next').onclick = () => {
      if (currentPage < totalPages) {
        currentPage++;
        renderPeopleTable();
      }
    };
    content.querySelectorAll('[data-enroll]').forEach(b => b.onclick = () =>
      enrollmentModal(rows.find(r => r.id === b.dataset.enroll)));
    content.querySelectorAll('[data-edit-person]').forEach(b => b.onclick = () =>
      personModal(rows.find(r => r.id === b.dataset.editPerson)));
    content.querySelectorAll('[data-delete-person]').forEach(b => b.onclick = async () => {
      const person = rows.find(r => r.id === b.dataset.deletePerson);
      if (!person) return;
      const name = personName(person) || person.employee_number;
      if (!confirm(`Permanently delete ${name}? Their attendance history will also be deleted.`)) return;
      b.disabled = true;
      try {
        const result = await deletePerson(person);
        if (result?.photoCleanupError) {
          alert(`Employee and attendance history were deleted, but the enrollment photo could not be removed: ${result.photoCleanupError}`);
        }
        await people();
      } catch (error) {
        b.disabled = false;
        alert(`Unable to delete employee: ${error.message}`);
      }
    });
  };

  ['people-search', 'people-department', 'people-position', 'people-status', 'people-page-size'].forEach(id => {
    $('#' + id).addEventListener(id === 'people-search' ? 'input' : 'change', () => {
      currentPage = 1;
      renderPeopleTable();
    });
    $('#people-clear-filters').onclick = () => {
      $('#people-search').value = '';
      $('#people-department').value = '';
      $('#people-position').value = '';
      $('#people-status').value = '';
      $('#people-page-size').value = '50';
      currentPage = 1;
      renderPeopleTable();
    };
  });
  renderPeopleTable();
  $('#download-template').onclick = downloadEmployeeTemplate;
  $('#add-person').onclick = () => personModal();
  $('#employee-file').onchange = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const panel = $('#import-panel');
      panel.innerHTML =
        '<div class="card"><p class="muted small">Reading Excel workbook…</p></div>';
      const parsed = await parseEmployeeWorkbook(file);
      showImportPreview(parsed);
    } catch (err) {
      alert(err.message);
      $('#import-panel').innerHTML = '';
    }
    e.target.value = '';
  };
}

function downloadEmployeeTemplate() {
  const headers = ['Employee ID', 'First Name', 'Last Name', 'Department Name', 'Position Name'];
  const ws = window.XLSX.utils.aoa_to_sheet([headers, ['EMP001', 'John', 'Peter', 'IT', 'IT Officer']]);
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, ws, 'Employees');
  window.XLSX.writeFile(wb, 'FaceAttend-Employee-Template.xlsx');
}

function showImportPreview(parsed) {
  const panel = $('#import-panel');
  const preview = parsed.rows.slice(0, 8);
  panel.innerHTML =
    `<div class="card"><div class="section-head"><div><h3>Import preview</h3><p class="muted small">${parsed.rows.length} valid rows · ${parsed.issues.length} rows with errors · ${parsed.total} non-header rows</p></div><button class="btn" id="cancel-import">Cancel</button></div>${parsed.issues.length?`<div class="notice">Rows with errors will be skipped. ${parsed.issues.slice(0,5).map(x=>`<div>Row ${x.row} (${escapeHTML(x.employee_number)}): ${escapeHTML(x.errors.join(', '))}</div>`).join('')}</div>`:''}<div class="table-wrap"><table><thead><tr><th>Employee ID</th><th>First name</th><th>Last name</th><th>Department</th><th>Position</th></tr></thead><tbody>${preview.map(r=>`<tr><td>${escapeHTML(r.employee_number)}</td><td>${escapeHTML(r.first_name)}</td><td>${escapeHTML(r.last_name)}</td><td>${escapeHTML(r.department)}</td><td>${escapeHTML(r.position)}</td></tr>`).join('')}</tbody></table></div><p class="muted small">Showing up to 8 valid rows. Existing Employee IDs will be updated; new IDs will be inserted. Face enrollment data is not changed by importing the roster.</p><div class="actions"><button class="btn primary" id="confirm-import" ${parsed.rows.length?'':'disabled'}>Import ${parsed.rows.length} employees</button></div><div id="import-progress" class="import-progress hidden"><div id="import-progress-bar" class="import-progress-bar"></div></div><p id="import-status" class="muted small"></p></div>`;
  $('#cancel-import').onclick = () => panel.innerHTML = '';
  $('#confirm-import').onclick = async () => {
    const btn = $('#confirm-import'),
      status = $('#import-status'),
      progress = $('#import-progress'),
      progressBar = $('#import-progress-bar');
    btn.disabled = true;
    $('#cancel-import').disabled = true;
    progress.classList.remove('hidden');
    status.textContent = 'Importing employees…';
    try {
      const result = await importPeople(parsed.rows, ({
        completed,
        total,
        percent
      }) => {
        progressBar.style.width = `${percent}%`;
        status.textContent = `Uploading to Supabase… ${completed} of ${total} employees (${percent}%)`;
      });
      progressBar.style.width = '100%';
      status.textContent = `Successfully imported/updated ${result.count} employees.`;
      await people();
    } catch (err) {
      btn.disabled = false;
      status.textContent = err.message;
    }
  };
}

function personModal(person = null) {
  const m = $('#modal');
  const editing = Boolean(person);
  m.innerHTML =
    `<div class="modal-backdrop"><form class="modal" id="person-form"><h3>${editing ? 'Edit employee' : 'Add person'}</h3><label>Employee number<input name="employee_number" required value="${escapeHTML(person?.employee_number || '')}"></label><label>First name<input name="first_name" required value="${escapeHTML(person?.first_name || '')}"></label><label>Last name<input name="last_name" required value="${escapeHTML(person?.last_name || '')}"></label><label>Department<input name="department" value="${escapeHTML(person?.department || '')}"></label><label>Position<input name="position" value="${escapeHTML(person?.position || '')}"></label><label>Status<select name="active"><option value="true" ${!person || person.active ? 'selected' : ''}>Active</option><option value="false" ${person && !person.active ? 'selected' : ''}>Inactive</option></select></label>${editing ? '' : '<div class="notice">Register the employee first. Face enrollment is a separate consent-based step.</div>'}<p id="person-form-error" class="danger small"></p><div class="actions"><button class="btn" type="button" id="cancel">Cancel</button><button class="btn primary" type="submit">${editing ? 'Save changes' : 'Save person'}</button></div></form></div>`;
  $('#cancel').onclick = () => m.innerHTML = '';
  $('#person-form').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const firstName = String(f.get('first_name') ?? '').trim();
      const lastName = String(f.get('last_name') ?? '').trim();
      const changes = {
        employee_number: f.get('employee_number'),
        first_name: firstName,
        last_name: lastName,
        department: f.get('department') || null,
        position: f.get('position') || null,
        active: f.get('active') === 'true'
      };
      if (editing) await updatePerson(person.id, changes);
      else await addPerson(changes);
      m.innerHTML = '';
      await people();
    } catch (err) {
      $('#person-form-error').textContent = err.message;
    }
  };
}

function enrollmentModal(person) {
  const m = $('#modal');
  m.innerHTML =
    `<div class="modal-backdrop"><div class="modal"><h3>Face enrollment — ${escapeHTML(personName(person))}</h3><p class="muted small">Capture a clear, forward-facing photo in good lighting. This private photo is used as the reference for 1:1 attendance verification.</p><div class="camera-box"><video id="enroll-video" autoplay playsinline muted></video><p id="enroll-placeholder">Camera preview</p></div><canvas id="enroll-canvas" hidden></canvas><label style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="enroll-consent"><span>I have informed this person that the photo will be used for face-based attendance verification and obtained their consent.</span></label><div id="enroll-msg" class="notice">Camera access requires HTTPS and permission.</div><div class="actions"><button class="btn" id="enroll-cancel">Cancel</button><button class="btn" id="enroll-start">Start camera</button><button class="btn primary" id="enroll-capture" disabled>Capture & save</button></div></div></div>`;
  let stream;
  const video = $('#enroll-video');
  $('#enroll-cancel').onclick = () => {
    stream?.getTracks().forEach(t => t.stop());
    m.innerHTML = '';
  };
  $('#enroll-start').onclick = async () => {
    try {
      stream = await (await import('./camera/cameraService.js')).startCamera(video, {
        facingMode: 'user'
      });
      $('#enroll-placeholder').classList.add('hidden');
      $('#enroll-capture').disabled = false;
      $('#enroll-msg').textContent = 'Camera active. Position the face centrally, then capture.';
    } catch (err) {
      $('#enroll-msg').textContent = err.message;
    }
  };
  $('#enroll-capture').onclick = async () => {
    if (!$('#enroll-consent').checked) {
      $('#enroll-msg').textContent = 'Consent checkbox is required before saving.';
      return;
    }
    if (!video.videoWidth) {
      $('#enroll-msg').textContent = 'Camera frame is not ready.';
      return;
    }
    const canvas = $('#enroll-canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0);
    canvas.toBlob(async blob => {
      if (!blob) {
        $('#enroll-msg').textContent = 'Unable to capture image.';
        return;
      }
      try {
        $('#enroll-msg').textContent = 'Uploading enrollment photo…';
        await enrollFacePhoto(person.id, blob, $('#enroll-consent').checked);
        stream?.getTracks().forEach(t => t.stop());
        showEnrollmentSuccess(person, m);
      } catch (err) {
        $('#enroll-msg').textContent = err.message;
      }
    }, 'image/jpeg', .88);
  };
}

function stopAttendanceCamera() {
  attendanceStream?.getTracks().forEach(track => track.stop());
  attendanceStream = undefined;
}

async function attendance() {
  const people = await listPeople();
  const enrolledPeople = people.filter(person =>
    person.active && person.face_enrolled && person.face_enrollment_path
  );
  const apiConfigured = Boolean(ATTENDANCE_API_URL);
  content.innerHTML =
    `<div class="card"><h3>Face verification attendance</h3><div class="notice">Select an enrolled employee for a 1:1 face match. The captured image is sent to your configured JavaScript attendance API and private face-verification worker; it is not stored in attendance records. Its image anti-spoof check is probabilistic, not a guarantee of liveness; use appropriate consent and a non-biometric attendance alternative.</div>${!apiConfigured?'<p class="danger small">Verification is not available until ATTENDANCE_API_URL is set in src/config/supabase.js and the backend is deployed.</p>':''}<label for="attendance-employee">Employee<select class="form-control" id="attendance-employee" ${enrolledPeople.length?'':'disabled'}><option value="">Select an enrolled employee</option>${enrolledPeople.map(person=>`<option value="${escapeHTML(person.id)}">${escapeHTML(person.employee_number)} — ${escapeHTML(personName(person))}</option>`).join('')}</select></label>${enrolledPeople.length?'':'<p class="muted small">No active employees with enrollment photos are available. Enroll a person from the People page first.</p>'}<div class="camera-box"><video id="camera-video" autoplay playsinline muted></video><p id="camera-placeholder">Camera preview will appear here</p></div><canvas id="camera-canvas" hidden></canvas><div class="actions"><button class="btn" id="start-camera" ${enrolledPeople.length && apiConfigured?'':'disabled'}>Start camera</button><button class="btn" id="stop-camera" disabled>Stop camera</button><button class="btn primary" id="verify-attendance" disabled>Verify & record attendance</button></div><p id="camera-msg" class="muted small" role="status">Camera access requires HTTPS and permission.</p></div>`;
  const video = $('#camera-video');
  const employeeSelect = $('#attendance-employee');
  const startButton = $('#start-camera');
  const stopButton = $('#stop-camera');
  const verifyButton = $('#verify-attendance');
  const message = $('#camera-msg');
  const updateVerifyButton = () => {
    verifyButton.disabled = !apiConfigured || !employeeSelect.value || !attendanceStream;
  };
  employeeSelect.addEventListener('change', updateVerifyButton);
  $('#start-camera').onclick = async () => {
    try {
      stopAttendanceCamera();
      attendanceStream = await (await import('./camera/cameraService.js')).startCamera(video);
      $('#camera-placeholder').classList.add('hidden');
      startButton.disabled = true;
      stopButton.disabled = false;
      message.textContent = "Camera is active. Center the selected employee's face and verify.";
      updateVerifyButton();
    } catch (error) {
      message.textContent = error.message;
    }
  };
  $('#stop-camera').onclick = () => {
    stopAttendanceCamera();
    video.srcObject = null;
    $('#camera-placeholder').classList.remove('hidden');
    startButton.disabled = !enrolledPeople.length || !apiConfigured;
    stopButton.disabled = true;
    message.textContent = 'Camera stopped.';
    updateVerifyButton();
  };
  verifyButton.onclick = async () => {
    verifyButton.disabled = true;
    message.textContent = 'Checking the face and recording attendance…';
    try {
      const canvas = $('#camera-canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      if (!canvas.width || !canvas.height) throw new Error('The camera is not ready. Start it again and retry.');
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageBlob = await new Promise((resolve, reject) => {
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not capture an image from the camera.')), 'image/jpeg', 0.9);
      });
      const result = await recordFaceAttendance(employeeSelect.value, imageBlob);
      message.textContent = result.message || 'Face verified and attendance recorded.';
      message.classList.add('notice');
    } catch (error) {
      message.textContent = error.message;
      message.classList.remove('notice');
    } finally {
      updateVerifyButton();
    }
  };
}
async function records() {
  const rows = await listToday();
  content.innerHTML =
    `<div class="section-head"><h3>Today's attendance</h3><button class="btn" id="export-records">Export CSV</button></div><div class="toolbar filter-toolbar"><input id="records-search" class="form-control" type="search" placeholder="Search employee or ID"><select id="records-department" class="form-control"><option value="">All departments</option></select><select id="records-page-size" class="form-control"><option value="50">50 per page</option><option value="300">300 per page</option><option value="500">500 per page</option></select></div><p id="records-count" class="muted small"></p><div id="records-table"></div><div id="records-pagination"></div>`;

  let currentPage = 1;
  let filteredRows = rows;
  const departments = [...new Set(rows.map(r => r.people?.department).filter(Boolean))].sort();
  $('#records-department').insertAdjacentHTML('beforeend', departments.map(value =>
    `<option value="${escapeHTML(value)}">${escapeHTML(value)}</option>`).join(''));

  const renderRecords = () => {
    const query = $('#records-search').value.trim().toLowerCase();
    const department = $('#records-department').value;
    const pageSize = Number($('#records-page-size').value);
    filteredRows = rows.filter(r => {
      const matchesQuery = !query || [
        r.people?.employee_number,
        personName(r.people),
        r.people?.department
      ].some(value => String(value ?? '').toLowerCase().includes(query));
      return matchesQuery && (!department || r.people?.department === department);
    });

    const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
    currentPage = Math.min(currentPage, totalPages);
    const start = (currentPage - 1) * pageSize;
    const pageRows = filteredRows.slice(start, start + pageSize);
    $('#records-count').textContent =
      `${filteredRows.length} record${filteredRows.length === 1 ? '' : 's'} found`;
    $('#records-table').innerHTML = attendanceTable(pageRows);
    $('#records-pagination').innerHTML =
      `<div class="pagination"><button class="btn" id="records-prev" ${currentPage === 1 ? 'disabled' : ''}>Previous</button><span>Page ${currentPage} of ${totalPages}</span><button class="btn" id="records-next" ${currentPage === totalPages ? 'disabled' : ''}>Next</button></div>`;
    $('#records-prev').onclick = () => {
      if (currentPage > 1) {
        currentPage--;
        renderRecords();
      }
    };
    $('#records-next').onclick = () => {
      if (currentPage < totalPages) {
        currentPage++;
        renderRecords();
      }
    };
  };

  ['records-search', 'records-department', 'records-page-size'].forEach(id => {
    $('#' + id).addEventListener(id === 'records-search' ? 'input' : 'change', () => {
      currentPage = 1;
      renderRecords();
    });
  });
  renderRecords();

  $('#export-records').onclick = () => exportCSV(filteredRows.map(r => ({
    employee_number: r.people?.employee_number,
    name: personName(r.people),
    department: r.people?.department,
    status: 'Present',
    time: r.check_in ? new Date(r.check_in).toLocaleTimeString() : ''
  })), `attendance-${new Date().toISOString().slice(0,10)}.csv`);
}

function reports() {
  content.innerHTML =
    `<div class="card"><h3>Attendance reports</h3><p class="muted">Report export will be expanded to XLSX in the reporting milestone. CSV export is currently available from today's records.</p><button class="btn primary" id="report-records">Open today's records</button></div>`;
  $('#report-records').onclick = () => {
    page = 'records';
    render();
  };
}
const session = await getSession();
if (session) await showApp();