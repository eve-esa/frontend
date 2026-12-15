import { clearQuality, reviewSource } from '/parser-quality.js?v=4.6.0';
import { userManager } from '/src/services/oidc.ts';
import api from '/src/services/axios.ts';
import { documentErrorMessage } from '/src/services/useConversationDocuments.ts';

const $ = selector => document.querySelector(selector);
const form = $('form'), fieldset = $('fieldset'), file = $('#file'), workers = $('#workers');
const summary = $('#summary'), report = $('#report'), result = $('#result');
const submit = $('button[type=submit]');
for (let count = 1; count <= 16; count++) {
  workers.add(new Option(count === 4 ? '4 (default)' : String(count), String(count), count === 4, count === 4));
}
const urls = [];
let busy = false, account;
const duration = s => s == null ? '—' : s < .01 ? (s*1000).toFixed(2)+' ms' : s.toFixed(2)+' s';

function status(text, error = false) {
  summary.textContent = text;
  summary.toggleAttribute('data-error', error);
}

function reset() {
  clearQuality();
  result.hidden = report.hidden = true;
  $('#preview').textContent = '';
  $('#downloads').replaceChildren();
  urls.splice(0).forEach(url => URL.revokeObjectURL(url));
  const f = file.files[0];
  const textFile = !!f && !/\.pdf$/i.test(f.name);
  workers.hidden = $('label[for="workers"]').hidden = $('#workers-hint').hidden = textFile;
  $('#filename').textContent = f ? f.name : 'Choose a file or drop it here';
  $('#size').textContent = f
    ? (f.size < 1024 ? f.size+' bytes' : f.size < 1048576 ? (f.size/1024).toFixed(1)+' KB' : (f.size/1048576).toFixed(2)+' MB')+' · Click to replace'
    : 'PDF, TXT or Markdown · Up to 100 MB';
  const invalid = !f ? '' : !/\.(pdf|txt|md)$/i.test(f.name) ? 'Choose a PDF, TXT or Markdown file.'
    : !f.size ? 'This file is empty. Choose another document.'
    : f.size > 100*1024*1024 ? 'Choose a file up to 100 MB.' : '';
  file.setCustomValidity(invalid);
  submit.disabled = !f || !!invalid;
  status(account ? invalid : 'Sign in to EVE and return to this tab.', !!invalid);
}

async function checkSession() {
  const user = await userManager.getUser();
  const next = user && !user.expired ? user.profile.sub : null;
  $('#session').textContent = next ? 'Signed in' : 'Signed out';
  $('header a').textContent = next ? 'Open EVE' : 'Sign in to EVE';
  fieldset.disabled = busy || !next;
  if (account !== next) {
    account = next;
    file.value = '';
    reset();
    const engine = $('#engine');
    engine.textContent = next ? 'Checking parser…' : 'Hybrid v4.6.0';
    if (next) {
      try {
        const {data} = await api.get('/local-parser/version', {timeout:8000});
        if (account === next && result.hidden) engine.textContent = data.engine;
      } catch {
        if (account === next && result.hidden) engine.textContent = 'Parser status unavailable';
      }
    }
  }
}

for (const el of [file, workers]) el.addEventListener('change', reset);
for (const event of ['focus', 'storage']) window.addEventListener(event, checkSession);
for (const event of ['dragenter','dragleave','drop']) {
  file.addEventListener(event, () => $('#pick').classList.toggle('drag', event === 'dragenter'));
}
checkSession();

function link(anchor, content, name, type) {
  const url = URL.createObjectURL(new Blob([content], {type}));
  urls.push(url);
  anchor.href = url;
  anchor.download = name;
  anchor.hidden = false;
}

