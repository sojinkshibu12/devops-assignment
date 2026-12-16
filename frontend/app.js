const productsGrid = document.querySelector('#products');
const catalogState = document.querySelector('#catalog-state');
const searchForm = document.querySelector('#search-form');
const search = document.querySelector('#product-search');
const sort = document.querySelector('#sort');
const cartDialog = document.querySelector('#cart-dialog');
const productDialog = document.querySelector('#product-dialog');
const cartBody = document.querySelector('#cart-body');
const cartTitle = document.querySelector('#cart-title');
const toast = document.querySelector('#toast');
const savedButton = document.querySelector('[data-saved]');
const cartButton = document.querySelector('[data-cart]');
const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const maxQuantity = 10;

let products = [];
let category = '';
let savedOnly = false;
let preview = false;
let checkoutPending = false;
let orderAttempt;
let toastTimer;
const cart = new Map(readEntries('stillroom-cart').filter(entry => Array.isArray(entry) &&
  Number.isSafeInteger(entry[0]) && Number.isInteger(entry[1]) && entry[1] > 0 && entry[1] <= maxQuantity));
const saved = new Set(readEntries('stillroom-saved').filter(Number.isSafeInteger));

function readEntries(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function storeEntries(key, values) {
  try {
    localStorage.setItem(key, JSON.stringify([...values]));
  } catch {
    // Shopping still works within the current tab when storage is unavailable.
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[character]));
}

function icon(name) {
  return `<svg class="icon" aria-hidden="true"><use href="#icon-${name}"/></svg>`;
}

function money(cents) {
  return currency.format(cents / 100);
}

function requestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

function getProduct(id) {
  return products.find(product => product.id === id);
}

function showToast(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2800);
}

function renderProducts() {
  const query = search.value.trim().toLowerCase();
  const visible = products.filter(product => (!category || product.category === category) &&
    (!savedOnly || saved.has(product.id)) &&
    `${product.name} ${product.category} ${product.detail}`.toLowerCase().includes(query));

  if (sort.value === 'new') visible.sort((a, b) => Number(b.badge === 'New') - Number(a.badge === 'New') || b.id - a.id);
  if (sort.value === 'price-asc') visible.sort((a, b) => a.priceCents - b.priceCents);
  if (sort.value === 'price-desc') visible.sort((a, b) => b.priceCents - a.priceCents);

  document.querySelector('#catalog-title').textContent = savedOnly ? 'Saved objects' : 'Everyday essentials';
  for (const filter of document.querySelectorAll('[data-category]')) {
    filter.setAttribute('aria-pressed', String(filter.dataset.category === category));
  }
  savedButton.setAttribute('aria-pressed', String(savedOnly));
  catalogState.textContent = visible.length === 0
    ? (savedOnly ? 'No saved objects match this view.' : 'No objects match your filters.')
    : '';
  catalogState.hidden = visible.length > 0;

  productsGrid.innerHTML = visible.map(product => {
    const name = escapeHtml(product.name);
    const isSaved = saved.has(product.id);
    return `<article class="product-card">
      <div class="product-media">
        <button type="button" class="media-button" data-detail="${product.id}" aria-label="View ${name}">
          <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.alt)}" width="627" height="627" loading="lazy">
        </button>
        ${product.badge ? `<span class="product-badge">${escapeHtml(product.badge)}</span>` : ''}
        <button type="button" class="icon-button favorite" data-favorite="${product.id}" aria-pressed="${isSaved}" aria-label="Save ${name}">${icon('heart')}</button>
      </div>
      <div class="product-info">
        <div><h3 class="product-name">${name}</h3><p>${escapeHtml(product.detail)}</p></div>
        ${product.stock > 0
          ? `<button type="button" class="quick-add" data-add="${product.id}" aria-label="Add ${name} to bag for ${money(product.priceCents)}">${money(product.priceCents)} ${icon('plus')}</button>`
          : '<span class="stock-note">Sold out</span>'}
      </div>
    </article>`;
  }).join('');
}

function openProduct(id) {
  const product = getProduct(id);
  if (!product) return;
  document.querySelector('#product-detail').innerHTML = `<div class="detail-layout">
    <img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.alt)}">
    <div class="detail-copy">
      <p class="eyebrow"><span></span> ${escapeHtml(product.category)}</p>
      <h2 id="detail-name">${escapeHtml(product.name)}</h2>
      <p>${escapeHtml(product.description)}</p>
      <strong>${money(product.priceCents)}</strong>
      <button type="button" class="button primary" data-add="${id}" ${product.stock === 0 ? 'disabled' : ''}>
        ${product.stock > 0 ? 'Add to bag' : 'Sold out'} ${icon('bag')}
      </button>
    </div>
  </div>`;
  productDialog.showModal();
}

