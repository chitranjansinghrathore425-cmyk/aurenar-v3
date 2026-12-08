
import { supabase } from "./supabase.js";

/* =========================================================
   AURENAR — STOREFRONT CORE
   Cart • Wishlist • Search • Menu • Account • Checkout UI
========================================================= */

const CART_KEY = "aurenar_cart";
const WISH_KEY = "aurenar_wishlist";
const SHIPPING_FEE = 199;
const FREE_SHIPPING_LIMIT = 2500;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const money = value =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(Number(value) || 0);

function readStorage(key, fallback = []) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

function saveStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    showToast("Unable to save. Check your device storage.");
  }
}

let cart = readStorage(CART_KEY);
let wishlist = readStorage(WISH_KEY);
let products = [];
let currentUser = null;
let activeAccountMode = "login";
let searchTimer = null;

/* -------------------- TOAST -------------------- */

function showToast(message) {
  const toast = $("#toast");

  if (!toast) {
    console.info("AURENAR:", message);
    return;
  }

  toast.textContent = message;
  toast.hidden = false;
  toast.classList.add("show");

  clearTimeout(showToast.timer);

  showToast.timer = setTimeout(() => {
    toast.classList.remove("show");
  }, 2600);
}

/* -------------------- MENU & DRAWERS -------------------- */

function getMobileMenu() {
  return $("#mobileNav") || $(".mobile-nav") || $(".mobile-menu");
}

function getMenuButton() {
  return $("#menuBtn") || $(".menu-btn") || $(".menu-toggle");
}

function allDrawers() {
  return $$(".drawer");
}

function closeMobileMenu() {
  const menu = getMobileMenu();
  const button = getMenuButton();

  if (menu) {
    menu.classList.remove("open");
    menu.setAttribute("aria-hidden", "true");
    menu.hidden = true;
  }

  if (button) {
    button.setAttribute("aria-expanded", "false");
    button.setAttribute("aria-label", "Open menu");
    button.textContent = "☰";
    button.classList.remove("active");
  }

  document.body.classList.remove("menu-open");
}

function toggleMobileMenu() {
  const menu = getMobileMenu();
  const button = getMenuButton();

  if (!menu) {
    showToast("Navigation menu is unavailable.");
    return;
  }

  const isOpen = menu.classList.contains("open");

  closeDrawers();

  if (isOpen) {
    closeMobileMenu();
    return;
  }

  menu.hidden = false;
  menu.classList.add("open");
  menu.setAttribute("aria-hidden", "false");

  if (button) {
    button.textContent = "×";
    button.classList.add("active");
    button.setAttribute("aria-expanded", "true");
    button.setAttribute("aria-label", "Close menu");
  }

  document.body.classList.add("menu-open");
}

function closeDrawers() {
  allDrawers().forEach(drawer => {
    drawer.classList.remove("open");
    drawer.setAttribute("aria-hidden", "true");
  });

  const overlay = $("#overlay");

  if (overlay) {
    overlay.classList.remove("open", "show", "active");
    overlay.hidden = true;
  }

  document.body.classList.remove("drawer-open");
  document.body.style.overflow = "";
}

function openDrawer(id) {
  closeMobileMenu();

  allDrawers().forEach(drawer => {
    drawer.classList.remove("open");
    drawer.setAttribute("aria-hidden", "true");
  });

  const drawer = document.getElementById(id);

  if (!drawer) {
    showToast("This section is not available on this page.");
    return;
  }

  drawer.hidden = false;
  drawer.classList.add("open");
  drawer.setAttribute("aria-hidden", "false");

  const overlay = $("#overlay");

  if (overlay) {
    overlay.hidden = false;
    overlay.classList.add("open");
  }

  document.body.classList.add("drawer-open");
  document.body.style.overflow = "hidden";
}

function closeEverything() {
  closeDrawers();
  closeMobileMenu();
}