function downloads(f, data) {
  const bar = $('#downloads'), note = $('#expiry');
  const pdf = /\.pdf$/i.test(f.name);
  const base = f.name.replace(/\.[^.]+$/, '');
  const primary = document.createElement('a');
  primary.textContent = pdf ? 'Linked Markdown' : 'Markdown';
  link(primary, data.content, base+(pdf ? '-linked.md' : '.md'), 'text/plain;charset=utf-8');
  bar.append(primary);
  note.textContent = 'Exports are available for 30 minutes. The ZIP includes linked images.';
  const files = [['pages.jsonl','JSONL'], ['bundle.zip','Bundle ZIP']];
  if (data.bbox_level === 'full') files.push(['geometry.jsonl.gz','Coordinates (.gz)']);
  if (pdf) files.push(['layout.html','Page layout (HTML)'], ['portable.md','Markdown with images']);
  for (const [name, title] of files) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = title;
    button.onclick = async () => {
      button.disabled = true;
      button.textContent = 'Preparing '+title+'…';
      try {
        const response = await api.get('/local-parser/exports/'+data.export_token+'/'+name, {responseType:'blob', timeout:0});
        if (!button.isConnected) return;
        const anchor = document.createElement('a');
        const url = URL.createObjectURL(response.data);
        anchor.href = url;
        anchor.download = base+'-'+name;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } catch (err) {
        if (button.isConnected) note.textContent = err.response?.status === 404
          ? 'Export unavailable. Parse the document again to refresh the downloads.'
          : 'Could not download '+title+'. Try again.';
      } finally {
        button.textContent = title;
        button.disabled = false;
      }
    };
    bar.append(button);
  }
}

form.onsubmit = async event => {
  event.preventDefault();
  if (!account || busy || !form.reportValidity()) return;
  const f = file.files[0], owner = account;
  reset();
  busy = fieldset.disabled = true;
  const started = new Date().toISOString(), start = performance.now();
  const elapsed = () => (performance.now()-start)/1000;
  const payload = new FormData();
  payload.append('file', f);
  submit.textContent = 'Parsing…';
  status('Uploading document…');
  const timer = setInterval(() => status('Processing document · '+duration(elapsed())), 500);
  try {
    const {data} = await api.post('/local-parser', payload, {
      params: workers.hidden ? {} : {workers: Number(workers.value)},
      headers:{'Content-Type':'multipart/form-data'}, timeout:0,
    });
    clearInterval(timer);
    if (owner !== account) return;
    if (typeof data.content !== 'string') throw Error('No readable output. Try a different file.');
    const text = data.content;
    const record = {
      engine:data.engine, format:'Markdown', pages:data.pages,
      max_workers:data.max_workers, worker_limit:data.worker_limit,
      parse_mode:data.parse_mode, bbox_level:data.bbox_level, geometry_words:data.geometry_words,
      geometry_cells:data.geometry_cells, cache_hit:data.cache_hit,
      end_to_end_seconds:elapsed(), worker_seconds:data.seconds, sha256:data.input_sha256,
      characters:text.length-(text.match(/[\uDC00-\uDFFF]/g)?.length || 0), warnings:data.warnings || [],
    };
    $('#engine').textContent = record.engine;
    $('#format').textContent = record.format;
    const info = [record.engine];
    if (record.bbox_level === 'full') {
      const limit = record.worker_limit;
      info.push('Auto', 'Up to '+limit+' worker'+(limit === 1 ? '' : 's'),
        record.geometry_words.toLocaleString()+' words',record.geometry_cells.toLocaleString()+' table cells');
    }
    $('#run-info').textContent = info.join(' · ');
    $('#output-preview').open = record.bbox_level !== 'full';
    $('#pages').textContent = record.pages?.toLocaleString() ?? '—';
    $('#chars').textContent = record.characters.toLocaleString();
    $('#worker').textContent = duration(record.worker_seconds);
    $('#total').textContent = duration(record.end_to_end_seconds);
    $('#preview').textContent = text.slice(0,50000)+(text.length > 50000 ? '\n\nDownload the file for the full output.' : '');
    $('#preview').scrollTop = 0;
    downloads(f, data);
    result.hidden = false;
    submit.textContent = 'Reviewing…';
    status('Document ready. Checking the source…');
    const quality = await reviewSource(f, data, record);
    if (owner !== account) return;
    link(report, JSON.stringify({file:f.name,bytes:f.size,started,...record,quality},null,2), 'eve-document-report.json','application/json');
    const count = record.warnings.length;
    status(count ? 'Document ready with '+count+' warning'+(count === 1 ? '' : 's')+'. See the report for details.' : 'Document ready.');
  } catch (err) {
    if (owner === account) status(documentErrorMessage(err, err.message || 'Could not parse this document. Try again.'), true);
  } finally {
    clearInterval(timer);
    busy = false;
    submit.textContent = 'Parse document';
    await checkSession();
  }
};
