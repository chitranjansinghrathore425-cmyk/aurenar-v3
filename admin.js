
import { supabase } from "./supabase.js";

const app = document.getElementById("app");
const BUCKET = "aurenar-media";

let products = [];
let editingId = null;
let busy = false;
let storeSettings = {};
let currentView = "dashboard";

const PRODUCT_COLUMNS =
  "id,name,price,image_url,images,colour,material,slug,category,sizes,description,is_active,created_at";

const DEFAULT_SETTINGS = {
  home: {
    title: "BEYOND THE ORDINARY",
    subtitle: "An expression of individuality.",
    heroImage: "",
    buttonText: "EXPLORE COLLECTION",
    buttonLink: "/search.html"
  },
  men: {
    title: "BUILT DIFFERENT.",
    subtitle: "Experimental streetwear. Uncompromising identity.",
    heroImage: "",
    background: "#090909",
    textColor: "#f2f0ec",
    accent: "#792b36"
  },
  women: {
    title: "UNTAMED INSTINCT",
    subtitle: "A different kind of statement.",
    heroImage: "",
    background: "#211a17",
    textColor: "#f1e7dc",
    accent: "#a88968"
  },
  themes: {
    homeBackground: "#090909",
    homeText: "#f2f0ec",
    font: "Cormorant Garamond",
    buttonStyle: "minimal"
  },
  navigation: {
    homeLabel: "Home",
    menLabel: "Men",
    womenLabel: "Women",
    discoverLabel: "Discover"
  },
  announcement: {
    text: "AURENAR — NEW COLLECTION",
    enabled: true
  }
};

const MEDIA_CATEGORIES = [
  { value: "home", label: "Homepage" },
  { value: "men", label: "Men" },
  { value: "women", label: "Women" },
  { value: "products", label: "Products" },
  { value: "editorial", label: "Editorial" }
];

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function money(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(Number(value) || 0);
}

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function notice(text, id = "notice") {
  const element = document.getElementById(id);
  if (element) element.textContent = text;
}

function showLogin(message = "") {
  app.innerHTML = `
    <section class="admin-login">
      <div class="admin-login-inner">
        <p class="eyebrow">AURENAR / PRIVATE ACCESS</p>
        <h1>Admin Studio</h1>
        <p class="admin-muted">Store management portal.</p>
        <form id="loginForm" class="admin-form">
          <label>EMAIL ADDRESS
            <input id="email" type="email" autocomplete="username" required>
          </label>
          <label>PASSWORD
            <input id="password" type="password" autocomplete="current-password" required>
          </label>
          <button class="primary-btn" id="loginButton" type="submit">SIGN IN</button>
          <p id="loginMessage" class="form-message" role="status">${esc(message)}</p>
        </form>
      </div>
    </section>
  `;

  document.getElementById("loginForm").addEventListener("submit", login);
}

async function login(event) {
  event.preventDefault();

  const button = document.getElementById("loginButton");
  const message = document.getElementById("loginMessage");

  button.disabled = true;
  button.textContent = "SIGNING IN...";
  message.textContent = "";

  try {
    const { error } = await supabase.auth.signInWithPassword({
      email: document.getElementById("email").value.trim(),
      password: document.getElementById("password").value
    });

    if (error) throw error;
    await checkAdmin();
  } catch (error) {
    message.textContent = error.message || "Login failed.";
    button.disabled = false;
    button.textContent = "SIGN IN";
  }
}

async function checkAdmin() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;

  const user = data.session?.user;
  if (!user) {
    showLogin();
    return;
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id,role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || profile?.role !== "admin") {
    await supabase.auth.signOut();
    showLogin(
      profileError
        ? "Could not verify admin access: " + profileError.message
        : "This account does not have admin access."
    );
    return;
  }

  await loadSettings();
  await showDashboard();
}

async function loadSettings() {
  const { data, error } = await supabase
    .from("site_settings")
    .select("settings")
    .eq("id", "storefront")
    .maybeSingle();

  if (error) {
    console.warn("Settings could not be loaded:", error.message);
    storeSettings = structuredClone(DEFAULT_SETTINGS);
    return;
  }

  storeSettings = structuredClone(DEFAULT_SETTINGS);

  for (const section of Object.keys(DEFAULT_SETTINGS)) {
    storeSettings[section] = {
      ...DEFAULT_SETTINGS[section],
      ...(data?.settings?.[section] || {})
    };
  }
}

