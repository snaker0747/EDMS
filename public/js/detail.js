import { h, api, init, toast, askText, confirmBox, openDialog, detailsForm, folderSelect, fmtDate, fmtDateTime, fmtSize, extLabel, driveFolderUrl, qs } from './common.js';

// ขอข้อมูลเอกสารพร้อมกับข้อมูลเริ่มต้นของระบบ
let firstReq = api('GET', `/api/documents/${encodeURIComponent(new URLSearchParams(location.search).get('id') || '')}`);
firstReq.catch(() => {});
const boot = await init('docs', 'รายละเอียดเอกสาร');
document.querySelector('main').removeAttribute('aria-busy');
const $ = (id) => document.getElementById(id);
let id = qs('id');
const isAdmin = boot.me.role === 'admin';
let doc, canEdit;

async function load() {
  const r = await (firstReq || api('GET', `/api/documents/${encodeURIComponent(id)}`));
  firstReq = null;
  doc = r.document;
  canEdit = r.can_edit;
  render();
  loadHistory();
  loadNav();
}

const fileUrl = (dl) => `/api/documents/${encodeURIComponent(id)}/file${dl ? '?download=1' : ''}`;
const NA = () => h('em', { class: 'na', text: 'ยังไม่กรอก' });

// ---------- ตัวอย่างไฟล์ + เลื่อนดูไฟล์ถัดไป/ก่อนหน้า + เต็มจอ ----------
const ICO = {
  prev: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  full: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};
const svgEl = (html) => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstChild; };
let navList = []; // [[id, mime, size], ...] ตามลำดับที่เห็นในหน้ารายการ
let isFull = false, goToken = 0;
const navIndex = () => navList.findIndex((x) => x[0] === id);

async function loadNav() {
  try {
    // เลื่อนได้เฉพาะไฟล์ในโฟลเดอร์เดียวกับไฟล์ที่เปิดอยู่ (แม้เปิดมาจากหน้า "เอกสารทั้งหมด")
    const saved = JSON.parse(sessionStorage.getItem('edms.nav') || '[]');
    const same = Array.isArray(saved) ? saved.filter((x) => x[3] === doc.folder_id) : [];
    if (same.some((x) => x[0] === id)) { navList = same; renderViewer(); return; }
  } catch { /* ลองแบบสำรอง */ }
  // เปิดมาจากลิงก์ตรง/แดชบอร์ด: ใช้ไฟล์ในโฟลเดอร์เดียวกัน เรียงใหม่สุดก่อน
  try {
    const r = await api('GET', '/api/documents');
    const same = (r.documents || []).filter((d) => d.folder_id === doc.folder_id).sort((a, b) => String(b.uploaded_at).localeCompare(String(a.uploaded_at)));
    navList = same.map((d) => [d.id, d.mime, d.size, d.folder_id]);
    renderViewer();
  } catch { /* ไม่มีปุ่มเลื่อนก็ยังดูไฟล์ได้ */ }
}

async function go(delta) {
  const i = navIndex();
  const next = navList[i + delta];
  if (i < 0 || !next) return;
  const token = ++goToken;
  try {
    const r = await api('GET', `/api/documents/${encodeURIComponent(next[0])}`);
    if (token !== goToken) return; // กดรัวหลายครั้ง: ใช้ครั้งล่าสุดเท่านั้น
    id = next[0]; doc = r.document; canEdit = r.can_edit;
    history.replaceState(null, '', `/doc.html?id=${encodeURIComponent(id)}`);
    render();
    loadHistory();
  } catch (e) { if (token === goToken) toast(e.message || 'เปิดไฟล์ไม่สำเร็จ', true); }
}

function preloadAround() {
  const i = navIndex();
  for (const j of [i + 1, i - 1]) {
    const x = navList[j];
    if (x && String(x[1]).startsWith('image/') && Number(x[2]) <= 8 * 1048576) new Image().src = `/api/documents/${encodeURIComponent(x[0])}/file`;
  }
}

