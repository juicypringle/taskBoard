// Shared controls: building elements, task windows, popovers, dropdowns and suggestions.

// Builds an element. Children are added as text or nodes, never as HTML.
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) { if (value) node.addEventListener(key.slice(2), value); }
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.filter((child) => child != null && child !== ''));
  return node;
}

// Calls back when someone clicks outside an open dialog. The press has to start outside too, so selecting
// text and letting go outside doesn't count, and neither does closing an open menu or dropdown.
export function onPressOutside(dialog, callback) {
  let pressed = false;
  const isOutside = ({ target, clientX, clientY }) => {
    const box = dialog.getBoundingClientRect();
    return target === dialog && (clientX < box.left || clientX > box.right || clientY < box.top || clientY > box.bottom);
  };
  dialog.addEventListener('pointerdown', (event) => {
    pressed = isOutside(event) && !dialog.querySelector('.popover:popover-open');
  });
  dialog.addEventListener('click', (event) => { if (pressed && isOutside(event)) callback(); });
}

// The window a task opens in. It closes with its X, with Escape, or by clicking outside it.
// draw(head, body) fills it, and can be called again while it is open. onClose is given the task's id.
export function createTaskWindow(dialog, onClose) {
  const [head, body] = ['.task-head', '.task-body'].map((name) => dialog.querySelector(name));
  let openId = null;
  const close = () => dialog.close();
  const draw = (headContent, bodyContent) => {
    head.replaceChildren(...headContent.filter(Boolean));
    body.replaceChildren(...bodyContent.filter(Boolean));
  };
  onPressOutside(dialog, close);
  dialog.querySelector('.close').addEventListener('click', close);
  dialog.addEventListener('close', () => {
    const id = openId;
    openId = null;
    draw([], []);
    onClose(id);
  });
  return {
    dialog,
    body,
    close,
    draw,
    id: () => openId,
    open(id, render) {
      openId = id;
      render();
      dialog.showModal();
      body.scrollTop = 0;
    },
  };
}

// A popover shared by many buttons. It sits outside the list, so live updates don't close it.
// Each button has a key, which is also how focus finds it again after an update.
export function createPopover(element) {
  let openKey = null;
  let openedAt = null;
  const button = () => openKey && document.querySelector(`[data-focus="${CSS.escape(openKey)}"]`);
  const close = () => openKey && element.hidePopover();

  function open(key, from, fill) {
    fill();
    // Nothing outside an open dialog can be clicked, so it moves into the dialog its button is in.
    const dialog = from.closest('dialog');
    if (element.closest('dialog') !== dialog) (dialog ?? document.body).append(element);
    element.showPopover();
    openKey = key;
    from.setAttribute('aria-expanded', 'true');
    openedAt = from.getBoundingClientRect();
    const below = openedAt.bottom + 6;
    const fits = below + element.offsetHeight <= innerHeight - 8;
    element.style.top = `${fits ? below : openedAt.top - 6 - element.offsetHeight}px`;
    // Lines up with whichever side of its button has more room next to it.
    const left = openedAt.left < innerWidth / 2 ? openedAt.left : openedAt.right - element.offsetWidth;
    element.style.left = `${Math.min(Math.max(8, left), innerWidth - element.offsetWidth - 8)}px`;
    (element.querySelector('[aria-selected="true"]') ?? element.firstChild).focus({ preventScroll: true });
  }

  element.addEventListener('toggle', (event) => {
    if (event.newState !== 'closed') return;
    button()?.setAttribute('aria-expanded', 'false');
    openKey = null;
  });
  element.addEventListener('keydown', (event) => {
    const items = [...element.children];
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    const target = step ? items.at((items.indexOf(document.activeElement) + step) % items.length)
      : event.key === 'Home' ? items[0]
      : event.key === 'End' ? items.at(-1)
      // A letter jumps to the next item that starts with it.
      : /^\S$/.test(event.key) && !event.metaKey && !event.ctrlKey ? [...items.slice(items.indexOf(document.activeElement) + 1), ...items]
        .find((item) => item.textContent.toLowerCase().startsWith(event.key.toLowerCase()))
      : null;
    if (!target) return;
    event.preventDefault();
    target.focus();
  });
  // It stays where it was opened, so close it once its button has moved away.
  addEventListener('scroll', () => {
    const at = button()?.getBoundingClientRect();
    if (openKey && (!at || Math.abs(at.top - openedAt.top) > 2)) close();
  }, { passive: true, capture: true });
  addEventListener('resize', close);

  return {
    key: () => openKey,
    close,
    toggleButton(key, props, fill) {
      let wasOpen = false;
      return h('button', {
        type: 'button',
        'aria-haspopup': 'menu',
        'aria-expanded': String(openKey === key),
        'data-focus': key,
        // Pressing the button already closes an open popover, so remember not to open it again.
        onpointerdown: () => { wasOpen = openKey === key; },
        onclick: (event) => {
          if (!wasOpen) open(key, event.currentTarget, fill);
          wasOpen = false;
        },
        ...props,
      });
    },
  };
}