function updateCount() {
  const count = [...cart.values()].reduce((total, quantity) => total + quantity, 0);
  document.querySelector('#cart-count').textContent = count;
  cartButton.setAttribute('aria-label', `Open bag, ${count} ${count === 1 ? 'item' : 'items'}`);
  storeEntries('stillroom-cart', cart);
}

function changeQuantity(id, quantity) {
  const product = getProduct(id);
  if (!product || checkoutPending) return false;
  if (quantity > Math.min(maxQuantity, product.stock)) {
    showToast(product.stock === 0 ? 'This object is sold out.' : 'You’ve reached the available quantity.');
    return false;
  }
  if (quantity > 0) cart.set(id, quantity);
  else cart.delete(id);
  updateCount();
  return true;
}

function checkoutFields() {
  const form = document.querySelector('#checkout');
  return form ? Object.fromEntries(new FormData(form)) : {};
}

function renderCart(fields = {}) {
  cartTitle.textContent = 'Your bag';
  if (cart.size === 0) {
    cartBody.innerHTML = '<div class="empty-bag"><p>Your bag is empty.</p><button type="button" class="button primary" data-close>Continue shopping</button></div>';
    return;
  }

  let subtotal = 0;
  let unavailable = false;
  const rows = [];
  for (const [id, quantity] of cart) {
    const product = getProduct(id);
    if (!product) {
      unavailable = true;
      rows.push(`<li class="cart-row"><span></span><p>This object is no longer available.</p><button type="button" class="remove" data-remove="${id}">Remove</button></li>`);
      continue;
    }
    const name = escapeHtml(product.name);
    const lineTotal = product.priceCents * quantity;
    subtotal += lineTotal;
    unavailable ||= quantity > product.stock;
    rows.push(`<li class="cart-row">
      <img src="${escapeHtml(product.image)}" alt="">
      <div><h3>${name}</h3>
        ${quantity > product.stock ? `<p class="stock-note">Only ${product.stock} available</p>` : ''}
        <div class="quantity">
          <button type="button" class="icon-button" data-decrease="${id}" aria-label="Decrease quantity of ${name}">${icon('minus')}</button>
          <span>${quantity}</span>
          <button type="button" class="icon-button" data-increase="${id}" aria-label="Increase quantity of ${name}" ${quantity >= Math.min(maxQuantity, product.stock) ? 'disabled' : ''}>${icon('plus')}</button>
          <button type="button" class="remove" data-remove="${id}">Remove</button>
        </div>
      </div>
      <span>${money(lineTotal)}</span>
    </li>`);
  }
  const shipping = subtotal > 10000 ? 0 : 700;
  cartBody.innerHTML = `<ul class="cart-list">${rows.join('')}</ul>
    <dl class="totals">
      <dt>Subtotal</dt><dd>${money(subtotal)}</dd>
      <dt>Shipping</dt><dd>${shipping ? money(shipping) : 'Complimentary'}</dd>
      <dt class="total">Total</dt><dd class="total">${money(subtotal + shipping)}</dd>
    </dl>
    <form class="checkout" id="checkout">
      <h3>Delivery details</h3>
      <label>Full name<input name="name" autocomplete="name" maxlength="100" required></label>
      <label>Email<input name="email" type="email" autocomplete="email" maxlength="254" required></label>
      <label>Shipping address<textarea name="address" autocomplete="street-address" placeholder="Street, city, region, postal code, country" rows="3" minlength="10" maxlength="500" required></textarea></label>
      <p>${preview ? 'Checkout is available when the store API is connected.' : 'Payment on delivery.'}</p>
      <p class="form-message" id="checkout-message" role="alert" hidden></p>
      <button type="submit" class="button primary" ${preview || unavailable ? 'disabled' : ''}>Place order ${icon('arrow')}</button>
    </form>`;
  const form = document.querySelector('#checkout');
  for (const [name, value] of Object.entries(fields)) form.elements.namedItem(name).value = value;
}

