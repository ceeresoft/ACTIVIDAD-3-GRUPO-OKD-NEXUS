const API_BASE = localStorage.getItem("eco_api_base") || "https://doc-mic-jheyyh-b8741c-66-70-246-72.traefik.me/api/v1";
const CART_STORAGE_KEY = "eco_cart_id";
const appEl = document.getElementById("app");
const cartBadgeEl = document.getElementById("cartCountBadge");
const topSearchInput = document.getElementById("topSearchInput");
const CART_DRAWER_ID = "cartDrawerOverlay";

let productsCache = [];

function getOrCreateCartId() {
  let cartId = localStorage.getItem(CART_STORAGE_KEY);
  if (!cartId) {
    cartId = `cart-${crypto.randomUUID()}`;
    localStorage.setItem(CART_STORAGE_KEY, cartId);
  }
  return cartId;
}

function getCartId() {
  return localStorage.getItem(CART_STORAGE_KEY) || getOrCreateCartId();
}

function money(value, currency = "USD") {
  return new Intl.NumberFormat("es-ES", { style: "currency", currency }).format(Number(value || 0));
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#039;");
}

function getInitials(name) {
  const clean = String(name || "P").trim();
  if (!clean) return "P";
  return clean.split(/\s+/).slice(0, 2).map((word) => word[0].toUpperCase()).join("");
}

function normalizeProducts(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.products)) return payload.products;
  return [];
}

function getApiProductPrice(product) {
  if (product?.finalPrice != null) return Number(product.finalPrice);
  if (product?.originalPrice != null) return Number(product.originalPrice);
  return 0;
}

async function api(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  let data = null;
  try {
    data = await response.json();
  } catch (_) {
    data = null;
  }
  if (!response.ok) throw new Error(data?.error || "No se pudo completar la solicitud");
  return data;
}

function setRoute(route, replace = false) {
  if (replace) {
    history.replaceState({}, "", route);
  } else {
    history.pushState({}, "", route);
  }
  renderRoute();
}

function getPathAndQuery() {
  const forced = document.body.dataset.initialRoute;
  if (forced) return forced;
  return `${window.location.pathname}${window.location.search}`;
}

function parseRoute() {
  const raw = getPathAndQuery();
  const [path, query = ""] = raw.split("?");
  const params = new URLSearchParams(query);
  const normalized = (path || "/")
    .replace(/\/index\.html$/, "/")
    .replace(/\.html$/, "")
    .replace(/\/$/, "") || "/";
  return { path: normalized, params };
}

function skeletonCards(count = 8) {
  return Array.from({ length: count }).map(() => `
    <article class="card">
      <div class="product-thumb skeleton skeleton-box"></div>
      <div class="skeleton skeleton-line sm"></div>
      <div class="skeleton skeleton-line"></div>
      <div class="skeleton skeleton-line lg"></div>
      <div class="skeleton skeleton-line sm"></div>
    </article>
  `).join("");
}

function layoutShell(content, title = "Productos") {
  return `
    <section class="page-head">
      <p class="breadcrumb"><i class="ri-home-5-line"></i> Inicio ${title !== "Productos" ? `/ ${title}` : ""}</p>
      <h1>${title}</h1>
    </section>
    ${content}
  `;
}

function setNavActive(path) {
  document.querySelectorAll(".nav-link[data-link]").forEach((link) => {
    const linkPath = new URL(link.href).pathname;
    link.classList.toggle("active", path === linkPath);
  });
}

function bindRouterLinks() {
  document.querySelectorAll("[data-link]").forEach((anchor) => {
    anchor.addEventListener("click", (event) => {
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("http")) return;
      event.preventDefault();
      if (href === "/cart") {
        openCartDrawer();
        return;
      }
      setRoute(href);
    });
  });
}

function cartTotal(cart) {
  if (cart?.total?.value != null) return money(cart.total.value, cart.total.currency || "USD");
  const total = (cart?.items || []).reduce((acc, item) => acc + (Number(item?.product?.price?.value || 0) * Number(item?.quantity || 0)), 0);
  return money(total, "USD");
}

