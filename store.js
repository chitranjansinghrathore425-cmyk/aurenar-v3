
import { supabase } from "./supabase.js";

/* AURENAR — STOREFRONT */

const CART_KEY = "aurenar_cart";
const WISH_KEY = "aurenar_wishlist";

const $ = id => document.getElementById(id);
const all = selector => [...document.querySelectorAll(selector)];

let products = [];
let activeFilter = "all";

let cart = readArray(CART_KEY).map(item => ({
  id: String(item.id),
  size: item.size || "",
  qty: Math.max(1, Number(item.qty || item.quantity || 1))
}));

let wishlist = readArray(WISH_KEY).map(String);

/* STORAGE */

function readArray(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function saveCart() {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
}

function saveWishlist() {
  localStorage.setItem(WISH_KEY, JSON.stringify(wishlist));
}

/* HELPERS */

function money(value) {
  return "₹" + Number(value || 0).toLocaleString("en-IN");
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function safeImage(url) {
  if (!url) return "";

  try {
    const parsed = new URL(url, window.location.origin);

    return ["http:", "https:"].includes(parsed.protocol)
      ? parsed.href
      : "";
  } catch {
    return "";
  }
}

function normalizeProduct(product) {
  let images = [];

  if (Array.isArray(product.images)) {
    images = product.images;
  } else if (typeof product.images === "string") {
    try {
      const parsed = JSON.parse(product.images);
      if (Array.isArray(parsed)) images = parsed;
    } catch {
      if (product.images.trim()) {
        images = [product.images.trim()];
      }
    }
  }

  if (product.image_url) {
    images.unshift(product.image_url);
  }

  images = [...new Set(images.map(safeImage).filter(Boolean))];

  let sizes = product.sizes;

  if (typeof sizes === "string") {
    try {
      sizes = JSON.parse(sizes);
    } catch {
      sizes = sizes.split(",").map(size => size.trim()).filter(Boolean);
    }
  }

  return {
    ...product,
    id: String(product.id),
    name: product.name || "AURENAR Piece",
    price: Number(product.price || 0),
    images,
    sizes: Array.isArray(sizes) ? sizes : []
  };
}

function toast(message) {
  const element = $("toast");
  if (!element) return;

  element.textContent = message;
  element.classList.add("show");

  clearTimeout(window.__aurenarToastTimer);

  window.__aurenarToastTimer = setTimeout(() => {
    element.classList.remove("show");
  }, 2300);
}

/* MOBILE NAVIGATION — FIXED */

function closeMobileMenu() {
  const nav = $("mobileNav");
  const button = $("menuBtn");

  if (!nav) return;

  nav.classList.remove("open");
  nav.hidden = true;
  nav.setAttribute("aria-hidden", "true");

  if (button) {
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-label", "Open navigation menu");
    button.textContent = "☰";
  }
}

function toggleMobileMenu() {
  const nav = $("mobileNav");
  const button = $("menuBtn");

  if (!nav) return;

  const opening = nav.hidden || !nav.classList.contains("open");

  if (opening) {
    // Close any open shopping drawer first.
    closeDrawers();

    nav.hidden = false;
    nav.classList.add("open");
    nav.setAttribute("aria-hidden", "false");

    if (button) {
      button.setAttribute("aria-expanded", "true");
      button.setAttribute("aria-label", "Close navigation menu");
      button.textContent = "×";
    }
  } else {
    closeMobileMenu();
  }
}

function initializeMobileMenu() {
  const nav = $("mobileNav");

  if (!nav) return;

  // Every page starts with the menu closed.
  closeMobileMenu();
}

/* PRODUCTS */

async function loadProducts() {
  const status = $("productStatus");
  const container = $("products");

  if (status) status.textContent = "Loading collection…";

  try {
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (error) throw error;

    products = (data || []).map(normalizeProduct);

    // Keep existing cart items only when products are active.
    cart = cart.filter(item =>
      products.some(product => product.id === item.id)
    );

    saveCart();

    renderProducts();
    updateBagCount();
    renderBag();
    updateWishlistButton();

    if (status && !products.length) {
      status.textContent = "The collection is being prepared.";
    }
  } catch (error) {
    console.error("AURENAR catalogue error:", error);

    if (status) {
      status.textContent = "Collection could not be loaded.";
    }

    if (container) {
      container.innerHTML =
        '<div class="empty-products">Unable to load the collection. Please try again later.</div>';
    }

    updateBagCount();
    renderBag();
  }
}

function normalizeCategory(category) {
  const value = String(category || "")
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, "-");

  if (["men", "mens", "men's", "menswear", "male"].includes(value)) {
    return "men";
  }

  if (["women", "womens", "women's", "womenswear", "female"].includes(value)) {
    return "women";
  }

  return value;
}

function filteredProducts() {
  if (activeFilter === "all") return products;

  return products.filter(product =>
    normalizeCategory(product.category) === activeFilter
  );
}

function getProductImage(product) {
  return product.images[0] || "";
}

/* PRODUCT CARDS */

function updateFilterButtons() {
  all("[data-filter]").forEach(button => {
    const active = button.dataset.filter === activeFilter;

    button.classList.toggle("active", active);
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

function renderProducts() {
  const container = $("products");
  if (!container) return;

  const visible = filteredProducts();
  const status = $("productStatus");

  if (status) {
    status.textContent =
      `${visible.length} ${visible.length === 1 ? "piece" : "pieces"}`;
  }

  if (!visible.length) {
    container.innerHTML =
      '<div class="empty-products">No pieces available in this collection yet.</div>';
    return;
  }

  container.innerHTML = visible.map(product => {
    const image = getProductImage(product);
    const saved = wishlist.includes(product.id);
    const href = `/product.html?id=${encodeURIComponent(product.id)}`;

    return `
      <article class="product-card">
        <div class="photo">
          <a href="${href}" aria-label="${escapeHTML(product.name)}">
            ${
              image
                ? `<img src="${escapeHTML(image)}" alt="${escapeHTML(product.name)}" loading="lazy">`
                : `<div class="placeholder">AURENAR</div>`
            }
          </a>

          <button
            type="button"
            class="product-wishlist ${saved ? "is-active" : ""}"
            data-wishlist="${escapeHTML(product.id)}"
            aria-label="${saved ? "Remove from wishlist" : "Add to wishlist"}"
            aria-pressed="${saved}"
          >♡</button>
        </div>

        <div class="info">
          <a href="${href}" class="product-link">
            <div class="name">${escapeHTML(product.name)}</div>
            <div class="price">${money(product.price)}</div>
          </a>

          <button
            type="button"
            class="cardbtn"
            data-add="${escapeHTML(product.id)}"
          >ADD TO BAG</button>
        </div>
      </article>
    `;
  }).join("");
}

/* WISHLIST */

function toggleWishlist(id) {
  const key = String(id);
  const exists = wishlist.includes(key);

  wishlist = exists
    ? wishlist.filter(item => item !== key)
    : [...wishlist, key];

  saveWishlist();
  renderProducts();
  updateWishlistButton();

  toast(exists ? "Removed from wishlist" : "Added to wishlist");
}

function updateWishlistButton() {
  const button = $("wishlistBtn");
  if (!button) return;

  button.classList.toggle("is-active", wishlist.length > 0);

  button.setAttribute(
    "aria-label",
    `Wishlist, ${wishlist.length} saved items`
  );
}

function showWishlist() {
  const results = $("searchResults");
  const input = $("searchInput");

  if (!results) return;

  if (input) input.value = "";

  const saved = products.filter(product =>
    wishlist.includes(product.id)
  );

  results.innerHTML = saved.length
    ? `<p class="eyebrow">YOUR WISHLIST · ${saved.length}</p>` +
      saved.map(product => `
        <div class="search-result">
          <a href="/product.html?id=${encodeURIComponent(product.id)}">
            ${escapeHTML(product.name)} · ${money(product.price)}
          </a>

          <button
            type="button"
            data-remove-wish="${escapeHTML(product.id)}"
          >REMOVE</button>
        </div>
      `).join("")
    : '<p class="msg">Your wishlist is empty.</p>';

  openDrawer("searchDrawer");
}

/* BAG */

function addToBag(id) {
  const product = products.find(item => item.id === String(id));
  if (!product) return;

  const size = product.sizes[0] || "";

  const existing = cart.find(item =>
    item.id === product.id && item.size === size
  );

  if (existing) {
    existing.qty += 1;
  } else {
    cart.push({
      id: product.id,
      size,
      qty: 1
    });
  }

  saveCart();
  updateBagCount();
  renderBag();

  toast(size ? `Added to bag · Size ${size}` : "Added to bag");

  openDrawer("bagDrawer");
}

function changeQuantity(id, size, amount) {
  const item = cart.find(entry =>
    entry.id === String(id) && entry.size === (size || "")
  );

  if (!item) return;

  item.qty += amount;
  cart = cart.filter(entry => entry.qty > 0);

  saveCart();
  updateBagCount();
  renderBag();
}

function removeCartItem(id, size) {
  cart = cart.filter(item =>
    !(item.id === String(id) && item.size === (size || ""))
  );

  saveCart();
  updateBagCount();
  renderBag();
}

function updateBagCount() {
  const count = cart.reduce(
    (total, item) => total + Number(item.qty || 0),
    0
  );

  if ($("bagCount")) {
    $("bagCount").textContent = count;
  }
}

function renderBag() {
  const body = $("bagBody");
  const foot = $("bagFoot");

  if (!body) return;

  if (!cart.length) {
    body.innerHTML = '<p class="msg">Your bag is empty.</p>';

    if (foot) foot.innerHTML = "";

    updateBagCount();
    return;
  }

  let subtotal = 0;

  body.innerHTML = cart.map(item => {
    const product = products.find(
      candidate => candidate.id === item.id
    );

    if (!product) {
      return `
        <div class="bagrow">
          <p>Product unavailable</p>

          <button
            type="button"
            data-remove-id="${escapeHTML(item.id)}"
            data-remove-size="${escapeHTML(item.size)}"
          >REMOVE</button>
        </div>
      `;
    }

    const lineTotal = product.price * item.qty;
    subtotal += lineTotal;

    const image = getProductImage(product);

    return `
      <div class="bagrow">
        ${
          image
            ? `<img src="${escapeHTML(image)}" alt="" width="56" height="70">`
            : ""
        }

        <div>
          <strong>${escapeHTML(product.name)}</strong>
          <br>
          <span class="msg">Size: ${escapeHTML(item.size || "Not selected")}</span>
          <br>
          <span class="msg">${money(product.price)}</span>
        </div>

        <div>
          <button
            type="button"
            data-quantity="${escapeHTML(product.id)}"
            data-size="${escapeHTML(item.size)}"
            data-change="-1"
            aria-label="Decrease quantity"
          >−</button>

          <span>${item.qty}</span>

          <button
            type="button"
            data-quantity="${escapeHTML(product.id)}"
            data-size="${escapeHTML(item.size)}"
            data-change="1"
            aria-label="Increase quantity"
          >+</button>

          <button
            type="button"
            data-remove-id="${escapeHTML(product.id)}"
            data-remove-size="${escapeHTML(item.size)}"
          >REMOVE</button>
        </div>
      </div>
    `;
  }).join("");

  const shipping = subtotal >= 2500 ? 0 : 199;

  if (foot) {
    foot.innerHTML = `
      <div class="bag-total">
        <span>Subtotal</span>
        <strong>${money(subtotal)}</strong>
      </div>

      <div class="bag-total">
        <span>Shipping</span>
        <strong>${shipping ? money(shipping) : "COMPLIMENTARY"}</strong>
      </div>

      <div class="bag-total">
        <span>Total</span>
        <strong>${money(subtotal + shipping)}</strong>
      </div>

      <button type="button" class="primary" id="checkoutButton">
        CONTINUE TO CHECKOUT
      </button>
    `;
  }

  updateBagCount();
}

/* DRAWERS */

function openDrawer(id) {
  const drawer = $(id);
  const overlay = $("overlay");

  if (!drawer) return;

  closeMobileMenu();

  all(".drawer.open").forEach(item => {
    item.classList.remove("open");
    item.setAttribute("aria-hidden", "true");
  });

  drawer.classList.add("open");
  drawer.setAttribute("aria-hidden", "false");

  document.body.style.overflow = "hidden";

  if (overlay) {
    overlay.hidden = false;

    requestAnimationFrame(() => {
      overlay.classList.add("open");
    });
  }
}

function closeDrawers() {
  all(".drawer.open").forEach(drawer => {
    drawer.classList.remove("open");
    drawer.setAttribute("aria-hidden", "true");
  });

  const overlay = $("overlay");

  if (overlay) {
    overlay.classList.remove("open");

    setTimeout(() => {
      if (!document.querySelector(".drawer.open")) {
        overlay.hidden = true;
      }
    }, 250);
  }

  document.body.style.overflow = "";
}

/* SEARCH */

function searchProducts(query) {
  const results = $("searchResults");
  if (!results) return;

  const term = String(query || "").trim().toLowerCase();

  if (!term) {
    results.innerHTML =
      '<p class="msg">Search the AURENAR collection.</p>';
    return;
  }

  const matches = products.filter(product => {
    const searchable = [
      product.name,
      product.category,
      product.description,
      product.colour,
      product.material
    ].join(" ").toLowerCase();

    return searchable.includes(term);
  });

  results.innerHTML = matches.length
    ? matches.map(product => `
        <a class="search-result"
          href="/product.html?id=${encodeURIComponent(product.id)}">
          <span>${escapeHTML(product.name)}</span>
          <span>${money(product.price)} ↗</span>
        </a>
      `).join("")
    : '<p class="msg">No matching pieces found.</p>';
}

/* ACCOUNT — CURRENTLY A PLACEHOLDER */

function renderAccount() {
  const body = $("accountBody");
  if (!body) return;

  body.innerHTML = `
    <div class="account-panel">
      <p class="eyebrow">AURENAR ACCOUNT</p>
      <h3>Your account</h3>
      <p class="msg">Sign-in and order history will be available here.</p>

      <a
        href="/checkout.html"
        class="primary"
        style="display:block;text-align:center;margin-top:25px"
      >
        CONTINUE TO CHECKOUT
      </a>
    </div>
  `;
}

/* EVENT HANDLING */

document.addEventListener("click", event => {

  /* MENU BUTTON */

  if (event.target.closest("#menuBtn")) {
    event.preventDefault();
    toggleMobileMenu();
    return;
  }

  /* CLOSE MENU WHEN CLICKING OUTSIDE */

  const nav = $("mobileNav");

  if (
    nav &&
    nav.classList.contains("open") &&
    !event.target.closest("#mobileNav")
  ) {
    closeMobileMenu();
  }

  /* MOBILE NAVIGATION LINKS */

  const navLink = event.target.closest("#mobileNav a");

  if (navLink) {
    closeMobileMenu();
    return;
  }

  /* FILTERS */

  const filter = event.target.closest("[data-filter]");

  if (filter) {
    event.preventDefault();

    activeFilter = normalizeCategory(filter.dataset.filter || "all");

    updateFilterButtons();
    renderProducts();

    closeMobileMenu();
    return;
  }

  /* WISHLIST BUTTONS */

  const wish = event.target.closest("[data-wishlist]");

  if (wish) {
    event.preventDefault();
    event.stopPropagation();

    toggleWishlist(wish.dataset.wishlist);
    return;
  }

  const removeWish = event.target.closest("[data-remove-wish]");

  if (removeWish) {
    event.preventDefault();

    toggleWishlist(removeWish.dataset.removeWish);
    showWishlist();
    return;
  }

  /* ADD TO BAG */

  const add = event.target.closest("[data-add]");

  if (add) {
    event.preventDefault();

    addToBag(add.dataset.add);
    return;
  }

  /* QUANTITY */

  const quantity = event.target.closest("[data-quantity]");

  if (quantity) {
    event.preventDefault();

    changeQuantity(
      quantity.dataset.quantity,
      quantity.dataset.size,
      Number(quantity.dataset.change)
    );

    return;
  }

  /* REMOVE BAG ITEM */

  const removeItem = event.target.closest("[data-remove-id]");

  if (removeItem) {
    event.preventDefault();

    removeCartItem(
      removeItem.dataset.removeId,
      removeItem.dataset.removeSize
    );

    return;
  }

  /* HEADER ACTIONS */

  if (event.target.closest("#bagBtn")) {
    renderBag();
    openDrawer("bagDrawer");
    return;
  }

  if (event.target.closest("#wishlistBtn")) {
    showWishlist();
    return;
  }

  if (event.target.closest("#accountBtn")) {
    renderAccount();
    openDrawer("accountDrawer");
    return;
  }

  if (event.target.closest("#searchBtn")) {
    openDrawer("searchDrawer");

    setTimeout(() => $("searchInput")?.focus(), 250);
    return;
  }

  /* DRAWER CLOSE BUTTONS — FIXED */

  if (
    event.target.closest("[data-close]") ||
    event.target.closest("[data-close-drawer]") ||
    event.target.id === "overlay"
  ) {
    closeDrawers();
    return;
  }

  /* CHECKOUT BUTTON */

  if (event.target.closest("#checkoutButton")) {
    closeDrawers();

    if ($("checkoutDrawer")) {
      openDrawer("checkoutDrawer");
    } else {
      window.location.href = "/checkout.html";
    }

    return;
  }
});

/* SEARCH INPUT */

document.addEventListener("input", event => {
  if (event.target.id === "searchInput") {
    searchProducts(event.target.value);
  }
});

/* KEYBOARD */

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeDrawers();
    closeMobileMenu();
  }
});

/* START */

initializeMobileMenu();
updateFilterButtons();
updateBagCount();
loadProducts();