/* -------------------- PRODUCT HELPERS -------------------- */

function normalizeProduct(product) {
  return {
    ...product,
    id: String(product.id),
    name: product.name || "AURENAR Product",
    price: Number(product.price) || 0,
    image_url: product.image_url || "",
    images: Array.isArray(product.images) ? product.images : [],
    category: String(product.category || "").toLowerCase(),
    sizes: Array.isArray(product.sizes) ? product.sizes : [],
    slug: product.slug || ""
  };
}

function getProduct(id) {
  return products.find(product => String(product.id) === String(id));
}

/*
  Prevents "men" from matching "women".
  Supports categories such as:
  men, menswear, men's clothing, women, womenswear.
*/

function categoryMatches(productCategory, wantedCategory) {
  const category = String(productCategory || "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[_-]/g, " ")
    .trim();

  const wanted = String(wantedCategory || "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .trim();

  if (!wanted || wanted === "all") return true;

  if (wanted === "men" || wanted === "mens") {
    if (
      category.includes("women") ||
      category.includes("womens")
    ) return false;

    return (
      category === "men" ||
      category === "mens" ||
      category.includes("menswear") ||
      category.includes("mens clothing") ||
      category.includes("men clothing")
    );
  }

  if (wanted === "women" || wanted === "womens") {
    return (
      category === "women" ||
      category === "womens" ||
      category.includes("womenswear") ||
      category.includes("womens clothing") ||
      category.includes("women clothing")
    );
  }

  return category.includes(wanted);
}

function getCardProduct(element) {
  const card = element.closest(
    "[data-product-id], .product-card, .product-item, .product"
  );

  if (!card) return null;

  const id =
    card.dataset.productId ||
    card.dataset.id ||
    element.dataset.productId;

  if (id) {
    const existing = getProduct(id);
    if (existing) return existing;
  }

  const name =
    card.dataset.name ||
    $("[data-product-name]", card)?.textContent?.trim() ||
    $(".product-name", card)?.textContent?.trim() ||
    $("h2", card)?.textContent?.trim() ||
    $("h3", card)?.textContent?.trim();

  const priceText =
    card.dataset.price ||
    $("[data-product-price]", card)?.textContent ||
    $(".product-price", card)?.textContent ||
    "";

  const image =
    card.dataset.image ||
    $("img", card)?.src ||
    "";

  const price = Number(
    String(priceText).replace(/[^\d.]/g, "")
  ) || 0;

  if (!name) return null;

  return normalizeProduct({
    id: id || `local-${name.toLowerCase().replace(/\W+/g, "-")}`,
    name,
    price,
    image_url: image,
    category: card.dataset.category || ""
  });
}

function selectedSize(element) {
  const card = element.closest(
    "[data-product-id], .product-card, .product-item, .product"
  );

  if (!card) return "";

  const selected =
    $("[data-size].selected", card) ||
    $("[data-size][aria-pressed='true']", card) ||
    $("input[name='size']:checked", card) ||
    $("select[name='size']", card);

  return selected?.value || selected?.dataset?.size || "";
}

/* -------------------- CART -------------------- */

function saveCart() {
  saveStorage(CART_KEY, cart);
  renderCart();
}

function cartCount() {
  return cart.reduce(
    (sum, item) => sum + (Number(item.qty) || 1),
    0
  );
}

function cartSubtotal() {
  return cart.reduce((sum, item) => {
    const product = getProduct(item.id);
    const price = Number(item.price ?? product?.price) || 0;

    return sum + price * (Number(item.qty) || 1);
  }, 0);
}

function addToCart(product, size = "", quantity = 1) {
  if (!product) {
    showToast("Product could not be added.");
    return;
  }

  const existing = cart.find(item =>
    String(item.id) === String(product.id) &&
    String(item.size || "") === String(size || "")
  );

  if (existing) {
    existing.qty = (Number(existing.qty) || 1) + quantity;
  } else {
    cart.push({
      id: String(product.id),
      name: product.name,
      price: Number(product.price) || 0,
      image_url: product.image_url || "",
      size: size || "",
      qty: quantity
    });
  }

  saveCart();
  showToast("Added to your bag.");
}

function changeQuantity(id, size, amount) {
  const item = cart.find(entry =>
    String(entry.id) === String(id) &&
    String(entry.size || "") === String(size || "")
  );

  if (!item) return;

  item.qty = (Number(item.qty) || 1) + amount;

  if (item.qty <= 0) {
    cart = cart.filter(entry => entry !== item);
  }

  saveCart();
}

function removeFromCart(id, size) {
  cart = cart.filter(item =>
    !(
      String(item.id) === String(id) &&
      String(item.size || "") === String(size || "")
    )
  );

  saveCart();
}

function renderCart() {
  const count = cartCount();
  const badge = $("#bagCount");

  if (badge) {
    badge.textContent = count;
    badge.hidden = count === 0;
  }

  const body = $("#bagBody");
  const footer = $("#bagFoot");

  if (!body) return;

  if (!cart.length) {
    body.innerHTML = `
      <div class="empty-state">
        <p>Your bag is currently empty.</p>
        <button type="button" data-continue-shopping>
          Continue shopping
        </button>
      </div>
    `;

    if (footer) footer.innerHTML = "";
    return;
  }

  body.innerHTML = cart.map(item => {
    const product = getProduct(item.id);
    const image = item.image_url || product?.image_url || "";
    const price = Number(item.price ?? product?.price) || 0;

    return `
      <article class="bag-item">
        ${image ? `
          <img
            src="${escapeHTML(image)}"
            alt="${escapeHTML(item.name)}"
            loading="lazy"
          >
        ` : ""}

        <div class="bag-item-info">
          <h3>${escapeHTML(item.name || product?.name || "AURENAR Product")}</h3>

          ${item.size ? `<p>Size: ${escapeHTML(item.size)}</p>` : ""}

          <p>${money(price)}</p>

          <div class="bag-quantity">
            <button
              type="button"
              data-cart-minus="${escapeHTML(item.id)}"
              data-cart-size="${escapeHTML(item.size || "")}"
              aria-label="Decrease quantity"
            >−</button>

            <span>${Number(item.qty) || 1}</span>

            <button
              type="button"
              data-cart-plus="${escapeHTML(item.id)}"
              data-cart-size="${escapeHTML(item.size || "")}"
              aria-label="Increase quantity"
            >+</button>
          </div>

          <button
            type="button"
            data-cart-remove="${escapeHTML(item.id)}"
            data-cart-size="${escapeHTML(item.size || "")}"
            class="remove-item"
          >Remove</button>
        </div>
      </article>
    `;
  }).join("");

  const subtotal = cartSubtotal();
  const shipping = subtotal >= FREE_SHIPPING_LIMIT ? 0 : SHIPPING_FEE;
  const total = subtotal + shipping;

  if (footer) {
    footer.innerHTML = `
      <div class="bag-totals">
        <p>
          <span>Subtotal</span>
          <strong>${money(subtotal)}</strong>
        </p>

        <p>
          <span>Shipping</span>
          <strong>${shipping === 0 ? "Complimentary" : money(shipping)}</strong>
        </p>

        <p class="bag-total">
          <span>Total</span>
          <strong>${money(total)}</strong>
        </p>

        <small>
          ${shipping === 0
            ? "Complimentary shipping applied."
            : `Complimentary shipping on orders above ${money(FREE_SHIPPING_LIMIT)}.`}
        </small>
      </div>

      <button
        type="button"
        data-open-checkout
        class="checkout-button"
      >
        Proceed to checkout
      </button>
    `;
  }
}

/* -------------------- WISHLIST -------------------- */

function saveWishlist() {
  saveStorage(WISH_KEY, wishlist);
  renderWishlist();
}

function isWishlisted(id) {
  return wishlist.some(item => String(item.id) === String(id));
}

function toggleWishlist(product) {
  if (!product) {
    showToast("Product could not be saved.");
    return;
  }

  if (isWishlisted(product.id)) {
    wishlist = wishlist.filter(
      item => String(item.id) !== String(product.id)
    );

    showToast("Removed from wishlist.");
  } else {
    wishlist.push({
      id: String(product.id),
      name: product.name,
      price: Number(product.price) || 0,
      image_url: product.image_url || ""
    });

    showToast("Added to wishlist.");
  }

  saveWishlist();
  updateWishlistButtons();
}

function updateWishlistButtons() {
  $$("[data-wishlist], [data-wishlist-toggle]").forEach(button => {
    const card = button.closest(
      "[data-product-id], .product-card, .product-item, .product"
    );

    const id =
      button.dataset.productId ||
      card?.dataset.productId ||
      card?.dataset.id;

    if (!id) return;

    const active = isWishlisted(id);

    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
    button.setAttribute(
      "aria-label",
      active ? "Remove from wishlist" : "Add to wishlist"
    );
  });

  const count = $("#wishlistCount");

  if (count) {
    count.textContent = wishlist.length;
    count.hidden = wishlist.length === 0;
  }
}

function renderWishlist() {
  updateWishlistButtons();

  const container = $("#wishlistBody") || $("#wishlistItems");

  if (!container) return;

  if (!wishlist.length) {
    container.innerHTML = `
      <p class="empty-state">Your wishlist is empty.</p>
    `;
    return;
  }

  container.innerHTML = wishlist.map(item => `
    <article class="wishlist-item">
      ${item.image_url ? `
        <img
          src="${escapeHTML(item.image_url)}"
          alt="${escapeHTML(item.name)}"
          loading="lazy"
        >
      ` : ""}

      <div>
        <h3>${escapeHTML(item.name)}</h3>
        <p>${money(item.price)}</p>

        <button
          type="button"
          data-wish-add="${escapeHTML(item.id)}"
        >Add to bag</button>

        <button
          type="button"
          data-wish-remove="${escapeHTML(item.id)}"
        >Remove</button>
      </div>
    </article>
  `).join("");
}

/* -------------------- SEARCH -------------------- */

function openSearch() {
  openDrawer("searchDrawer");

  setTimeout(() => {
    $("#searchInput")?.focus();
  }, 100);
}

function renderSearchResults(query) {
  const container = $("#searchResults");

  if (!container) return;

  const term = query.trim().toLowerCase();

  if (!term) {
    container.innerHTML = "";
    return;
  }

  const matches = products.filter(product =>
    `${product.name} ${product.category} ${product.description || ""}`
      .toLowerCase()
      .includes(term)
  );

  if (!matches.length) {
    container.innerHTML = `
      <p class="empty-state">No products found.</p>
    `;
    return;
  }

  container.innerHTML = matches.slice(0, 20).map(product => `
    <a
      class="search-result"
      href="/product.html?id=${encodeURIComponent(product.id)}"
    >
      ${product.image_url ? `
        <img
          src="${escapeHTML(product.image_url)}"
          alt="${escapeHTML(product.name)}"
          loading="lazy"
        >
      ` : ""}

      <span>${escapeHTML(product.name)}</span>
      <strong>${money(product.price)}</strong>
    </a>
  `).join("");
}

/* -------------------- PRODUCT LOADING -------------------- */

async function loadProducts() {
  try {
    const { data, error } = await supabase
      .from("products")
      .select("*")
      .eq("is_active", true)
      .order("created_at", { ascending: false });

    if (error) throw error;

    products = (data || []).map(normalizeProduct);

    renderProductGrids();
    renderCart();
    renderWishlist();

  } catch (error) {
    console.error("AURENAR product loading:", error);
    showToast("Products could not be refreshed.");
  }
}

function renderOneProductGrid(grid, selectedFilter = "") {
  const pageCategory = grid.dataset.category ||
    document.body.dataset.category ||
    "";

  const filter = selectedFilter || pageCategory;

  let list = products;

  if (pageCategory && pageCategory !== "all") {
    list = list.filter(product =>
      categoryMatches(product.category, pageCategory)
    );
  }

  if (filter && filter !== "all") {
    list = list.filter(product =>
      categoryMatches(product.category, filter)
    );
  }

  if (!list.length) {
    grid.innerHTML = `
      <p class="empty-state">
        No products available in this collection yet.
      </p>
    `;

    return;
  }

  grid.innerHTML = list.map(product => `
    <article
      class="product-card"
      data-product-id="${escapeHTML(product.id)}"
    >
      <a
        href="/product.html?id=${encodeURIComponent(product.id)}"
        class="product-image"
      >
        ${product.image_url
          ? `
            <img
              src="${escapeHTML(product.image_url)}"
              alt="${escapeHTML(product.name)}"
              loading="lazy"
            >
          `
          : `<div class="product-image-placeholder"></div>`
        }
      </a>

      <button
        type="button"
        class="wishlist-button"
        data-wishlist-toggle
        aria-label="Add to wishlist"
      >♡</button>

      <div class="product-details">
        <a href="/product.html?id=${encodeURIComponent(product.id)}">
          <h3>${escapeHTML(product.name)}</h3>
        </a>

        <p>${money(product.price)}</p>

        <button type="button" data-add-to-cart>
          Add to bag
        </button>
      </div>
    </article>
  `).join("");
}

function renderProductGrids() {
  const grids = $$("[data-product-grid], #products");

  grids.forEach(grid => {
    renderOneProductGrid(grid);
  });

  updateWishlistButtons();
}

/* -------------------- CATEGORY FILTERS -------------------- */

function applyFilter(category) {
  const normalized = String(category || "all").toLowerCase();

  $$(".filter-button, .filter").forEach(button => {
    const value = button.dataset.filter ||
      button.dataset.category ||
      "";

    button.classList.toggle("active", value === normalized);
  });

  const grid = $("#products");

  if (!grid) return;

  renderOneProductGrid(grid, normalized);
  updateWishlistButtons();
}

/* -------------------- ACCOUNT / SUPABASE AUTH -------------------- */

function setAccountMode(mode) {
  activeAccountMode = mode === "signup" ? "signup" : "login";
  renderAccount();
}

function renderAccount() {
  const container = $("#accountBody");

  if (!container) return;

  if (currentUser) {
    container.innerHTML = `
      <div class="account-panel">
        <p>Signed in as</p>

        <strong>${escapeHTML(currentUser.email || "")}</strong>

        <button type="button" data-account-logout>
          Sign out
        </button>
      </div>
    `;

    return;
  }

  const signup = activeAccountMode === "signup";

  container.innerHTML = `
    <div class="account-panel">

      <div class="account-tabs">
        <button
          type="button"
          data-account-mode="login"
          class="${!signup ? "active" : ""}"
        >Sign in</button>

        <button
          type="button"
          data-account-mode="signup"
          class="${signup ? "active" : ""}"
        >Create account</button>
      </div>

      <form id="customerAuthForm">

        ${signup ? `
          <label>
            Full name
            <input
              name="fullName"
              type="text"
              autocomplete="name"
              required
            >
          </label>
        ` : ""}

        <label>
          Email
          <input
            name="email"
            type="email"
            autocomplete="email"
            required
          >
        </label>

        <label>
          Password
          <input
            name="password"
            type="password"
            minlength="6"
            autocomplete="${signup ? "new-password" : "current-password"}"
            required
          >
        </label>

        <button type="submit">
          ${signup ? "Create account" : "Sign in"}
        </button>

        <p id="accountMessage" role="status"></p>

      </form>
    </div>
  `;
}

async function refreshSession() {
  try {
    const { data, error } = await supabase.auth.getSession();

    if (error) throw error;

    currentUser = data.session?.user || null;
    renderAccount();

  } catch (error) {
    console.error("AURENAR session:", error);
  }
}

async function submitAccountForm(form) {
  const formData = new FormData(form);

  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  const fullName = String(formData.get("fullName") || "").trim();

  const message = $("#accountMessage");
  const submit = $('button[type="submit"]', form);

  if (submit) submit.disabled = true;

  try {
    if (activeAccountMode === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            full_name: fullName
          }
        }
      });

      if (error) throw error;

      if (data.session) {
        currentUser = data.user;
        renderAccount();
        showToast("Account created successfully.");
      } else if (message) {
        message.textContent =
          "Account created. Check your email to confirm your account.";
      }

    } else {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      currentUser = data.user;
      renderAccount();
      showToast("You are signed in.");
    }

  } catch (error) {
    if (message) {
      message.textContent = error.message || "Please try again.";
    } else {
      showToast(error.message || "Account action failed.");
    }

  } finally {
    if (submit) submit.disabled = false;
  }
}