async function refreshCartBadge() {
  if (!cartBadgeEl) return;
  try {
    const cart = await api(`/carts/${getCartId()}`);
    const count = (cart.items || []).reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    cartBadgeEl.textContent = String(count);
  } catch (_) {
    cartBadgeEl.textContent = "0";
  }
}

async function addToCart(productId, quantity = 1) {
  const cartId = getCartId();
  await api(`/carts/${cartId}/items`, {
    method: "POST",
    body: JSON.stringify({ productId, quantity }),
  });
  await refreshCartBadge();
}

async function replaceCartItemQuantity(productId, quantity) {
  const cartId = getCartId();
  await api(`/carts/${cartId}/items/${productId}`, { method: "DELETE" });
  await api(`/carts/${cartId}/items`, {
    method: "POST",
    body: JSON.stringify({ productId, quantity }),
  });
  await refreshCartBadge();
}

function removeCartDrawer() {
  const existing = document.getElementById(CART_DRAWER_ID);
  if (existing) existing.remove();
  document.body.classList.remove("drawer-open");
}

async function closeCartDrawerAnimated(onClosed) {
  const drawer = document.getElementById(CART_DRAWER_ID);
  if (!drawer) {
    if (typeof onClosed === "function") onClosed();
    return;
  }

  drawer.classList.add("is-closing");
  drawer.classList.remove("is-open");
  await new Promise((resolve) => {
    const done = () => resolve();
    drawer.addEventListener("transitionend", done, { once: true });
    setTimeout(done, 420);
  });
  removeCartDrawer();
  if (typeof onClosed === "function") onClosed();
}

