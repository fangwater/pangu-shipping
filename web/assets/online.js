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
    const state = await readResponse(await fetch('api/state', { cache: 'no-store' }));
    let pending = false;
    state.write = async (path, method, body) => {
      if (state.canWrite !== true) throw new Error('无航运写入权限');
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
    await load('app.js');
  }
  init().catch(error);
})();