async function logout() {
  try {
    const { error } = await supabase.auth.signOut();

    if (error) throw error;

    currentUser = null;
    renderAccount();
    showToast("Signed out.");

  } catch (error) {
    showToast(error.message || "Could not sign out.");
  }
}

/* -------------------- CHECKOUT -------------------- */

function openCheckout() {
  if (!cart.length) {
    showToast("Your bag is empty.");
    return;
  }

  openDrawer("checkoutDrawer");

  const summary = $("#checkoutSummary");

  if (summary) {
    const subtotal = cartSubtotal();
    const shipping = subtotal >= FREE_SHIPPING_LIMIT
      ? 0
      : SHIPPING_FEE;

    summary.innerHTML = `
      <p>
        Subtotal
        <strong>${money(subtotal)}</strong>
      </p>

      <p>
        Shipping
        <strong>${shipping ? money(shipping) : "Complimentary"}</strong>
      </p>

      <p>
        Total
        <strong>${money(subtotal + shipping)}</strong>
      </p>
    `;
  }
}

function handleCheckoutSubmit(event) {
  event.preventDefault();

  if (!cart.length) {
    showToast("Your bag is empty.");
    return;
  }

  showToast(
    "Checkout is not activated yet. Payment setup is still required."
  );
}

/* -------------------- UTILITIES -------------------- */

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