function sanitizeQuantity(rawValue, maxStock) {
  const parsed = Number.parseInt(rawValue, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  if (Number.isFinite(maxStock) && maxStock > 0) return Math.min(parsed, maxStock);
  return parsed;
}

function showFeedback(message) {
  const feedback = document.getElementById("feedback");
  if (!feedback) return;
  feedback.textContent = message;
  feedback.classList.remove("hidden");
}

async function renderProductsRoute(searchTerm = "") {
  appEl.innerHTML = layoutShell(`
    <section class="toolbar">
      <div></div>
      <button id="reloadBtn" class="btn"><i class="ri-refresh-line"></i> Recargar</button>
    </section>
    <section>
      <div id="feedback" class="feedback hidden"></div>
      <div id="productGrid" class="grid">${skeletonCards(8)}</div>
    </section>
  `);
  const grid = document.getElementById("productGrid");

  const drawProducts = (products) => {
    if (!products.length) {
      grid.innerHTML = "<p class='muted'>No hay productos para mostrar.</p>";
      return;
    }
    grid.innerHTML = products.map((product) => {
      const apiPrice = getApiProductPrice(product);
      return `
        <article class="card">
          <div class="product-thumb"><span>${escapeHtml(getInitials(product.name))}</span></div>
          <div class="product-meta">
            <span><i class="ri-price-tag-3-line"></i> ${escapeHtml(product.category || "General")}</span>
            <span><i class="ri-stack-line"></i> ${product.stock ?? 0} und.</span>
          </div>
          <h3>${escapeHtml(product.name)}</h3>
          <p class="muted">${escapeHtml(product.description || "Sin descripcion")}</p>
          <div class="price-block">
            <p class="price">${money(apiPrice, "USD")}</p>
            <p class="muted"><i class="ri-truck-line"></i> Envio coordinado</p>
          </div>
          <div class="qty-row">
            <label class="qty-label" for="qty-${product.id}">Cantidad</label>
            <input id="qty-${product.id}" class="qty-input" type="number" min="1" ${product.stock ? `max="${product.stock}"` : ""} value="1" />
          </div>
          <div class="actions">
            <a class="btn" href="/product?id=${product.id}" data-link><i class="ri-eye-line"></i> Ver detalle</a>
            <button class="btn primary js-add" data-id="${product.id}"><i class="ri-shopping-cart-2-line"></i> Agregar</button>
          </div>
        </article>
      `;
    }).join("");

    bindRouterLinks();
    grid.querySelectorAll(".js-add").forEach((button) => {
      button.addEventListener("click", async () => {
        try {
          const id = Number(button.dataset.id);
          const qtyInput = document.getElementById(`qty-${id}`);
          const product = products.find((item) => Number(item.id) === id);
          const selectedQty = sanitizeQuantity(qtyInput?.value, Number(product?.stock));
          if (qtyInput) qtyInput.value = String(selectedQty);
          await addToCart(id, selectedQty);
          showFeedback("Producto agregado al carrito");
        } catch (error) {
          showFeedback(error.message);
        }
      });
    });
  };

  try {
    const payload = await api("/products");
    productsCache = normalizeProducts(payload);
    const filtered = !searchTerm
      ? productsCache
      : productsCache.filter((product) => `${product.name} ${product.description} ${product.category}`.toLowerCase().includes(searchTerm.toLowerCase()));
    drawProducts(filtered);
  } catch (error) {
    showFeedback(error.message);
    grid.innerHTML = "";
  }

  document.getElementById("reloadBtn")?.addEventListener("click", () => renderProductsRoute(topSearchInput?.value || ""));
}

async function renderProductRoute(id) {
  appEl.innerHTML = layoutShell(`
    <a class="back-link" href="/" data-link><i class="ri-arrow-left-line"></i> Volver al listado</a>
    <div id="feedback" class="feedback hidden"></div>
    <section class="detail-card">
      <div class="detail-grid">
        <div>
          <div class="product-thumb skeleton skeleton-box"></div>
          <div class="skeleton skeleton-line lg"></div>
          <div class="skeleton skeleton-line"></div>
        </div>
        <div class="panel">
          <div class="skeleton skeleton-line"></div>
          <div class="skeleton skeleton-line lg"></div>
          <div class="skeleton skeleton-line sm"></div>
        </div>
      </div>
    </section>
  `, "Detalle del producto");
  bindRouterLinks();
  if (!id) return showFeedback("Producto no especificado");

  try {
    const product = await api(`/products/${id}`);
    const detail = document.querySelector(".detail-card");
    detail.innerHTML = `
      <div class="detail-grid">
        <div>
          <div class="product-thumb"><span>${escapeHtml(getInitials(product.name))}</span></div>
          <h1>${escapeHtml(product.name)}</h1>
          <p class="muted">${escapeHtml(product.description || "Sin descripcion disponible")}</p>
          <p><i class="ri-price-tag-3-line"></i> <strong>Categoria:</strong> ${escapeHtml(product.category)}</p>
          <p><i class="ri-stack-line"></i> <strong>Stock:</strong> ${product.stock}</p>
        </div>
        <aside class="panel">
          <p class="muted">Precio</p>
          <h2 class="price">${money(getApiProductPrice(product), "USD")}</h2>
          <p class="muted"><i class="ri-shield-check-line"></i> Compra protegida</p>
          <div class="qty-row">
            <label class="qty-label" for="detailQty">Cantidad</label>
            <input id="detailQty" class="qty-input" type="number" min="1" ${product.stock ? `max="${product.stock}"` : ""} value="1" />
          </div>
          <button id="detailAddBtn" class="btn primary"><i class="ri-shopping-cart-2-line"></i> Agregar al carrito</button>
        </aside>
      </div>
    `;
    document.getElementById("detailAddBtn")?.addEventListener("click", async () => {
      try {
        const detailQtyInput = document.getElementById("detailQty");
        const selectedQty = sanitizeQuantity(detailQtyInput?.value, Number(product?.stock));
        if (detailQtyInput) detailQtyInput.value = String(selectedQty);
        await addToCart(product.id, selectedQty);
        showFeedback("Producto agregado al carrito");
      } catch (error) {
        showFeedback(error.message);
      }
    });
  } catch (error) {
    showFeedback(error.message);
  }
}

async function openCartDrawer() {
  removeCartDrawer();
  const drawerHost = document.createElement("section");
  drawerHost.id = CART_DRAWER_ID;
  drawerHost.className = "cart-overlay";
  drawerHost.innerHTML = `
    <button class="cart-backdrop" id="cartBackdrop" aria-label="Cerrar carrito"></button>
    <aside class="cart-drawer">
      <header class="cart-drawer-head">
        <h2><i class="ri-shopping-cart-2-line"></i> Carrito</h2>
        <button id="closeCartBtn" class="btn icon-btn" type="button" aria-label="Cerrar carrito"><i class="ri-close-line"></i></button>
      </header>
      <div id="feedback" class="feedback hidden"></div>
      <section class="cart-layout drawer-layout">
        <section id="cartItems" class="panel cart-items-panel">
          <div class="skeleton skeleton-line lg"></div>
          <div class="skeleton skeleton-line"></div>
          <div class="skeleton skeleton-line"></div>
        </section>
        <aside class="panel cart-summary-panel">
          <h3><i class="ri-file-list-3-line"></i> Resumen de compra</h3>
          <p class="muted"><i class="ri-hashtag"></i> ID carrito: <span id="cartIdLabel"></span></p>
          <p class="total-line"><i class="ri-money-dollar-circle-line"></i> Total: <strong id="cartTotal">$0.00</strong></p>
          <form id="checkoutForm">
            <label for="payerEmail"><i class="ri-mail-line"></i> Email</label>
            <input id="payerEmail" type="email" placeholder="buyer@eco-store.com" required />
            <button class="btn primary checkout-btn" type="submit"><i class="ri-bank-card-line"></i> Proceder al pago</button>
          </form>
        </aside>
      </section>
    </aside>
  `;
  document.body.appendChild(drawerHost);
  document.body.classList.add("drawer-open");
  requestAnimationFrame(() => drawerHost.classList.add("is-open"));

  const itemsEl = drawerHost.querySelector("#cartItems");
  const totalEl = drawerHost.querySelector("#cartTotal");
  const cartIdLabelEl = drawerHost.querySelector("#cartIdLabel");
  const checkoutForm = drawerHost.querySelector("#checkoutForm");
  const closeCartBtn = drawerHost.querySelector("#closeCartBtn");
  const cartBackdrop = drawerHost.querySelector("#cartBackdrop");
  const cartId = getCartId();
  cartIdLabelEl.textContent = cartId;

  const closeCart = () => {
    closeCartDrawerAnimated(() => {
      if (window.location.pathname === "/cart") {
        setRoute("/", true);
      }
    });
  };

  closeCartBtn?.addEventListener("click", closeCart);
  cartBackdrop?.addEventListener("click", closeCart);

  const loadCart = async () => {
    try {
      const cart = await api(`/carts/${cartId}`);
      const items = cart.items || [];
      totalEl.textContent = cartTotal(cart);
      if (!items.length) {
        itemsEl.innerHTML = "<p class='muted'>El carrito esta vacio.</p>";
        return;
      }
      itemsEl.innerHTML = "<h3 class='cart-items-title'><i class='ri-store-2-line'></i> Productos</h3>";
      items.forEach((item) => {
        const product = item.product || {};
        const row = document.createElement("article");
        row.className = "cart-item";
        row.innerHTML = `
          <div class="cart-item-main">
            <strong class="cart-item-name"><i class="ri-price-tag-3-line"></i> ${escapeHtml(product.name || "Producto")}</strong>
            <p class="cart-item-price"><i class="ri-money-dollar-circle-line"></i> ${money(product.price?.value || 0, product.price?.currency || "USD")}</p>
            <div class="qty-row">
              <label class="qty-label" for="cart-qty-${product.id}"><i class="ri-stack-line"></i> Cantidad</label>
              <input id="cart-qty-${product.id}" class="qty-input" type="number" min="1" ${product.stock ? `max="${product.stock}"` : ""} value="${item.quantity}" />
            </div>
          </div>
          <div class="actions cart-item-actions">
            <button class="btn danger js-remove compact-btn" data-id="${product.id}"><i class="ri-delete-bin-6-line"></i> Eliminar</button>
          </div>
        `;
        itemsEl.appendChild(row);
      });

      itemsEl.querySelectorAll(".qty-input").forEach((input) => {
        input.addEventListener("change", async () => {
          try {
            const productId = Number(input.id.replace("cart-qty-", ""));
            const product = items.find((entry) => Number(entry?.product?.id) === productId)?.product;
            const selectedQty = sanitizeQuantity(input?.value, Number(product?.stock));
            input.value = String(selectedQty);
            await replaceCartItemQuantity(productId, selectedQty);
            showFeedback("Cantidad actualizada");
            await loadCart();
          } catch (error) {
            showFeedback(error.message);
          }
        });
      });

      itemsEl.querySelectorAll(".js-remove").forEach((button) => {
        button.addEventListener("click", async () => {
          try {
            await api(`/carts/${cartId}/items/${button.dataset.id}`, { method: "DELETE" });
            await refreshCartBadge();
            await loadCart();
          } catch (error) {
            showFeedback(error.message);
          }
        });
      });
    } catch (error) {
      showFeedback(error.message);
    }
  };

  checkoutForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const payerEmail = document.getElementById("payerEmail").value.trim();
    if (!payerEmail) return showFeedback("Debes ingresar un email");
    try {
      const checkout = await api(`/carts/${cartId}/checkout/init`, {
        method: "POST",
        body: JSON.stringify({ paymentMethod: "PAYPAL", payerEmail }),
      });
      if (!checkout.approvalUrl) throw new Error("No se recibio URL de aprobacion de PayPal");
      window.location.href = checkout.approvalUrl;
    } catch (error) {
      showFeedback(error.message);
    }
  });

  await loadCart();
}

