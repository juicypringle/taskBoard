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

// Priority as stacked arrows: three for high, two for medium and one for low.
export function priorityIcon(priority, name) {
  const svg = (tag, attributes, ...children) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    node.append(...children);
    return node;
  };
  const count = { high: 3, medium: 2, low: 1 }[priority];
  const lowest = 11 + (count - 1) * 2.5; // keeps the stack centered
  return svg('svg', { viewBox: '0 0 14 18', class: `priority ${priority}`, role: 'img', 'aria-label': `${name} priority` },
    svg('title', {}, `${name} priority`),
    ...Array.from({ length: count }, (_, i) => svg('path', { d: `M2 ${lowest - i * 5}l5 -4l5 4` })));
}

// Wide enough for the open task to sit beside the list. The same width is in style.css.
const beside = matchMedia('(min-width: 1680px)');

// Shows the scroll bar of whatever is being scrolled, and lets it fade once that stops.
const fading = new WeakMap();
const quiet = new WeakSet();
addEventListener('scroll', ({ target }) => {
  const element = target === document ? document.documentElement : target;
  if (quiet.delete(element)) return;
  element.classList.add('scrolling');
  clearTimeout(fading.get(element));
  fading.set(element, setTimeout(() => element.classList.remove('scrolling'), 900));
}, { passive: true, capture: true });

// Puts something back where it was after a redraw, without showing its scroll bar.
export function restoreScroll(element, place) {
  if (!element) return;
  quiet.add(element);
  element.scrollTo(place);
}

// Beside an open task the list scrolls, and otherwise the page does. Whichever takes over continues from the same
// place, with the open task where it was even if the cards now fit differently.
function keepPlace(change) {
  const main = document.querySelector('main');
  const task = main.querySelector('.open');
  const top = task?.getBoundingClientRect().top;
  const place = scrollY + main.scrollTop; // one of them is always 0
  const go = (y) => { scrollTo({ top: y }); main.scrollTop = y; };
  change();
  go(place);
  if (task) go(scrollY + main.scrollTop + task.getBoundingClientRect().top - top);
}