function setFull(on) {
  isFull = on;
  $('viewer').classList.toggle('full', on);
  document.body.classList.toggle('vfull', on);
  if (on) { try { $('viewer').requestFullscreen?.().catch(() => {}); } catch { /* ใช้โหมดเต็มหน้าเว็บแทน */ } }
  else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  renderViewer();
}
document.addEventListener('fullscreenchange', () => { if (isFull && !document.fullscreenElement) setFull(false); });

function renderViewer() {
  const v = $('viewer');
  const i = navIndex();
  const total = navList.length;
  const hasPrev = i > 0, hasNext = i >= 0 && i < total - 1;
  const counter = i >= 0 && total > 1 ? `${i + 1} / ${total}` : '';
  const bar = h('div', { class: 'vbar' },
    h('span', { class: 'vt', text: isFull ? doc.title : 'ตัวอย่างไฟล์' }),
    counter ? h('span', { class: 'vc', text: counter }) : '',
    h('span', { class: 'vsp' }),
    isFull ? '' : h('a', { class: 'vl', href: fileUrl(false), target: '_blank', rel: 'noopener', text: 'เปิดแท็บใหม่' }),
    h('button', { class: 'vbtn', type: 'button', title: isFull ? 'ปิดโหมดเต็มจอ (Esc)' : 'ดูเต็มจอ', 'aria-label': isFull ? 'ปิดโหมดเต็มจอ' : 'ดูเต็มจอ', onclick: () => setFull(!isFull) }, svgEl(isFull ? ICO.close : ICO.full), isFull ? 'ปิด' : 'เต็มจอ')
  );
  const stage = h('div', { class: 'stage' });
  if (doc.mime === 'application/pdf') {
    stage.append(h('iframe', { src: fileUrl(false), title: `ตัวอย่าง ${doc.title}` }));
    // ตัวอ่าน PDF กินการปัดของนิ้วไปหมด จึงวางแถบบาง ๆ ที่ขอบซ้าย-ขวา (เฉพาะจอสัมผัส) ให้ปัดเปลี่ยนไฟล์ได้
    stage.append(h('div', { class: 'swedge l', 'aria-hidden': 'true' }), h('div', { class: 'swedge r', 'aria-hidden': 'true' }));
  } else if (doc.mime.startsWith('image/')) stage.append(h('img', { src: fileUrl(false), alt: doc.title, draggable: 'false' }));
  else {
    stage.append(h('div', { class: 'none' },
      h('div', { class: 'nbadge', text: extLabel(doc.file_name).toUpperCase() }),
      h('div', { class: 'nname', text: doc.file_name || doc.title }),
      h('div', { class: 'nsize', text: fmtSize(doc.size) }),
      h('p', { text: 'ไฟล์ชนิดนี้แสดงตัวอย่างในหน้านี้ไม่ได้' }),
      h('a', { class: 'btn blue', href: fileUrl(true), text: 'ดาวน์โหลดไฟล์' })));
  }
  if (total > 1) {
    stage.append(
      h('button', { class: 'vnav prev', type: 'button', title: 'ไฟล์ก่อนหน้า (←)', 'aria-label': 'ไฟล์ก่อนหน้า', disabled: !hasPrev, onclick: () => go(-1) }, svgEl(ICO.prev)),
      h('button', { class: 'vnav next', type: 'button', title: 'ไฟล์ถัดไป (→)', 'aria-label': 'ไฟล์ถัดไป', disabled: !hasNext, onclick: () => go(1) }, svgEl(ICO.next))
    );
  }
  const parts = [bar, stage];
  if (isFull && doc.file_name) parts.push(h('div', { class: 'vfoot', text: doc.file_name }));
  v.replaceChildren(...parts);
  preloadAround();
}