// Puts a dropdown in the page's own style in place of a <select>. The select stays, hidden, and
// keeps the value, so other code reads, sets and resets it and hears its change events as usual.
// With labelInside, the label is shown in the button, like "Sort By: Priority".
export function createSelect(select, { labelInside = false } = {}) {
  const popover = h('div', { className: 'popover options', popover: 'auto', role: 'listbox' });
  const { toggleButton, close } = createPopover(popover);
  const label = document.querySelector(`label[for="${select.id}"]`);
  label.id ||= `${select.id}-label`;
  popover.setAttribute('aria-labelledby', label.id);

  const button = toggleButton(`${select.id}-button`, {
    id: `${select.id}-button`,
    className: 'select',
    'aria-haspopup': 'listbox',
    ...(!labelInside && { 'aria-labelledby': `${label.id} ${select.id}-button` }),
    onkeydown: (event) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      button.click();
    },
  }, () => {
    popover.style.minWidth = `${button.offsetWidth}px`;
    popover.replaceChildren(...[...select.options].map((option) => h('button', {
      type: 'button',
      role: 'option',
      'aria-selected': String(option.selected),
      onclick: () => {
        close();
        button.focus();
        if (option.selected) return;
        select.value = option.value;
        select.dispatchEvent(new Event('change', { bubbles: true }));
      },
    }, option.text)));
  });
  // A label inside the button is already part of its name, and pointing at it would hide the choice.
  if (labelInside) label.removeAttribute('for');
  else label.htmlFor = button.id;

  label.hidden = labelInside;

  const show = () => {
    const chosen = select.selectedOptions[0]?.text ?? '';
    button.replaceChildren(...(labelInside ? [h('span', {}, `${label.textContent}: `), chosen] : [chosen]));
  };
  const { get, set } = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
  Object.defineProperty(select, 'value', { get, set(value) { set.call(this, value); show(); } });
  select.form?.addEventListener('reset', () => setTimeout(show));
  select.hidden = true;
  select.after(button, popover);
  show();
}

// Offers matching suggestions under a text box while typing. Anything else can still be typed.
export function createSuggestions(input, suggestions) {
  const popover = h('div', { className: 'popover options', popover: 'manual', role: 'listbox', id: `${input.id}-options`, 'aria-label': 'Suggestions' });
  let active = -1;
  input.after(popover);
  for (const [name, value] of Object.entries({ role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': popover.id })) {
    input.setAttribute(name, value);
  }

  const isOpen = () => popover.matches(':popover-open');
  function close() {
    if (isOpen()) popover.hidePopover();
    active = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }
  function pick(value) {
    input.value = value;
    close();
  }
  function highlight(index) {
    active = index;
    [...popover.children].forEach((item, i) => item.setAttribute('aria-selected', String(i === active)));
    const item = popover.children[active];
    item?.scrollIntoView({ block: 'nearest' });
    if (item) input.setAttribute('aria-activedescendant', item.id);
  }
  function open() {
    const typed = input.value.toLowerCase();
    const matches = suggestions().filter((value) => value.toLowerCase().includes(typed) && value.toLowerCase() !== typed);
    if (!matches.length) return close();
    popover.replaceChildren(...matches.map((value, i) => h('div', {
      role: 'option',
      id: `${input.id}-option-${i}`,
      'aria-selected': 'false',
      onpointerdown: (event) => event.preventDefault(), // keeps the cursor in the text box
      onclick: () => pick(value),
    }, value)));
    active = -1;
    if (!isOpen()) popover.showPopover();
    input.setAttribute('aria-expanded', 'true');
    const at = input.getBoundingClientRect();
    popover.style.minWidth = `${at.width}px`;
    popover.style.left = `${Math.min(at.left, innerWidth - popover.offsetWidth - 8)}px`;
    const below = at.bottom + 6;
    popover.style.top = `${below + popover.offsetHeight <= innerHeight - 8 ? below : at.top - 6 - popover.offsetHeight}px`;
  }

  input.addEventListener('input', open);
  input.addEventListener('click', open);
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (event) => {
    const count = popover.children.length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen()) return open();
      highlight(event.key === 'ArrowDown' ? (active + 1) % count : (active <= 0 ? count : active) - 1);
    } else if (isOpen() && (event.key === 'Escape' || (event.key === 'Enter' && active >= 0))) {
      event.preventDefault(); // neither closes nor submits the form
      event.stopPropagation();
      if (event.key === 'Enter') pick(popover.children[active].textContent);
      else close();
    }
  });
  addEventListener('scroll', (event) => event.target !== popover && close(), { passive: true, capture: true });
  addEventListener('resize', close);
}