async function showDashboard() {
  currentView = "dashboard";

  app.innerHTML = `
    <section class="admin-page">
      <header class="admin-top">
        <div>
          <p class="eyebrow">AURENAR / CONTROL ROOM</p>
          <h1>Admin Studio</h1>
          <p class="admin-muted">Manage your collections and storefront.</p>
        </div>
        <button class="secondary-btn" id="logout">SIGN OUT</button>
      </header>

      <div class="admin-grid">
        <div class="admin-stat">
          <span class="admin-muted">TOTAL PRODUCTS</span>
          <strong id="totalCount">—</strong>
        </div>
        <div class="admin-stat">
          <span class="admin-muted">ACTIVE PRODUCTS</span>
          <strong id="activeCount">—</strong>
        </div>
        <div class="admin-stat">
          <span class="admin-muted">ARCHIVED PRODUCTS</span>
          <strong id="archivedCount">—</strong>
        </div>
      </div>

      <div class="admin-heading">
        <div>
          <p class="eyebrow">COLLECTION MANAGEMENT</p>
          <h2>Products</h2>
        </div>
        <button class="primary-btn" id="addProduct">ADD PRODUCT</button>
      </div>

      <div class="admin-heading">
        <button class="secondary-btn" id="openSettings">WEBSITE SETTINGS</button>
        <button class="secondary-btn" id="openMedia">MEDIA LIBRARY</button>
      </div>

      <div class="admin-heading">
        <div>
          <p class="admin-muted">All products, including archived products.</p>
        </div>
        <select id="productFilter" aria-label="Filter products">
          <option value="all">All products</option>
          <option value="active">Active only</option>
          <option value="archived">Archived only</option>
        </select>
      </div>

      <p id="dashboardMessage" class="form-message" role="status"></p>
      <div id="productList"><p class="admin-muted">Loading products...</p></div>
    </section>
  `;

  document.getElementById("logout").onclick = logout;
  document.getElementById("addProduct").onclick = () => showProductForm();
  document.getElementById("openSettings").onclick = renderSettings;
  document.getElementById("openMedia").onclick = showMediaLibrary;
  document.getElementById("productFilter").onchange = renderProducts;

  await loadProducts();
}

async function loadProducts() {
  const list = document.getElementById("productList");
  if (!list) return;

  list.innerHTML = '<p class="admin-muted">Loading products...</p>';

  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_COLUMNS)
    .order("created_at", { ascending: false });

  if (error) {
    list.innerHTML = `<p class="form-message">Could not load products: ${esc(error.message)}</p>`;
    return;
  }

  products = data || [];

  const total = document.getElementById("totalCount");
  const active = document.getElementById("activeCount");
  const archived = document.getElementById("archivedCount");

  if (total) total.textContent = products.length;
  if (active) active.textContent = products.filter(p => p.is_active).length;
  if (archived) archived.textContent = products.filter(p => !p.is_active).length;

  renderProducts();
}

function renderProducts() {
  const list = document.getElementById("productList");
  if (!list) return;

  const filter = document.getElementById("productFilter")?.value || "all";

  const visible = products.filter(product => {
    if (filter === "active") return product.is_active;
    if (filter === "archived") return !product.is_active;
    return true;
  });

  if (!visible.length) {
    list.innerHTML = `
      <div class="admin-empty">
        <p>No products in this view.</p>
        <button class="primary-btn" id="emptyAdd">ADD PRODUCT</button>
      </div>
    `;
    document.getElementById("emptyAdd").onclick = () => showProductForm();
    return;
  }

  list.innerHTML = `
    <div class="admin-products">
      ${visible.map(product => {
        const images = Array.isArray(product.images) ? product.images : [];
        const image = product.image_url || images[0] || "";

        return `
          <article class="admin-product">
            <div class="admin-product-image">
              ${image
                ? `<img src="${esc(image)}" alt="${esc(product.name)}" loading="lazy">`
                : "<span>AURENAR</span>"}
            </div>
            <div class="admin-product-info">
              <h3>${esc(product.name)}</h3>
              <p>${money(product.price)}</p>
              <small>${esc(product.category || "men")} · ${esc(product.colour || "Colour not set")}</small>
              <p><span class="status ${product.is_active ? "" : "archived"}">${product.is_active ? "Active" : "Archived"}</span></p>
              <div class="admin-product-actions">
                <button class="secondary-btn" data-edit="${esc(product.id)}">EDIT</button>
                <button class="secondary-btn" data-archive="${esc(product.id)}">
                  ${product.is_active ? "ARCHIVE" : "RESTORE"}
                </button>
              </div>
            </div>
          </article>
        `;
      }).join("")}
    </div>
  `;

  list.querySelectorAll("[data-edit]").forEach(button => {
    button.onclick = () => {
      const product = products.find(p => String(p.id) === button.dataset.edit);
      if (product) showProductForm(product);
    };
  });

  list.querySelectorAll("[data-archive]").forEach(button => {
    button.onclick = () => toggleArchive(button.dataset.archive);
  });
}