// เลื่อนด้วยคีย์บอร์ด (← →) และปัดซ้าย-ขวาบนจอสัมผัส
addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
  else if (e.key === 'Escape' && isFull) setFull(false);
});
{
  let sx = 0, sy = 0, multi = false;
  const v = $('viewer');
  v.addEventListener('touchstart', (e) => { multi = e.touches.length > 1; sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  v.addEventListener('touchend', (e) => {
    if (multi || (window.visualViewport && window.visualViewport.scale > 1.02)) return; // กำลังซูมอยู่: ไม่ใช่การปัดเปลี่ยนไฟล์
    const t = e.changedTouches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.6) go(dx < 0 ? 1 : -1);
  }, { passive: true });
}

function render() {
  const folder = boot.folders.find((f) => f.id === doc.folder_id);
  document.title = `${doc.title} | ระบบบริหารจัดการเอกสารอิเล็กทรอนิกส์ ส่วนการโยธา`;
  $('h1').textContent = doc.title;
  $('crumb').replaceChildren(h('a', { href: '/', text: 'เอกสาร' }), ' › ', folder ? h('a', { href: `/?folder=${encodeURIComponent(folder.id)}`, text: folder.path }) : '—');

  $('topActs').replaceChildren(
    h('a', { class: 'btn', href: fileUrl(true), text: 'ดาวน์โหลด' }),
    h('button', { class: 'btn', type: 'button', text: 'คัดลอกลิงก์', onclick: copyLink }),
    isAdmin && doc.drive_url ? h('a', { class: 'btn blue', href: doc.drive_url, target: '_blank', rel: 'noopener', text: 'เปิดในที่เก็บไฟล์' }) : ''
  );

  renderViewer();

  // รายละเอียด
  const kv = $('kv');
  const rows = [
    ['เลขที่หนังสือ', doc.doc_no ? h('span', { class: 'mono', text: doc.doc_no }) : NA()],
    ['ลงวันที่', doc.doc_date ? fmtDate(doc.doc_date) : NA()],
    ['ประเภทเอกสาร', doc.doc_type || NA()],
    ['ปีงบประมาณ', doc.fiscal_year || NA()],
  ];
  for (const f of boot.settings.fields) {
    const val = doc.extra[f.key];
    rows.push([f.label, val ? (f.kind === 'date' ? fmtDate(val) : val) : NA()]);
  }
  rows.push(
    ['โฟลเดอร์', folder ? folder.name : '—'],
    ['ผู้อัปโหลด', `${doc.uploader} · ${fmtDateTime(doc.uploaded_at)}`],
    ['ไฟล์', `${extLabel(doc.file_name).toUpperCase()} · ${fmtSize(doc.size)}`],
    ['คำค้น', doc.tags ? h('span', { class: 'row', style: undefined }, doc.tags.split(',').map((t) => h('span', { class: 'tag', text: t.trim() }))) : NA()],
    ['รายละเอียด', doc.note ? h('span', { style: undefined, text: doc.note }) : NA()]
  );
  kv.replaceChildren(...rows.flatMap(([k, val]) => [h('dt', { text: k }), h('dd', {}, val)]));
  kv.querySelectorAll('dd .row').forEach((r) => (r.style.gap = '6px'));
  kv.querySelectorAll('dd span[style]').forEach((s) => (s.style.whiteSpace = 'pre-wrap'));

  $('edit').hidden = !canEdit;
  const btns = [];
  if (canEdit) {
    btns.push(
      h('button', { class: 'btn', type: 'button', text: 'ย้ายโฟลเดอร์', onclick: moveDialog }),
      h('button', { class: 'btn', type: 'button', text: 'เปลี่ยนชื่อไฟล์', onclick: renameDialog }),
      h('button', { class: 'btn', type: 'button', text: 'อัปโหลดฉบับแก้ไข', onclick: () => $('replaceIn').click() })
    );
  }
  if (canEdit) btns.push(h('button', { class: 'btn danger', type: 'button', text: 'ลบเอกสาร', onclick: trashDialog }));
  $('manageBtns').replaceChildren(...btns);
  $('manage').hidden = !btns.length;
}

async function loadHistory() {
  const box = $('hist');
  try {
    const { history } = await api('GET', `/api/documents/${encodeURIComponent(id)}/history`);
    box.replaceChildren(...(history.length ? history.map((x) => h('div', {}, h('span', { class: 'muted', text: fmtDateTime(x.time) }), ` · ${x.user} ${x.action}`, x.detail ? h('span', { class: 'muted', text: ` (${x.detail})` }) : '')) : [h('div', { class: 'muted', text: 'ยังไม่มีประวัติ' })]));
  } catch (e) {
    box.replaceChildren(h('div', { class: 'st-err', text: e.message }));
  }
}

async function copyLink() {
  const url = `${location.origin}/doc.html?id=${encodeURIComponent(id)}`;
  try {
    await navigator.clipboard.writeText(url);
    toast('คัดลอกลิงก์แล้ว (ผู้รับต้องเข้าสู่ระบบก่อนจึงจะเปิดได้)');
  } catch {
    prompt('คัดลอกลิงก์นี้', url);
  }
}

$('edit').addEventListener('click', () => {
  const form = detailsForm(boot, doc, { withTitle: true });
  openDialog('แก้ไขรายละเอียด', [form.el], {
    wide: true,
    okText: 'บันทึก',
    onOk: async () => {
      const v = form.get();
      const problem = form.problem(v);
      if (problem) throw new Error(problem);
      const r = await api('PATCH', `/api/documents/${encodeURIComponent(id)}`, v);
      doc = r.document;
      render();
      loadHistory();
      toast('บันทึกแล้ว');
      return true;
    },
  });
});

function renameDialog() {
  askText({
    title: 'เปลี่ยนชื่อไฟล์',
    label: 'ชื่อเอกสาร (ชื่อไฟล์ในที่เก็บไฟล์จะเปลี่ยนตาม)',
    value: doc.title,
    onOk: async (name) => {
      const r = await api('PATCH', `/api/documents/${encodeURIComponent(id)}`, { title: name });
      doc = r.document;
      render();
      loadHistory();
      toast('เปลี่ยนชื่อแล้ว');
      return true;
    },
  });
}

function moveDialog() {
  const sel = folderSelect(boot.folders, { value: doc.folder_id, id: 'mv' });
  openDialog('ย้ายโฟลเดอร์', [h('div', { class: 'field' }, h('label', { for: 'mv', text: 'ย้ายไปที่' }), sel)], {
    okText: 'ย้าย',
    onOk: async () => {
      const r = await api('POST', `/api/documents/${encodeURIComponent(id)}/move`, { folder_id: sel.value });
      doc = r.document;
      render();
      loadHistory();
      toast('ย้ายโฟลเดอร์แล้ว');
      return true;
    },
  });
}

function trashDialog() {
  confirmBox(`ลบเอกสาร "${doc.title}"? (ย้ายไปถังขยะ ผู้ดูแลระบบกู้คืนได้ภายใน 30 วัน)`, 'ลบเอกสาร', true, async () => {
    await api('DELETE', `/api/documents/${encodeURIComponent(id)}`);
    location.href = '/';
    return true;
  });
}

// ช่องเลือกไฟล์สำหรับอัปโหลดฉบับแก้ไข
const replaceIn = h('input', { type: 'file', id: 'replaceIn', hidden: true, accept: '.pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.dwg,.dxf,.zip' });
document.body.append(replaceIn);
replaceIn.addEventListener('change', async () => {
  const file = replaceIn.files[0];
  replaceIn.value = '';
  if (!file) return;
  if (!(await confirmBox(`แทนที่ไฟล์เดิมด้วย "${file.name}" ?`, 'อัปโหลดแทนที่'))) return;
  try {
    toast('กำลังอัปโหลด…');
    const fd = new FormData();
    fd.set('file', file, file.name);
    const r = await api('POST', `/api/documents/${encodeURIComponent(id)}/replace`, fd);
    doc = r.document;
    render();
    loadHistory();
    toast('อัปโหลดฉบับแก้ไขแล้ว');
  } catch (e) {
    toast(e.message, true);
  }
});

try {
  if (!id) throw new Error('ไม่ได้ระบุเอกสาร');
  await load();
} catch (e) {
  $('h1').textContent = 'เปิดเอกสารไม่ได้';
  $('viewer').replaceChildren(h('div', { class: 'none', text: e.message }));
}
