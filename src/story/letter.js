import { themes, DEFAULT_THEME } from './scroll.js';
const defaults = { to: '亲爱的你', body: '今年的第一场雪，\n我让小雪人带给你了。\n\n愿你往后的每一天，\n都有不期而遇的惊喜。', from: '雪人邮局' };
const key = 'winter-letter-v1';

export function parseLetter(raw) {
  const value = JSON.parse(raw);
  for (const [field, limit] of Object.entries({ to: 24, body: 360, from: 24 })) {
    if (typeof value?.[field] !== 'string' || value[field].length > limit) throw Error('信件格式错误');
  }
  if (!value.body.trim()) throw Error('请填写正文');
  const letter = { to:value.to, body:value.body, from:value.from };
  if (/^[1-5]$/.test(String(value.theme))) letter.theme=Number(value.theme);
  return letter;
}

export function mailbox(notify,changed) {
  const get = id => document.getElementById(id);
  const form = get('compose');
  const writer = get('writer');
  const manual = get('manual');
  themes.forEach(([name],i)=>form.elements.theme.add(new Option(name,i+1)));
  let letter = defaults;
  if (location.hash.startsWith('#letter=')) {
    try { letter = parseLetter(decodeURIComponent(location.hash.slice(8))); }
    catch { notify('来信链接不完整，当前为示例信件。'); }
  } else {
    try { letter = parseLetter(localStorage.getItem(key)); } catch { /* optional local draft */ }
  }

  get('edit').onclick = () => {
    form.elements.theme.value=letter.theme ?? DEFAULT_THEME;
    for (const name in letter) form.elements[name].value = letter[name];
    manual.hidden = true;
    form.querySelector('output').textContent = '';
    writer.showModal();
  };
  get('cancel').onclick = () => writer.close();
  form.oninput = () => { manual.hidden = true; form.querySelector('output').textContent = ''; };
  form.onsubmit = async event => {
    event.preventDefault();
    const output = form.querySelector('output');
    let next;
    try { next = parseLetter(JSON.stringify(Object.fromEntries(new FormData(form)))); }
    catch (error) { output.textContent = error.message; return; }
    const raw = JSON.stringify(next);
    if (event.submitter?.value === 'copy') {
      const url = new URL(location.href);
      url.searchParams.delete('sample');
      url.hash = 'letter=' + encodeURIComponent(raw);
      try {
        await navigator.clipboard.writeText(url.href);
        output.textContent = '链接已复制。';
      } catch {
        manual.value = url.href;
        manual.hidden = false;
        manual.select();
        output.textContent = '请手动复制上面的链接。';
      }
      return;
    }
    letter = next;
    changed(letter);
    if (location.hash.startsWith('#letter=')) history.replaceState(null, '', location.pathname + location.search);
    try { localStorage.setItem(key, raw); notify('来信已保存'); }
    catch { notify('本机存储不可用，仅本次生效'); }
    writer.close();
  };
  return {
    get value(){ return letter; },
    choose(number) {
      get('edit').click();
      form.elements.theme.value=number;
    }
  };
}
