// Formatted descriptions and comments: turning saved or pasted HTML into safe elements, and the editor.

const TAGS = {
  B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', S: 's', STRIKE: 's', DEL: 's',
  P: 'p', DIV: 'p', H1: 'p', H2: 'p', H3: 'p', H4: 'p', H5: 'p', H6: 'p', BLOCKQUOTE: 'p', PRE: 'p', TR: 'p',
  UL: 'ul', OL: 'ol', LI: 'li', BR: 'br', A: 'a',
};
const DROPPED = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'HEAD', 'TITLE', 'IFRAME', 'OBJECT', 'SVG', 'MATH', 'TEXTAREA', 'SELECT']);
const isBlock = (node) => ['P', 'UL', 'OL', 'LI'].includes(node.nodeName);

function webLink(value) {
  const url = URL.canParse(value) ? new URL(value) : null;
  return url && /^https?:$/.test(url.protocol) ? url.href : null;
}

// Copies only allowed tags into new elements, without attributes other than a checked link
// address, so nothing else in the source can reach the page.
function copy(source) {
  const out = [];
  for (const node of source.childNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      // Editors add non-breaking spaces while typing, which would stop lines from wrapping.
      if (node.data) out.push(document.createTextNode(node.data.replaceAll('\u00a0', ' ')));
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || DROPPED.has(node.nodeName.toUpperCase())) continue;

    let tag = TAGS[node.nodeName];
    // Read as text, because the page's security policy leaves node.style empty.
    const style = node.getAttribute('style') ?? '';
    if (node.nodeName === 'SPAN') { // how Google Docs marks bold and italic text
      if (/font-weight:\s*(bold|[6-9]00)/i.test(style)) tag = 'b';
      else if (/font-style:\s*italic/i.test(style)) tag = 'i';
    }
    const children = copy(node);
    const href = tag === 'a' ? webLink(node.getAttribute('href') ?? '') : null;
    if (tag === 'a' && !href) tag = null;
    if (tag === 'b' && /font-weight:\s*(normal|400)/i.test(style)) tag = null; // how Google Docs wraps a copy
    // Text formatting and paragraphs hold text only, so anything wrapped around blocks is dropped.
    if (tag && !['ul', 'ol', 'li'].includes(tag) && children.some(isBlock)) tag = null;
    if (!tag) {
      out.push(...children);
      continue;
    }
    const element = document.createElement(tag);
    if (href) element.setAttribute('href', href);
    if (tag === 'ul' || tag === 'ol') element.append(...listItems(children));
    else if (tag === 'li') element.append(...withoutParagraphs(children));
    else if (tag !== 'br') element.append(...children);
    out.push(element);
  }
  return out;
}

function listItems(children) {
  const items = [];
  for (const child of children) {
    if (child.nodeName === 'LI') items.push(child);
    else if (child.textContent.trim()) {
      // A list placed directly inside a list belongs to the item before it.
      if (!items.length || !isBlock(child)) items.push(document.createElement('li'));
      items.at(-1).append(child);
    }
  }
  return items;
}

const withoutParagraphs = (children) => children.flatMap((child, i) => (child.nodeName !== 'P' ? [child]
  : [...(i && children[i - 1].nodeName === 'P' ? [document.createElement('br')] : []), ...child.childNodes]));

// Returns a fragment of paragraphs and lists.
function clean(source) {
  const fragment = document.createDocumentFragment();
  let paragraph = null;
  for (const node of copy(source)) {
    if (node.nodeName === 'LI') {
      const list = document.createElement('ul');
      list.append(node);
      fragment.append(list);
      paragraph = null;
    } else if (isBlock(node)) {
      fragment.append(node);
      paragraph = null;
    } else if (paragraph || node.nodeName === 'BR' || node.textContent.trim()) {
      if (!paragraph) fragment.append(paragraph = document.createElement('p'));
      paragraph.append(node);
    }
  }
  const blank = (node) => node && !node.textContent.trim();
  while (blank(fragment.lastChild)) fragment.lastChild.remove();
  while (blank(fragment.firstChild)) fragment.firstChild.remove();
  return fragment;
}

// The document made here is inert: it runs no scripts and loads no images.
const parse = (html) => new DOMParser().parseFromString(html, 'text/html').body;

function toHtml(fragment) {
  const holder = document.createElement('div');
  holder.append(fragment);
  return holder.innerHTML;
}

// For showing a saved description.
export function richText(html) {
  const fragment = clean(parse(html));
  for (const link of fragment.querySelectorAll('a')) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.title = link.href;
  }
  return fragment;
}

/* ---------- editor ---------- */

const toolbars = new WeakMap(); // each editor's box, and how to update its buttons
document.execCommand('defaultParagraphSeparator', false, 'p');
document.addEventListener('selectionchange', () => {
  const node = getSelection().anchorNode;
  toolbars.get((node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement)?.closest('.editor-box'))?.();
});