async function submitOrder(event) {
  const form = event.target;
  event.preventDefault();
  if (preview || checkoutPending || cart.size === 0) return;
  const button = form.querySelector('[type="submit"]');
  const message = form.querySelector('#checkout-message');
  const body = {
    customer: Object.fromEntries(new FormData(form)),
    items: [...cart].map(([id, quantity]) => ({ id, quantity })),
    expectedTotalCents: [...cart].reduce((sum, [id, quantity]) => sum + getProduct(id).priceCents * quantity, 0)
  };
  body.expectedTotalCents += body.expectedTotalCents > 10000 ? 0 : 700;
  const signature = JSON.stringify(body);
  checkoutPending = true;
  button.disabled = true;
  message.hidden = true;
  try {
    if (orderAttempt?.signature !== signature) orderAttempt = { signature, key: requestId() };
    const response = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, requestId: orderAttempt.key }),
      signal: AbortSignal.timeout(15000)
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) throw new Error(result?.error || 'Checkout is temporarily unavailable. Try again.');
    cart.clear();
    orderAttempt = undefined;
    updateCount();
    cartTitle.textContent = 'Order placed';
    cartBody.innerHTML = `<div class="empty-bag">
      <p>Order <strong>#${escapeHtml(result.orderId)}</strong> has been placed for <strong>${money(result.totalCents)}</strong>.</p>
      <p>Payment is due on delivery.</p>
      <button type="button" class="button primary" data-close>Continue shopping</button>
    </div>`;
    cartBody.querySelector('button').focus();
    loadCatalog().catch(() => {});
  } catch (error) {
    const timedOut = ['TimeoutError', 'AbortError', 'TypeError'].includes(error.name);
    message.textContent = timedOut ? 'The connection was interrupted. Please try placing your order again.' : error.message;
    message.hidden = false;
  } finally {
    checkoutPending = false;
    button.disabled = false;
  }
}

async function loadCatalog() {
  try {
    const response = await fetch('/api/products', { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('Catalog unavailable');
    const catalog = await response.json();
    if (!Array.isArray(catalog)) throw new Error('Invalid catalog');
    products = catalog;
    preview = false;
  } catch {
    const response = await fetch('catalog.json');
    if (!response.ok) throw new Error('Catalog unavailable');
    products = await response.json();
    preview = true;
  }
  renderProducts();
}

function resetFilters() {
  category = '';
  savedOnly = false;
  sort.value = 'featured';
  search.value = '';
  searchForm.hidden = true;
}

document.addEventListener('click', event => {
  const action = event.target.closest('button, a');
  if (!action) return;
  const data = action.dataset;
  if ('close' in data) action.closest('dialog').close();
  if ('search' in data) {
    resetFilters();
    searchForm.hidden = false;
    renderProducts();
    document.querySelector('#shop').scrollIntoView();
    search.focus({ preventScroll: true });
  }
  if ('clearSearch' in data) {
    search.value = '';
    renderProducts();
    search.focus();
  }
  if ('shop' in data || 'new' in data || 'saved' in data) {
    const showSaved = 'saved' in data && !savedOnly;
    resetFilters();
    savedOnly = showSaved;
    if ('new' in data) sort.value = 'new';
    renderProducts();
    if ('saved' in data) document.querySelector('#shop').scrollIntoView();
  }
  if ('category' in data) {
    category = data.category;
    renderProducts();
  }
  if ('detail' in data) openProduct(Number(data.detail));
  if ('favorite' in data) {
    const id = Number(data.favorite);
    if (saved.has(id)) saved.delete(id);
    else saved.add(id);
    storeEntries('stillroom-saved', saved);
    action.setAttribute('aria-pressed', String(saved.has(id)));
    if (savedOnly) renderProducts();
  }
  if ('add' in data) {
    const id = Number(data.add);
    if (changeQuantity(id, (cart.get(id) || 0) + 1)) {
      if (productDialog.open) productDialog.close();
      showToast(`${getProduct(id).name} added to your bag.`);
    }
  }
  if ('cart' in data && !checkoutPending) {
    renderCart();
    cartDialog.showModal();
  }
  if (!checkoutPending && ('increase' in data || 'decrease' in data || 'remove' in data)) {
    const operation = 'increase' in data ? 'increase' : 'decrease' in data ? 'decrease' : 'remove';
    const id = Number(data[operation]);
    const quantity = operation === 'remove' ? 0 : cart.get(id) + (operation === 'increase' ? 1 : -1);
    if (quantity === 0) {
      cart.delete(id);
      updateCount();
    } else if (operation === 'decrease') {
      cart.set(id, quantity);
      updateCount();
    } else if (!changeQuantity(id, quantity)) {
      return;
    }
    renderCart(checkoutFields());
    (cartBody.querySelector(`[data-${operation}="${id}"]:not(:disabled)`) || cartBody.querySelector('button'))?.focus();
  }
});

for (const dialog of [cartDialog, productDialog]) {
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
  });
}
searchForm.addEventListener('submit', event => event.preventDefault());
search.addEventListener('input', renderProducts);
sort.addEventListener('change', renderProducts);
cartBody.addEventListener('submit', submitOrder);
updateCount();
loadCatalog().catch(() => {
  catalogState.textContent = 'The collection couldn’t load. Refresh the page to try again.';
  catalogState.hidden = false;
});
