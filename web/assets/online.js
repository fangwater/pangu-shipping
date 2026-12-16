(() => {
  'use strict';
  const status = document.getElementById('requestError');
  const error = (e) => {
    status.textContent = e.message || '数据读取失败';
    status.hidden = false;
  };
  const load = (name) => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'assets/' + name;
    script.onload = resolve;
    script.onerror = () => reject(new Error(name + ' 加载失败'));
    document.body.appendChild(script);
  });
  async function readResponse(response) {
    if (!response.ok) {
      const message = await response.text();
      if (response.headers.get("Content-Type")?.includes("application/json")) throw new Error(JSON.parse(message).error);
      throw new Error(message.includes('<') ? '请求失败（HTTP ' + response.status + '）' : message.trim());
    }
    return response.json();
  }
  async function init() {
    if (location.protocol === 'file:') {
      await load('data.js');
      return load('app.js');
    }
    const state = await readResponse(await fetch('api/state', { cache: 'no-store' }));
    let pending = false;
    state.write = async (path, method, body) => {
      if (pending) throw new Error('正在保存其他记录');
      pending = true;
      status.hidden = true;
      try {
        const reply = await readResponse(await fetch('api/' + path, {
          method, body, headers: { 'X-Shipping-Request': '1', 'X-Shipping-Version': String(state.version) }
        }));
        state.version = reply.version;
        return reply.result;
      } finally {
        pending = false;
      }
    };
    state.error = error;
    window.shipping = state;
    const picker = document.getElementById('dataFile');
    const button = document.getElementById('importData');
    button.hidden = false;
    button.onclick = () => picker.click();
    picker.onchange = async () => {
      const file = picker.files[0];
      picker.value = '';
      if (!file) return;
      if (file.size > 50 * 1024 * 1024) return error(new Error('文件超过 50 MB'));
      if (state.dataset && !confirm('导入将替换当前航运数据，变更的提单需重新复核。确认导入？')) return;
      button.disabled = true;
      try {
        await state.write('import', 'POST', file);
        location.reload();
      } catch (e) {
        error(e);
        button.disabled = false;
      }
    };
    window.HEADWAY = state.dataset || { today: '', shipments: [], issues: [], tracking: [], payments: [] };
    await load('app.js');
  }
  init().catch(error);
})();