// Builds an editor. The label is read out, and shown while the editor is empty if asked.
export function createEditor({ label, placeholder = '' }) {
  const element = document.getElementById('editor').content.firstElementChild.cloneNode(true);
  const [box, toolbar, linkButton, linkRow, linkInput, linkApply] =
    ['.editor-box', '.toolbar', '.link-open', '.link-row', '.link-input', '.link-apply'].map((name) => element.querySelector(name));
  let range = null; // the selection, kept while the link address is being typed
  box.setAttribute('aria-label', label);
  box.dataset.placeholder = placeholder;

  const selection = () => {
    const current = getSelection();
    return current.rangeCount && box.contains(current.getRangeAt(0).commonAncestorContainer) ? current.getRangeAt(0) : null;
  };
  const currentLink = () => {
    const node = range?.startContainer;
    return (node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement)?.closest('.rich a') ?? null;
  };
  const select = (target) => {
    box.focus();
    getSelection().removeAllRanges();
    getSelection().addRange(target);
  };

  function showState() {
    if (!selection()) return;
    for (const button of toolbar.querySelectorAll('[data-command]')) {
      button.setAttribute('aria-pressed', String(document.queryCommandState(button.dataset.command)));
    }
  }

  function closeLink() {
    linkRow.hidden = true;
    linkButton.setAttribute('aria-expanded', 'false');
    linkInput.value = '';
    linkInput.setCustomValidity('');
  }

  function openLink() {
    range = selection()?.cloneRange() ?? null;
    linkRow.hidden = false;
    linkButton.setAttribute('aria-expanded', 'true');
    linkInput.value = currentLink()?.getAttribute('href') ?? '';
    linkInput.focus();
    linkInput.select();
  }

  // An empty address removes the link. With nothing selected, the address itself is added.
  function applyLink() {
    const typed = linkInput.value.trim();
    const href = typed && webLink(/^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(typed) ? `https://${typed}` : typed);
    if (typed && !href) {
      linkInput.setCustomValidity('Use a full link starting with https://');
      linkInput.reportValidity();
      return;
    }
    const link = currentLink();
    if (!range) {
      range = document.createRange();
      range.selectNodeContents(box);
      range.collapse(false);
    }
    if (link) range.selectNodeContents(link);
    select(range);
    if (!href) document.execCommand('unlink');
    else if (!range.collapsed) document.execCommand('createLink', false, href);
    else {
      const added = document.createElement('a');
      added.setAttribute('href', href);
      added.textContent = href;
      document.execCommand('insertHTML', false, `${added.outerHTML}&nbsp;`);
    }
    closeLink();
  }

  // Keeps the text selected while a toolbar button is pressed.
  toolbar.addEventListener('mousedown', (event) => event.preventDefault());
  toolbar.addEventListener('click', (event) => {
    const command = event.target.closest('[data-command]')?.dataset.command;
    if (!command) return;
    if (!selection()) box.focus();
    document.execCommand(command);
    showState();
  });
  linkButton.addEventListener('click', () => (linkRow.hidden ? openLink() : closeLink()));
  linkApply.addEventListener('click', applyLink);
  linkInput.addEventListener('input', () => linkInput.setCustomValidity(''));
  linkInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault(); // neither submits nor closes the whole form
    event.stopPropagation();
    if (event.key === 'Enter') return applyLink();
    closeLink();
    if (range) select(range);
    else box.focus();
  });
  toolbars.set(box, showState);
  // Browsers leave an empty line behind, so the box can look empty without being so.
  const showEmpty = () => box.classList.toggle('blank', !box.textContent && !box.querySelector('li'));
  box.addEventListener('input', showEmpty);
  showEmpty();

  box.addEventListener('paste', (event) => {
    event.preventDefault();
    const html = event.clipboardData.getData('text/html');
    const fragment = html && clean(parse(html));
    if (!fragment || !fragment.childNodes.length) {
      document.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
      return;
    }
    // A single line goes into the current line instead of starting a new paragraph.
    const only = fragment.childNodes.length === 1 && fragment.firstChild.nodeName === 'P';
    document.execCommand('insertHTML', false, only ? fragment.firstChild.innerHTML : toHtml(fragment));
  });
  // Dropped text or files would skip the cleaning above.
  box.addEventListener('drop', (event) => event.preventDefault());

  return {
    element,
    box,
    linkInput,
    isEmpty: () => !box.textContent.trim(),
    html: () => toHtml(clean(box)),
    text: () => box.innerText.replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim(),
    // Older descriptions are plain text, one paragraph per line.
    set({ html = '', text = '' } = {}) {
      closeLink();
      if (html) box.replaceChildren(clean(parse(html)));
      else box.replaceChildren(...(text ? text.split('\n') : []).map((line) => {
        const paragraph = document.createElement('p');
        paragraph.append(line || document.createElement('br'));
        return paragraph;
      }));
      showEmpty();
    },
  };
}