/* -------------------- EVENT HANDLERS -------------------- */

document.addEventListener("click", event => {
  const target = event.target;

  if (target.closest("#menuBtn, .menu-btn, .menu-toggle")) {
    event.preventDefault();
    toggleMobileMenu();
    return;
  }

  if (target.closest("[data-close-menu], .menu-close")) {
    event.preventDefault();
    closeMobileMenu();
    return;
  }

  if (target.closest("#searchBtn, [data-open-search]")) {
    event.preventDefault();
    openSearch();
    return;
  }

  if (target.closest("#bagBtn, [data-open-bag]")) {
    event.preventDefault();
    renderCart();
    openDrawer("bagDrawer");
    return;
  }

  if (target.closest("#wishlistBtn, [data-open-wishlist]")) {
    event.preventDefault();
    renderWishlist();

    if ($("#wishlistDrawer")) {
      openDrawer("wishlistDrawer");
    } else {
      showToast(
        `${wishlist.length} item(s) saved in your wishlist.`
      );
    }

    return;
  }

  if (target.closest("#accountBtn, [data-open-account]")) {
    event.preventDefault();
    renderAccount();
    openDrawer("accountDrawer");
    return;
  }

  if (target.closest("[data-close], [data-close-drawer], .drawer-close")) {
    event.preventDefault();
    closeDrawers();
    return;
  }

  if (target.closest("#overlay")) {
    closeEverything();
    return;
  }

  if (target.closest("[data-continue-shopping]")) {
    closeDrawers();
    return;
  }

  const addButton = target.closest(
    "[data-add-to-cart], [data-buy-now]"
  );

  if (addButton) {
    event.preventDefault();

    const product = getCardProduct(addButton);

    if (!product) {
      showToast("Product details are unavailable.");
      return;
    }

    const size = selectedSize(addButton);

    addToCart(product, size);

    if (addButton.matches("[data-buy-now]")) {
      openDrawer("bagDrawer");
    }

    return;
  }

  const wishButton = target.closest(
    "[data-wishlist], [data-wishlist-toggle]"
  );

  if (wishButton) {
    event.preventDefault();

    const product = getCardProduct(wishButton);

    if (product) {
      toggleWishlist(product);
    }

    return;
  }

  const minus = target.closest("[data-cart-minus]");

  if (minus) {
    changeQuantity(
      minus.dataset.cartMinus,
      minus.dataset.cartSize,
      -1
    );

    return;
  }

  const plus = target.closest("[data-cart-plus]");

  if (plus) {
    changeQuantity(
      plus.dataset.cartPlus,
      plus.dataset.cartSize,
      1
    );

    return;
  }

  const remove = target.closest("[data-cart-remove]");

  if (remove) {
    removeFromCart(
      remove.dataset.cartRemove,
      remove.dataset.cartSize
    );

    return;
  }

  const wishRemove = target.closest("[data-wish-remove]");

  if (wishRemove) {
    wishlist = wishlist.filter(
      item => String(item.id) !== String(wishRemove.dataset.wishRemove)
    );

    saveWishlist();
    return;
  }

  const wishAdd = target.closest("[data-wish-add]");

  if (wishAdd) {
    const product = getProduct(wishAdd.dataset.wishAdd) ||
      wishlist.find(
        item => String(item.id) === String(wishAdd.dataset.wishAdd)
      );

    if (product) {
      addToCart(product);
      openDrawer("bagDrawer");
    }

    return;
  }

  const checkoutButton = target.closest("[data-open-checkout]");

  if (checkoutButton) {
    openCheckout();
    return;
  }

  const filterButton = target.closest(
    "[data-filter], [data-category-filter]"
  );

  if (filterButton) {
    const category =
      filterButton.dataset.filter ||
      filterButton.dataset.categoryFilter;

    applyFilter(category);
    return;
  }

  const accountMode = target.closest("[data-account-mode]");

  if (accountMode) {
    setAccountMode(accountMode.dataset.accountMode);
    return;
  }

  if (target.closest("[data-account-logout]")) {
    logout();
    return;
  }

  if (target.closest("#mobileNav a, .mobile-nav a, .mobile-menu a")) {
    closeMobileMenu();
  }
});

document.addEventListener("submit", event => {
  if (event.target.id === "customerAuthForm") {
    event.preventDefault();
    submitAccountForm(event.target);
    return;
  }

  if (event.target.id === "checkoutForm") {
    handleCheckoutSubmit(event);
  }
});

document.addEventListener("input", event => {
  if (event.target.id === "searchInput") {
    clearTimeout(searchTimer);

    const query = event.target.value;

    searchTimer = setTimeout(() => {
      renderSearchResults(query);
    }, 180);
  }
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeEverything();
  }
});

/* -------------------- INITIALIZE -------------------- */

async function initializeStore() {
  renderCart();
  renderWishlist();
  closeMobileMenu();

  await Promise.all([
    loadProducts(),
    refreshSession()
  ]);

  try {
    supabase.auth.onAuthStateChange((_event, session) => {
      currentUser = session?.user || null;
      renderAccount();
    });
  } catch (error) {
    console.warn("Auth listener unavailable:", error);
  }

  const status = $("#productStatus");

  if (status && products.length) {
    status.textContent = "";
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initializeStore);
} else {
  initializeStore();
}