async function toggleArchive(id) {
  const product = products.find(p => String(p.id) === String(id));
  if (!product) return;

  const nextState = !product.is_active;
  const action = nextState ? "restore" : "archive";

  if (!confirm(`${action === "archive" ? "Hide" : "Restore"} "${product.name}" ${action === "archive" ? "from" : "to"} the storefront?`)) return;

  const { error } = await supabase
    .from("products")
    .update({ is_active: nextState })
    .eq("id", id);

  if (error) {
    alert("Could not update product: " + error.message);
    return;
  }

  await loadProducts();
}

function showProductForm(product = null) {
  currentView = "product";
  editingId = product?.id ?? null;

  const sizes = Array.isArray(product?.sizes) ? product.sizes.join(", ") : "S, M, L, XL";
  const images = Array.isArray(product?.images) ? product.images : [];
  const initialImages = [...new Set([product?.image_url, ...images].filter(Boolean))];

  app.innerHTML = `
    <section class="admin-page">
      <header class="admin-top">
        <div>
          <p class="eyebrow">AURENAR / PRODUCT MANAGEMENT</p>
          <h1>${product ? "Edit Product" : "New Product"}</h1>
        </div>
        <button class="secondary-btn" id="back">DASHBOARD</button>
      </header>

      <section class="admin-form-wrap">
        <form id="productForm" class="admin-form">
          <label>PRODUCT NAME
            <input name="name" maxlength="150" required value="${esc(product?.name || "")}">
          </label>

          <div class="settings-grid">
            <label>PRICE (INR)
              <input name="price" type="number" min="0" step="0.01" required value="${product?.price ?? ""}">
            </label>
            <label>COLLECTION
              <select name="category">
                ${["men", "women", "unisex"].map(value =>
                  `<option value="${value}" ${(product?.category || "men").toLowerCase() === value ? "selected" : ""}>${value.toUpperCase()}</option>`
                ).join("")}
              </select>
            </label>
          </div>

          <div class="settings-grid">
            <label>COLOUR
              <input name="colour" value="${esc(product?.colour || "")}" placeholder="Washed Black">
            </label>
            <label>MATERIAL
              <input name="material" value="${esc(product?.material || "")}" placeholder="Cotton, denim, fleece...">
            </label>
          </div>

          <label>PRODUCT SLUG
            <input name="slug" value="${esc(product?.slug || "")}" placeholder="washed-black-oversized-tee">
          </label>

          <label>PRODUCT IMAGE URLS
            <textarea name="images" rows="5" placeholder="Paste one image URL per line">${esc(initialImages.join("\n"))}</textarea>
          </label>

          <label>OR UPLOAD MULTIPLE IMAGES FROM YOUR PHONE
            <input name="imageFiles" type="file" accept="image/jpeg,image/png,image/webp" multiple>
          </label>
          <p class="admin-muted">Images will be uploaded to your existing Supabase bucket: ${BUCKET}/products. Maximum 8 MB per image.</p>

          <label>SIZES
            <input name="sizes" value="${esc(sizes)}" placeholder="S, M, L, XL">
          </label>

          <label>DESCRIPTION
            <textarea name="description" rows="5">${esc(product?.description || "")}</textarea>
          </label>

          <label class="checkbox-label">
            <input name="is_active" type="checkbox" ${product?.is_active !== false ? "checked" : ""}>
            SHOW PRODUCT ON STOREFRONT
          </label>

          <p id="formMessage" class="form-message" role="status"></p>
          <button class="primary-btn" id="saveProduct" type="submit">
            ${product ? "SAVE CHANGES" : "CREATE PRODUCT"}
          </button>
        </form>
      </section>
    </section>
  `;

  document.getElementById("back").onclick = showDashboard;
  document.getElementById("productForm").onsubmit = saveProduct;
}

