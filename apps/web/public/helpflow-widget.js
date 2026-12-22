(() => {
  const script = document.currentScript;
  const organization = script?.dataset.organization?.trim();
  const api = script?.dataset.api?.replace(/\/$/, '');
  if (!organization || !api || !/^https?:\/\//i.test(api)) return;
  const storageKey = `helpflow-widget:${organization}`;
  const saved = (() => {
    try {
      return JSON.parse(sessionStorage.getItem(storageKey) || '{}');
    } catch {
      return {};
    }
  })();
  const host = document.createElement('div');
  host.setAttribute('data-helpflow-widget', organization);
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = `
    :host{all:initial;font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#152033}
    .launcher{position:fixed;right:24px;bottom:24px;z-index:2147483000;border:0;border-radius:999px;background:#5739b7;color:white;padding:14px 20px;font-size:15px;font-weight:650;box-shadow:0 8px 28px #17203335;cursor:pointer}
    .panel{position:fixed;right:24px;bottom:84px;z-index:2147483000;width:min(360px,calc(100vw - 32px));height:min(520px,calc(100vh - 120px));display:none;flex-direction:column;background:white;border:1px solid #dce2ed;border-radius:18px;box-shadow:0 14px 44px #17203335;overflow:hidden}
    .panel[open]{display:flex}.head{background:#24203b;color:white;padding:16px;display:flex;align-items:center;justify-content:space-between}.head strong{font-size:16px}.close{color:white;background:transparent;border:0;font-size:24px;cursor:pointer}.body{padding:14px;overflow:auto;flex:1}.form{display:grid;gap:10px}.form input,.form textarea{box-sizing:border-box;width:100%;border:1px solid #cbd3e0;border-radius:9px;padding:10px;font:inherit}.form textarea{resize:vertical;min-height:90px}.send{border:0;border-radius:9px;background:#5739b7;color:white;padding:11px;font:inherit;font-weight:650;cursor:pointer}.send:disabled{opacity:.55}.status{min-height:20px;color:#596579;font-size:13px}.messages{display:grid;gap:8px}.message{background:#f2f4f8;border-radius:12px;padding:9px 11px;white-space:pre-wrap;overflow-wrap:anywhere}.message.mine{background:#eee9ff;margin-left:26px}.message.staff{margin-right:26px}.ticket{width:100%;text-align:left;border:1px solid #dce2ed;border-radius:10px;background:white;padding:10px;margin:0 0 8px;cursor:pointer}.back{border:0;background:transparent;color:#5739b7;padding:0 0 10px;cursor:pointer}.powered{font-size:11px;color:#697487;text-align:center;padding:5px}
    @media(max-width:480px){.launcher{right:14px;bottom:14px}.panel{right:8px;bottom:70px;width:calc(100vw - 16px);height:min(560px,calc(100vh - 88px))}}
    @media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}
  `;
  const button = document.createElement('button');
  button.className = 'launcher';
  button.type = 'button';
  button.textContent = 'Chat with us';
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-label', 'Open HelpFlow chat');
  const panel = document.createElement('section');
  panel.className = 'panel';
  panel.setAttribute('aria-label', 'HelpFlow website chat');
  panel.setAttribute('aria-live', 'polite');
  panel.innerHTML =
    '<header class="head"><strong>How can we help?</strong><button class="close" type="button" aria-label="Close chat">×</button></header><div class="body"><p class="status" role="status">Connecting…</p><div class="content"></div></div><div class="powered">Secure chat by HelpFlow</div>';
  shadow.append(style, button, panel);
  document.body.append(host);
  const body = panel.querySelector('.body');
  const content = panel.querySelector('.content');
  const status = panel.querySelector('.status');
  const state = {
    token: saved.token || '',
    expiresAt: saved.expiresAt || 0,
    anonymousId: saved.anonymousId || '',
    organizationId: saved.organizationId || '',
    ticketId: '',
    socket: null,
    timer: 0,
  };

  function persist() {
    sessionStorage.setItem(
      storageKey,
      JSON.stringify({
        token: state.token,
        expiresAt: state.expiresAt,
        anonymousId: state.anonymousId,
        organizationId: state.organizationId,
      }),
    );
  }
  function authHeaders() {
    return { authorization: `Bearer ${state.token}`, 'content-type': 'application/json' };
  }
  async function request(path, options = {}) {
    const response = await fetch(`${api}/api/v1/widget/${path}`, {
      ...options,
      headers: { ...authHeaders(), ...options.headers },
    });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(value.message || 'Chat service is unavailable.');
    return value;
  }
  async function ensureSession() {
    if (state.token && state.expiresAt > Date.now()) {
      loadSocket();
      return;
    }
    const response = await fetch(
      `${api}/api/v1/widget/${encodeURIComponent(organization)}/session`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ anonymousId: state.anonymousId || undefined }),
      },
    );
    const value = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(value.message || 'This website is not enabled for chat.');
    state.token = value.token;
    state.anonymousId = value.anonymousId;
    state.expiresAt = Date.now() + value.expiresIn * 1000;
    state.organizationId = value.organizationId;
    persist();
    loadSocket();
  }
  function loadSocket() {
    if (window.io) return connectSocket();
    const socketScript = document.createElement('script');
    socketScript.src = `${api}/socket.io/socket.io.js`;
    socketScript.async = true;
    socketScript.onload = connectSocket;
    socketScript.onerror = () => {
      status.textContent = 'Chat is connected with periodic updates.';
    };
    document.head.append(socketScript);
  }
  function connectSocket() {
    if (!window.io || state.socket) return;
    state.socket = window.io(api, {
      transports: ['websocket'],
      reconnection: true,
      auth: { token: state.token },
    });
    state.socket.on('connect', () => {
      if (state.ticketId)
        state.socket.emit('ticket:join', {
          organizationId: state.organizationId,
          ticketId: state.ticketId,
        });
      status.textContent = 'Connected';
    });
    state.socket.on('disconnect', () => {
      status.textContent = 'Reconnecting…';
    });
    state.socket.on('ticket:reply-created', () => {
      if (state.ticketId) void loadReplies();
    });
  }
  function showError(error) {
    status.textContent = error instanceof Error ? error.message : 'Chat service is unavailable.';
  }
  function messageNode(reply) {
    const item = document.createElement('div');
    item.className = `message ${reply.isCustomerMessage ? 'mine' : 'staff'}`;
    item.textContent = reply.body;
    return item;
  }
  async function loadReplies() {
    const result = await request(`session/tickets/${state.ticketId}/replies`);
    let messages = content.querySelector('[data-messages]');
    if (!messages) {
      messages = document.createElement('div');
      messages.className = 'messages';
      messages.dataset.messages = 'true';
      content.append(messages);
    }
    messages.replaceChildren();
    for (const reply of result.replies) messages.append(messageNode(reply));
    body.scrollTop = body.scrollHeight;
  }
  function renderNewConversation() {
    content.replaceChildren();
    const form = document.createElement('form');
    form.className = 'form';
    form.innerHTML =
      '<label>Subject<input name="title" maxlength="180" required></label><label>Message<textarea name="message" maxlength="8000" required></textarea></label><button class="send" type="submit">Start conversation</button>';
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const submit = form.querySelector('button');
      submit.disabled = true;
      try {
        const values = new FormData(form);
        const result = await request('session/tickets', {
          method: 'POST',
          body: JSON.stringify({ title: values.get('title'), message: values.get('message') }),
        });
        state.ticketId = result.ticketId;
        state.organizationId = result.organizationId;
        if (state.socket?.connected)
          state.socket.emit('ticket:join', {
            organizationId: state.organizationId,
            ticketId: state.ticketId,
          });
        await renderConversation();
      } catch (error) {
        showError(error);
        submit.disabled = false;
      }
    });
    content.append(form);
  }
  async function renderConversation() {
    content.replaceChildren();
    const back = document.createElement('button');
    back.className = 'back';
    back.type = 'button';
    back.textContent = '← All conversations';
    back.addEventListener('click', () => void renderTickets());
    content.append(back);
    const messages = document.createElement('div');
    messages.className = 'messages';
    messages.dataset.messages = 'true';
    content.append(messages);
    await loadReplies();
    const form = document.createElement('form');
    form.className = 'form';
    form.innerHTML =
      '<label>Reply<textarea name="message" maxlength="8000" required></textarea></label><button class="send" type="submit">Send message</button>';
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const submit = form.querySelector('button');
      submit.disabled = true;
      try {
        const values = new FormData(form);
        await request(`session/tickets/${state.ticketId}/replies`, {
          method: 'POST',
          body: JSON.stringify({ message: values.get('message') }),
        });
        form.reset();
        await loadReplies();
      } catch (error) {
        showError(error);
      } finally {
        submit.disabled = false;
      }
    });
    content.append(form);
  }
  async function renderTickets() {
    content.replaceChildren();
    try {
      const result = await request('session/tickets');
      for (const ticket of result.tickets) {
        const item = document.createElement('button');
        item.className = 'ticket';
        item.type = 'button';
        item.textContent = `${ticket.title} · ${ticket.status.toLowerCase()}`;
        item.addEventListener('click', async () => {
          state.ticketId = ticket.id;
          state.organizationId = result.organizationId;
          if (state.socket?.connected)
            state.socket.emit('ticket:join', {
              organizationId: state.organizationId,
              ticketId: state.ticketId,
            });
          await renderConversation();
        });
        content.append(item);
      }
      const start = document.createElement('button');
      start.className = 'send';
      start.type = 'button';
      start.textContent = 'Start a conversation';
      start.addEventListener('click', renderNewConversation);
      content.append(start);
      status.textContent = result.tickets.length
        ? 'Choose a conversation or start a new one.'
        : 'Start a conversation and our team will reply here.';
    } catch (error) {
      showError(error);
    }
  }
  async function open() {
    panel.setAttribute('open', '');
    button.setAttribute('aria-expanded', 'true');
    status.textContent = 'Connecting…';
    try {
      await ensureSession();
      await renderTickets();
      state.timer = window.setInterval(() => {
        if (state.ticketId) void loadReplies().catch(showError);
      }, 8000);
      panel.querySelector('textarea,input')?.focus();
    } catch (error) {
      showError(error);
    }
  }
  function close() {
    panel.removeAttribute('open');
    button.setAttribute('aria-expanded', 'false');
    if (state.timer) window.clearInterval(state.timer);
    state.timer = 0;
  }
  button.addEventListener('click', () => (panel.hasAttribute('open') ? close() : void open()));
  panel.querySelector('.close').addEventListener('click', close);
})();