function renderStatusRoute(success) {
  const title = success ? "Pago aprobado" : "Pago cancelado";
  const subtitle = success
    ? "Tu compra fue procesada correctamente."
    : "No se pudo completar el pago. Intentalo de nuevo desde el carrito.";
  appEl.innerHTML = `
    <section class="center-page">
      <article class="panel status ${success ? "ok" : "warn"}">
        <i class="${success ? "ri-checkbox-circle-line" : "ri-error-warning-line"} status-icon"></i>
        <h1>${title}</h1>
        <p class="muted">${subtitle}</p>
        <div class="actions">
          <a href="/" data-link class="btn primary">Seguir comprando</a>
          <a href="/cart" data-link class="btn">Ir al carrito</a>
        </div>
      </article>
    </section>
  `;
  bindRouterLinks();
}

async function renderRoute() {
  const initialRoute = document.body.dataset.initialRoute;
  if (initialRoute) {
    history.replaceState({}, "", initialRoute);
    document.body.dataset.initialRoute = "";
  }
  const route = parseRoute();
  setNavActive(route.path);

  if (route.path === "/cart") {
    await renderProductsRoute(topSearchInput?.value || "");
    await openCartDrawer();
    return;
  }
  if (route.path === "/checkout/success") return renderStatusRoute(true);
  if (route.path === "/checkout/cancel") return renderStatusRoute(false);
  if (route.path === "/product") return renderProductRoute(route.params.get("id"));
  removeCartDrawer();
  return renderProductsRoute(topSearchInput?.value || "");
}

function bindSearch() {
  topSearchInput?.addEventListener("input", () => {
    const route = parseRoute();
    if (route.path === "/") renderProductsRoute(topSearchInput.value.trim());
  });
}

window.addEventListener("popstate", renderRoute);

async function init() {
  bindRouterLinks();
  bindSearch();
  await refreshCartBadge();
  await renderRoute();
}

init();