async function uploadProductImages(files) {
  const urls = [];

  for (const file of files) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      throw new Error(`${file.name}: use JPG, PNG or WebP.`);
    }

    if (file.size > 8 * 1024 * 1024) {
      throw new Error(`${file.name}: image exceeds 8 MB.`);
    }

    const safeName = file.name
      .normalize("NFKD")
      .replace(/[^a-zA-Z0-9._-]/g, "-")
      .replace(/-+/g, "-");

    const path = `products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;

    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(path, file, {
        cacheControl: "3600",
        contentType: file.type,
        upsert: false
      });

    if (error) throw error;

    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
    urls.push(data.publicUrl);
  }

  return urls;
}

async function saveProduct(event) {
  event.preventDefault();
  if (busy) return;

  const form = event.currentTarget;
  const button = document.getElementById("saveProduct");
  const message = document.getElementById("formMessage");
  const data = new FormData(form);

  const name = String(data.get("name") || "").trim();
  const price = Number(data.get("price"));
  const category = String(data.get("category") || "men");
  const slug = slugify(data.get("slug") || name);

  if (!name || !Number.isFinite(price) || price < 0) {
    message.textContent = "Enter a valid product name and price.";
    return;
  }

  const manualImages = String(data.get("images") || "")
    .split(/\n/)
    .map(value => value.trim())
    .filter(Boolean);

  for (const image of manualImages) {
    try {
      const url = new URL(image);
      if (!["https:", "http:"].includes(url.protocol)) throw new Error();
    } catch {
      message.textContent = "One of your image URLs is invalid.";
      return;
    }
  }

  busy = true;
  button.disabled = true;
  button.textContent = "SAVING PRODUCT...";
  message.textContent = "Saving product and uploading images...";

  try {
    const files = Array.from(data.getAll("imageFiles")).filter(file => file.size > 0);
    const uploadedImages = await uploadProductImages(files);
    const allImages = [...new Set([...manualImages, ...uploadedImages])];

    const payload = {
      name,
      price,
      category,
      image_url: allImages[0] || null,
      images: allImages,
      colour: String(data.get("colour") || "").trim() || null,
      material: String(data.get("material") || "").trim() || null,
      slug: slug || null,
      sizes: String(data.get("sizes") || "")
        .split(",").map(value => value.trim()).filter(Boolean),
      description: String(data.get("description") || "").trim() || null,
      is_active: data.get("is_active") === "on"
    };

    if (!payload.sizes.length) payload.sizes = ["S", "M", "L", "XL"];

    const result = editingId !== null
      ? await supabase.from("products").update(payload).eq("id", editingId).select("id")
      : await supabase.from("products").insert(payload).select("id");

    if (result.error) throw result.error;
    if (!result.data?.length) throw new Error("No product saved. Check admin permissions.");

    editingId = null;
    await showDashboard();
  } catch (error) {
    message.textContent = error.message || "Could not save product.";
    button.disabled = false;
    button.textContent = editingId !== null ? "SAVE CHANGES" : "CREATE PRODUCT";
  } finally {
    busy = false;
  }
}

function showMediaLibrary() {
  currentView = "media";

  app.innerHTML = `
    <section class="admin-page">
      <header class="admin-top">
        <div>
          <p class="eyebrow">AURENAR / ASSETS</p>
          <h1>Media Library</h1>
          <p class="admin-muted">Upload and manage campaign and product images.</p>
        </div>
        <button class="secondary-btn" id="back">DASHBOARD</button>
      </header>

      <section class="admin-form-wrap">
        <form id="mediaForm" class="admin-form">
          <label>IMAGE CATEGORY
            <select id="mediaCategory">
              ${MEDIA_CATEGORIES.map(item => `<option value="${item.value}">${item.label}</option>`).join("")}
            </select>
          </label>
          <label>CHOOSE IMAGES
            <input id="mediaFiles" type="file" accept="image/jpeg,image/png,image/webp" multiple>
          </label>
          <button class="primary-btn" id="uploadMedia" type="submit">UPLOAD IMAGES</button>
          <p id="mediaStatus" class="form-message" role="status"></p>
        </form>
      </section>

      <section class="admin-form-wrap">
        <h2>Uploaded Images</h2>
        <div id="mediaGrid" class="media-grid"></div>
      </section>
    </section>
  `;

  document.getElementById("back").onclick = showDashboard;
  document.getElementById("mediaCategory").onchange = loadMedia;
  document.getElementById("mediaForm").onsubmit = uploadMedia;
  loadMedia();
}

async function loadMedia() {
  const category = document.getElementById("mediaCategory").value;
  const grid = document.getElementById("mediaGrid");
  const status = document.getElementById("mediaStatus");

  grid.innerHTML = "";
  status.textContent = "Loading images...";

  const { data, error } = await supabase.storage
    .from(BUCKET)
    .list(category, {
      limit: 100,
      sortBy: { column: "created_at", order: "desc" }
    });

  if (error) {
    status.textContent = "Could not load images: " + error.message;
    return;
  }

  const files = (data || []).filter(file =>
    file.name && /\.(jpe?g|png|webp)$/i.test(file.name)
  );

  status.textContent = `${files.length} image(s) found.`;

  for (const file of files) {
    const path = `${category}/${file.name}`;
    const { data: urlData } = supabase.storage.from(BUCKET).getPublicUrl(path);

    const card = document.createElement("article");
    card.className = "media-card";

    const image = document.createElement("img");
    image.src = urlData.publicUrl;
    image.alt = file.name;
    image.loading = "lazy";

    const name = document.createElement("p");
    name.textContent = file.name;

    const copy = document.createElement("button");
    copy.className = "secondary-btn";
    copy.type = "button";
    copy.textContent = "COPY URL";
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(urlData.publicUrl);
        status.textContent = "Image URL copied.";
      } catch {
        window.prompt("Copy image URL:", urlData.publicUrl);
      }
    };

    card.append(image, name, copy);
    grid.append(card);
  }
}

async function uploadMedia(event) {
  event.preventDefault();

  const files = Array.from(document.getElementById("mediaFiles").files || []);
  const category = document.getElementById("mediaCategory").value;
  const button = document.getElementById("uploadMedia");
  const status = document.getElementById("mediaStatus");

  if (!files.length) {
    status.textContent = "Choose at least one image.";
    return;
  }

  button.disabled = true;
  let uploaded = 0;
  const failures = [];

  try {
    for (const file of files) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
        failures.push(`${file.name}: unsupported format`);
        continue;
      }

      if (file.size > 8 * 1024 * 1024) {
        failures.push(`${file.name}: exceeds 8 MB`);
        continue;
      }

      const safeName = file.name
        .normalize("NFKD")
        .replace(/[^a-zA-Z0-9._-]/g, "-")
        .replace(/-+/g, "-");

      const path = `${category}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${safeName}`;

      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(path, file, {
          cacheControl: "3600",
          contentType: file.type,
          upsert: false
        });

      if (error) failures.push(`${file.name}: ${error.message}`);
      else uploaded++;
    }

    document.getElementById("mediaFiles").value = "";
    await loadMedia();

    status.textContent =
      `${uploaded} image(s) uploaded.` +
      (failures.length ? " Issues: " + failures.join(" | ") : "");
  } catch (error) {
    status.textContent = "Upload failed: " + error.message;
  } finally {
    button.disabled = false;
  }
}

function renderSettings() {
  currentView = "settings";

  const s = storeSettings;

  app.innerHTML = `
    <section class="admin-page">
      <header class="admin-top">
        <div>
          <p class="eyebrow">AURENAR / STOREFRONT</p>
          <h1>Website Settings</h1>
        </div>
        <button class="secondary-btn" id="back">DASHBOARD</button>
      </header>

      <section class="admin-form-wrap">
        <h2>Homepage</h2>
        <div class="admin-form">
          ${settingInput("home","title","Hero heading",s.home.title)}
          ${settingArea("home","subtitle","Hero subtitle",s.home.subtitle)}
          ${settingInput("home","heroImage","Hero image URL",s.home.heroImage)}
          ${settingInput("home","buttonText","Button text",s.home.buttonText)}
          ${settingInput("home","buttonLink","Button link",s.home.buttonLink)}
        </div>
      </section>

      <section class="admin-form-wrap">
        <h2>Men's Collection</h2>
        <div class="admin-form">
          ${settingInput("men","title","Heading",s.men.title)}
          ${settingArea("men","subtitle","Subtitle",s.men.subtitle)}
          ${settingInput("men","heroImage","Hero image URL",s.men.heroImage)}
          ${settingInput("men","background","Background colour",s.men.background)}
          ${settingInput("men","textColor","Text colour",s.men.textColor)}
          ${settingInput("men","accent","Accent colour",s.men.accent)}
        </div>
      </section>

      <section class="admin-form-wrap">
        <h2>Women's Collection</h2>
        <div class="admin-form">
          ${settingInput("women","title","Heading",s.women.title)}
          ${settingArea("women","subtitle","Subtitle",s.women.subtitle)}
          ${settingInput("women","heroImage","Hero image URL",s.women.heroImage)}
          ${settingInput("women","background","Background colour",s.women.background)}
          ${settingInput("women","textColor","Text colour",s.women.textColor)}
          ${settingInput("women","accent","Accent colour",s.women.accent)}
        </div>
      </section>

      <section class="admin-form-wrap">
        <h2>Announcement Bar</h2>
        <div class="admin-form">
          ${settingInput("announcement","text","Announcement text",s.announcement.text)}
          <label class="checkbox-label">
            <input type="checkbox" data-section="announcement" data-key="enabled" ${s.announcement.enabled ? "checked" : ""}>
            SHOW ANNOUNCEMENT
          </label>
        </div>
      </section>

      <p id="settingsMessage" class="form-message" role="status"></p>
      <button class="primary-btn" id="saveSettings">SAVE ALL SETTINGS</button>
    </section>
  `;

  document.getElementById("back").onclick = showDashboard;

  app.querySelectorAll("[data-section][data-key]").forEach(input => {
    const eventName = input.type === "checkbox" ? "change" : "input";

    input.addEventListener(eventName, () => {
      const section = input.dataset.section;
      const key = input.dataset.key;
      storeSettings[section][key] =
        input.type === "checkbox" ? input.checked : input.value;
    });
  });

  document.getElementById("saveSettings").onclick = saveSettings;
}

function settingInput(section, key, label, value) {
  return `
    <label>${esc(label.toUpperCase())}
      <input data-section="${section}" data-key="${key}" value="${esc(value || "")}">
    </label>
  `;
}

function settingArea(section, key, label, value) {
  return `
    <label>${esc(label.toUpperCase())}
      <textarea rows="3" data-section="${section}" data-key="${key}">${esc(value || "")}</textarea>
    </label>
  `;
}

async function saveSettings() {
  const button = document.getElementById("saveSettings");
  const message = document.getElementById("settingsMessage");

  if (busy) return;

  busy = true;
  button.disabled = true;
  button.textContent = "SAVING...";

  try {
    const { data, error } = await supabase
      .from("site_settings")
      .upsert({
        id: "storefront",
        settings: storeSettings,
        updated_at: new Date().toISOString()
      }, { onConflict: "id" })
      .select("id");

    if (error) throw error;
    if (!data?.length) throw new Error("Settings were not saved.");

    message.textContent = "Settings saved successfully.";
  } catch (error) {
    message.textContent = "Save failed: " + error.message;
  } finally {
    busy = false;
    button.disabled = false;
    button.textContent = "SAVE ALL SETTINGS";
  }
}

async function logout() {
  const { error } = await supabase.auth.signOut();

  if (error) {
    alert("Sign out failed: " + error.message);
    return;
  }

  products = [];
  editingId = null;
  showLogin();
}

async function start() {
  if (!app) return;

  try {
    await checkAdmin();
  } catch (error) {
    console.error(error);
    showLogin(error.message || "Unable to start admin.");
  }
}

start();
