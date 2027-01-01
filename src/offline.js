const status = document.getElementById('offline');
function show(text) {
  if (!status) return;
  status.hidden = false;
  status.textContent = text;
}

async function prepare() {
  if (!('serviceWorker' in navigator)) {
    show('离线功能需要 HTTPS 或本机 localhost 以及支持离线缓存的浏览器');
    return;
  }
  show('正在准备离线资源，首次约 35 MB…');
  const registration = await navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'});
  const installing = registration.installing;
  if (!registration.active && installing) {
    await new Promise((resolve,reject) => {
      const check = () => {
        if (installing.state === 'redundant') reject();
        if (installing.state === 'activated') resolve();
      };
      installing.addEventListener('statechange',check);
      check();
    });
  }
  const { active } = await navigator.serviceWorker.ready;
  const channel = new MessageChannel();
  const complete = await new Promise(resolve => {
    channel.port1.onmessage = event => resolve(event.data);
    active.postMessage('check-offline',[channel.port2]);
  });
  channel.port1.close();
  if (!complete) throw new Error('Incomplete offline cache');
  show('✓ 离线已就绪');
  const updated = () => {
    if (registration.waiting) show('✓ 离线已就绪 · 关闭所有窗口后重新打开即可更新');
  };
  installing?.addEventListener('statechange',updated);
  updated();
}

if (import.meta.env.PROD) {
  const run = () => prepare().catch(()=>show('离线资源未就绪，请检查网络和存储空间后刷新'));
  run();
  window.addEventListener('online',run);
}