// Where a task opens: beside the list if there is room, or else in a window over it. It closes with its X
// or with Escape, and the window also by clicking outside it.
// draw(head, body) fills it, and can be called again while it is open. onClose is given the task's id.
export function createTaskWindow(dialog, onClose) {
  const [head, body] = ['.task-head', '.task-body'].map((name) => dialog.querySelector(name));
  let openId = null;
  const close = () => { if (dialog.open) keepPlace(() => dialog.close()); };
  const draw = (headContent, bodyContent) => {
    head.replaceChildren(...headContent.filter(Boolean));
    body.replaceChildren(...bodyContent.filter(Boolean));
  };
  onPressOutside(dialog, close);
  dialog.querySelector('.close').addEventListener('click', close);
  const show = () => (beside.matches ? dialog.show() : dialog.showModal());
  beside.addEventListener('change', () => {
    if (!openId) return;
    keepPlace(() => {
      dialog.close();
      show();
    });
  });
  // The browser does this only for windows. An open menu closes first.
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented || dialog.matches(':modal')) return;
    if (!dialog.querySelector('.popover:popover-open')) close();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return; // it only moved between the two places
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
    // Scrolls only the task, where scrollIntoView() would also move the page behind it.
    scrollTo(element, behavior) {
      body.scrollTo({ top: body.scrollTop + element.getBoundingClientRect().top - body.getBoundingClientRect().top - 12, behavior });
    },
    open(id, render) {
      const last = openId;
      openId = id;
      if (last && last !== id) onClose(last); // beside the list, another task can be open already
      render();
      if (!dialog.open) keepPlace(show);
      body.focus({ preventScroll: true });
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

// Lets the items of a list be put in another order, by dragging or with Alt and the up and down arrows.
// Holding an item, or starting to drag it, lifts it out: a copy (.lifted) follows the pointer anywhere on the
// page, while the item itself (.gap) shows where it would land. Calls back with the items in their new order.
const HOLD = 180; // how long to press before an item lifts, in milliseconds

export function createReorder(list, selector, callback) {
  const items = () => [...list.querySelectorAll(`${selector}:not(.lifted)`)];
  const duration = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 160);
  let drag = null;
  let before = null; // the order when the drag started
  let land = () => {}; // finishes putting down the last item, which takes a moment

  // Where an item belongs, even while it is still sliding there.
  function place(item) {
    const box = list.getBoundingClientRect();
    const left = box.left + item.offsetLeft - list.offsetLeft;
    const top = box.top + item.offsetTop - list.offsetTop;
    return { left, top, right: left + item.offsetWidth, bottom: top + item.offsetHeight };
  }

  // Changes the order, and slides the items that make room.
  function rearrange(apply) {
    const from = new Map(items().map((item) => [item, item.getBoundingClientRect()]));
    apply();
    for (const [item, was] of from) {
      const now = place(item);
      const [x, y] = [was.left - now.left, was.top - now.top];
      item.getAnimations().forEach((animation) => animation.id === 'slide' && animation.cancel());
      if (Math.abs(x) + Math.abs(y) < 1) continue;
      item.animate({ translate: [`${x}px ${y}px`, '0px 0px'] }, { id: 'slide', duration: duration(), easing: 'ease-out' });
    }
  }

  function lift() {
    const { item } = drag;
    const at = place(item);
    const copy = item.cloneNode(true);
    for (const name of ['id', 'href', 'title', 'aria-current']) copy.removeAttribute(name);
    copy.classList.add('lifted');
    copy.setAttribute('aria-hidden', 'true');
    copy.popover = 'manual'; // above everything, and not cut off by the sidebar
    Object.assign(copy.style, { left: `${at.left}px`, top: `${at.top}px`, width: `${item.offsetWidth}px`, height: `${item.offsetHeight}px` });
    list.append(copy);
    copy.showPopover();
    item.classList.add('gap');
    drag.copy = copy;
    drag.at = at;
  }

  function end(keep) {
    if (!drag) return;
    const { item, copy, at, moved, timer } = drag;
    clearTimeout(timer);
    drag = null;
    if (!copy) return;
    land = () => {
      land = () => {};
      copy.remove();
      item.classList.remove('gap');
    };
    if (!moved) return land(); // held and let go in place, which still opens it
    if (!keep) rearrange(() => before.forEach((each) => list.append(each)));
    const to = place(item);
    const landing = land;
    copy.animate({ translate: `${to.left - at.left}px ${to.top - at.top}px`, scale: 1 }, { duration: duration(), easing: 'ease-out', fill: 'forwards' })
      .onfinish = () => { if (land === landing) land(); };
    // Letting go of a link would also follow it.
    const ignore = (event) => { event.preventDefault(); event.stopPropagation(); };
    addEventListener('click', ignore, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', ignore, { capture: true }));
    if (keep && items().some((each, i) => each !== before[i])) callback(items());
  }

  list.addEventListener('dragstart', (event) => event.preventDefault()); // the browser's own way of dragging links
  list.addEventListener('pointerdown', (event) => {
    const item = event.target.closest(selector);
    if (!item || event.button !== 0 || event.pointerType === 'touch') return;
    land();
    before = items();
    drag = { item, x: event.clientX, y: event.clientY, moved: false, timer: setTimeout(lift, HOLD) };
  });
  addEventListener('pointermove', (event) => {
    if (!drag) return;
    if (!event.buttons) return end(false); // let go outside the window
    const { clientX: x, clientY: y } = event;
    if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 5) return; // still a click
    if (!drag.moved) {
      clearTimeout(drag.timer);
      if (!drag.copy) lift();
      drag.moved = true;
      list.setPointerCapture(event.pointerId); // so nothing it passes over lights up
    }
    drag.copy.style.translate = `${x - drag.x}px ${y - drag.y}px`;

    // It lands beside whichever item is nearest, however far away the pointer is.
    const { item } = drag;
    const all = items();
    const away = (at) => Math.hypot(Math.max(at.left - x, 0, x - at.right), Math.max(at.top - y, 0, y - at.bottom));
    const over = all.reduce((nearest, each) => (away(place(each)) < away(place(nearest)) ? each : nearest));
    if (over === item) return;
    // Only past its middle, so two items of different sizes don't keep swapping.
    const at = place(over);
    const past = Math.abs(place(item).top - at.top) > 2 ? y - (at.top + at.bottom) / 2 : x - (at.left + at.right) / 2;
    const forward = all.indexOf(over) > all.indexOf(item);
    if (forward && past > 0) rearrange(() => over.after(item));
    else if (!forward && past < 0) rearrange(() => over.before(item));
  });
  addEventListener('pointerup', () => end(true));
  addEventListener('pointercancel', () => end(false));
  addEventListener('keydown', (event) => event.key === 'Escape' && end(false));

  list.addEventListener('keydown', (event) => {
    const item = event.target.closest(selector);
    const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!item || !step || !event.altKey || drag) return;
    event.preventDefault();
    const other = items()[items().indexOf(item) + step];
    if (!other) return;
    rearrange(() => (step > 0 ? other.after(item) : other.before(item)));
    item.focus();
    callback(items());
  });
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
    popover.replaceChildren(...[...select.options].filter((option) => !option.hidden).map((option) => h('button', {
      type: 'button',
      role: 'option',
      'aria-selected': String(option.selected),
      title: option.title,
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
