// Shared pieces for locked sections: answer checking, remembering an unlock for the
// browser session, and a simple "answer the question" card.
import { unlockSection, normalize } from './crypto.js';

export const session = {
  get(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } },
};

export function shake(el) {
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
}

export const cycle = (list) => {
  let i = 0;
  return () => list[i++ % list.length];
};

export function makeAttempt(ctx, key, lock, { button, msg, card, wrong, onOpen }) {
  let fails = 0;
  return async (answer) => {
    if (!normalize(answer)) return;
    const label = button.textContent;
    button.disabled = true;
    button.textContent = 'Checking…';
    let entries = null;
    let insecure = false;
    try {
      entries = await unlockSection(lock, answer);
    } catch {
      insecure = true;
      msg.textContent = 'Open this page from the real website link (https) to unlock.';
    }
    button.disabled = false;
    button.textContent = label;
    if (!entries) {
      if (!insecure) {
        fails++;
        msg.textContent = fails >= 3 && lock.hint ? `${wrong()}  Hint: ${lock.hint}` : wrong();
      }
      shake(card);
      return;
    }
    session.set(`unlock:${key}`, answer);
    onOpen(entries, false);
  };
}

export function autoUnlock(key, lock, onOpen) {
  const saved = session.get(`unlock:${key}`);
  if (saved) unlockSection(lock, saved).then((e) => e && onOpen(e, true)).catch(() => {});
}

export function questionCard(ctx, parent, key, lock, { eyebrow = '🔒 Locked', title = '', wrongs = ['Nope 🙃'], onOpen }) {
  const card = document.createElement('div');
  card.className = 'card qlock';
  card.innerHTML = `
    <p class="eyebrow"></p>
    <h3 class="title"></h3>
    <p class="q"></p>
    <form><input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Your answer"><button class="btn">Unlock 🔓</button></form>
    <p class="msg"></p>`;
  card.querySelector('.eyebrow').textContent = eyebrow;
  card.querySelector('.title').textContent = title;
  if (!title) card.querySelector('.title').remove();
  card.querySelector('.q').textContent = lock.question;
  parent.append(card);
  let done = false;
  const finish = (entries, instant) => {
    if (done) return;
    done = true;
    card.classList.add('gone');
    setTimeout(() => card.remove(), instant ? 0 : 900);
    onOpen(entries, instant);
  };
  const form = card.querySelector('form');
  const attempt = makeAttempt(ctx, key, lock, {
    button: form.querySelector('button'),
    msg: card.querySelector('.msg'),
    card,
    wrong: cycle(wrongs),
    onOpen: finish,
  });
  form.onsubmit = (e) => {
    e.preventDefault();
    attempt(form.querySelector('input').value);
  };
  autoUnlock(key, lock, finish);
  return card;
}
