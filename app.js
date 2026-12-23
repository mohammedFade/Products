(() => {
  "use strict";

  const DB_NAME = "fadi-solar-db";
  const DB_VERSION = 1;
  const SETTINGS_KEY = "main";
  const DEMO_DATA_KEY = "demo-data-v1";
  const DEMO_IMAGES_KEY = "demo-images-v1";
  const DEFAULT_RATE = 3620;
  const DEMO_PRODUCTS = [
    { id: "demo-inverter-go-green-4kw-24v", name: "Go Green 4kW 24V", type: "إنفرترات", price: 545, image: "https://gogreen-solarsolutions.com/wp-content/uploads/2025/08/invc2.png" },
    { id: "demo-inverter-go-green-6-5kw-48v", name: "Go Green 6.5 Pro kW 48V", type: "إنفرترات", price: 895, image: "https://gogreen-solarsolutions.com/wp-content/uploads/2025/08/6000W-pro-car.png" },
    { id: "demo-inverter-felicity-6kw-48v", name: "Felicity 6kW 48V", type: "إنفرترات", price: 1345, image: "https://www.felicitysolar.com.au/wp-content/uploads/2025/08/IVEM6048-II-3-1.png" },
    { id: "demo-inverter-felicity-12kw-48v", name: "Felicity 12kW 48V", type: "إنفرترات", price: 2470, image: "https://images.squarespace-cdn.com/content/v1/68ff7201d230b34af18709ed/a974b152-bbf9-4381-9909-44a2ba8d850e/IVEM12048-II.488.png?format=1500w" },
    { id: "demo-battery-go-green-5kw-24v", name: "Go Green 5kW 24V", type: "بطاريات", price: 2150, image: "https://gogreen-solarsolutions.com/wp-content/uploads/2025/08/Untitled-design-3-2.png" },
    { id: "demo-battery-go-green-10kw-48v", name: "Go Green 10kW 48V", type: "بطاريات", price: 3730, image: "https://gogreen-solarsolutions.com/wp-content/uploads/2025/08/Untitled-design-4-3.png" },
    { id: "demo-battery-go-green-16kw-48v", name: "Go Green 16kW 48V", type: "بطاريات", price: 4550, image: "https://gogreen-solarsolutions.com/wp-content/uploads/2026/09/Screenshot-2026-09-15-123910.png" },
    { id: "demo-battery-felicity-5kw-48v", name: "Felicity 5kW 48V", type: "بطاريات", price: 2385, image: "https://www.felicitysolar.com/wp-content/uploads/2025/05/LPBF48100-A.424.png" },
    { id: "demo-battery-felicity-10kw-48v", name: "Felicity 10kW 48V", type: "بطاريات", price: 4155, image: "https://www.felicitysolar.com/wp-content/uploads/2025/05/LPBF48200.443.png" },
    { id: "demo-battery-felicity-15kw-48v", name: "Felicity 15kW 48V", type: "بطاريات", price: 5110, image: "https://www.felicitysolar.com/wp-content/uploads/2025/05/LPBF48300-II.266.png" }
  ];
  const screens = ["prices", "products", "settings"];
  const priceSorts = new Map();
  const productNameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
  let database;
  let products = [];
  let settings = { exchangeRate: DEFAULT_RATE, exchangeUpdatedAt: 0 };
  let imageData = "";
  let deferredInstallPrompt = null;
  let toastTimer;

  const byId = (id) => document.getElementById(id);
  const makeRequest = (request) => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("تعذر تنفيذ طلب قاعدة البيانات."));
  });

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("products")) {
          db.createObjectStore("products", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("settings")) {
          db.createObjectStore("settings", { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("تعذر فتح قاعدة البيانات."));
      request.onblocked = () => reject(new Error("قاعدة البيانات مشغولة في نافذة أخرى."));
    });
  }

  async function loadData() {
    const tx = database.transaction(["products", "settings"], "readonly");
    const productRequest = tx.objectStore("products").getAll();
    const settingsRequest = tx.objectStore("settings").get(SETTINGS_KEY);
    const seedRequest = tx.objectStore("settings").get(DEMO_DATA_KEY);
    const demoImagesRequest = tx.objectStore("settings").get(DEMO_IMAGES_KEY);
    const [savedProducts, savedSettings, seedMarker, demoImagesMarker] = await Promise.all([
      makeRequest(productRequest),
      makeRequest(settingsRequest),
      makeRequest(seedRequest),
      makeRequest(demoImagesRequest)
    ]);
    products = savedProducts;
    settings = savedSettings || { exchangeRate: DEFAULT_RATE, exchangeUpdatedAt: 0 };
    if (seedMarker) {
      if (!savedSettings) await saveSettings(settings);
      if (!demoImagesMarker) {
        const demoImages = new Map(DEMO_PRODUCTS.map((product) => [product.id, product.image]));
        const updatedProducts = [];
        products = products.map((product) => {
          const demoImage = demoImages.get(product.id);
          if (demoImage && !product.image) {
            const updatedProduct = { ...product, image: demoImage };
            updatedProducts.push(updatedProduct);
            return updatedProduct;
          }
          return product;
        });
        const imageTx = database.transaction(["products", "settings"], "readwrite");
        for (const product of updatedProducts) imageTx.objectStore("products").put(product);
        imageTx.objectStore("settings").put({ key: DEMO_IMAGES_KEY, initializedAt: Date.now() });
        await transactionDone(imageTx);
      }
      return;
    }

    const existingProducts = new Set(products.map((product) =>
      `${product.type}\u0000${product.name.trim().toLocaleLowerCase()}`
    ));
    const now = Date.now();
    const demoProducts = DEMO_PRODUCTS
      .filter((product) => !existingProducts.has(`${product.type}\u0000${product.name.toLocaleLowerCase()}`))
      .map((product) => ({ ...product, updatedAt: now }));
    const seedTx = database.transaction(["products", "settings"], "readwrite");
    const productStore = seedTx.objectStore("products");
    const settingsStore = seedTx.objectStore("settings");
    for (const product of demoProducts) productStore.put(product);
    settings = { exchangeRate: DEFAULT_RATE, exchangeUpdatedAt: now, key: SETTINGS_KEY };
    settingsStore.put(settings);
    settingsStore.put({ key: DEMO_DATA_KEY, initializedAt: now });
    settingsStore.put({ key: DEMO_IMAGES_KEY, initializedAt: now });
    await transactionDone(seedTx);
    products = [...products, ...demoProducts];
  }

  function transactionDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("تعذر حفظ البيانات."));
      tx.onabort = () => reject(tx.error || new Error("تم إلغاء حفظ البيانات."));
    });
  }

  async function saveProduct(product) {
    const tx = database.transaction("products", "readwrite");
    tx.objectStore("products").put(product);
    await transactionDone(tx);
  }

  async function deleteProduct(id) {
    const tx = database.transaction("products", "readwrite");
    tx.objectStore("products").delete(id);
    await transactionDone(tx);
  }

  async function saveSettings(nextSettings) {
    const tx = database.transaction("settings", "readwrite");
    tx.objectStore("settings").put({ ...nextSettings, key: SETTINGS_KEY });
    await transactionDone(tx);
    settings = { ...nextSettings, key: SETTINGS_KEY };
  }

  function positiveNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : null;
  }

  function formatMoney(value) {
    const truncated = Math.trunc((value + Number.EPSILON) * 100) / 100;
    return new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(truncated);
  }

  function decimalParts(value) {
    const [coefficient, exponentPart] = String(value).toLowerCase().split("e");
    const exponent = exponentPart ? Number(exponentPart) : 0;
    const [whole, fraction = ""] = coefficient.split(".");
    let digits = `${whole}${fraction}`.replace(/^0+(?=\d)/, "");
    let scale = fraction.length - exponent;
    if (scale < 0) {
      digits += "0".repeat(-scale);
      scale = 0;
    }
    return { value: BigInt(digits || "0"), scale };
  }

  function convertedPriceInCents(price, exchangeRate) {
    const amount = decimalParts(price);
    const rate = decimalParts(exchangeRate);
    return (amount.value * rate.value * 102n) / (10n ** BigInt(amount.scale + rate.scale));
  }

  function formatCents(cents) {
    const whole = (cents / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const fractional = (cents % 100n).toString().padStart(2, "0").replace(/0+$/, "");
    return fractional ? `${whole}.${fractional}` : whole;
  }

  function displayDate(timestamp) {
    if (!timestamp) return "—";
    const date = new Date(timestamp);
    const day = String(date.getDate()).padStart(2, "0");
    const month = String(date.getMonth() + 1).padStart(2, "0");
    return `${day}/${month}/${date.getFullYear()}`;
  }

  function productDate(product) {
    return Math.max(product.updatedAt || 0, settings.exchangeUpdatedAt || 0);
  }

  function latestDate() {
    return products.reduce((latest, product) => Math.max(latest, productDate(product)), settings.exchangeUpdatedAt || 0);
  }

  function createPhoto(product, className) {
    if (product.image) {
      const image = document.createElement("img");
      image.className = `product-photo ${className || ""}`.trim();
      image.src = product.image;
      image.alt = "";
      return image;
    }
    const placeholder = document.createElement("div");
    placeholder.className = `product-photo photo-placeholder ${className || ""}`.trim();
    placeholder.textContent = "صورة المنتج";
    return placeholder;
  }

  function createPriceRow(product) {
    const row = document.createElement("tr");
    const photoCell = document.createElement("td");
    photoCell.append(createPhoto(product, "price-thumb"));
    const infoCell = document.createElement("td");
    const name = document.createElement("h3");
    name.className = "price-name";
    name.textContent = product.name;
    infoCell.append(name);
    const priceCell = document.createElement("td");
    const price = document.createElement("p");
    price.className = "price-value";
    price.textContent = formatCents(convertedPriceInCents(product.price, settings.exchangeRate));
    const currency = document.createElement("span");
    currency.className = "price-currency";
    currency.textContent = "جنيه";
    priceCell.append(price, currency);
    row.append(photoCell, infoCell, priceCell);
    return row;
  }

  function renderPriceRows(body, items, sort) {
    const sortedItems = [...items].sort((first, second) => {
      const comparison = sort.field === "price"
        ? first.price - second.price
        : productNameCollator.compare(first.name, second.name);
      return sort.direction === "asc" ? comparison : -comparison;
    });
    body.replaceChildren();
    for (const product of sortedItems) body.append(createPriceRow(product));
  }

  function renderPrices() {
    const list = byId("prices-list");
    list.replaceChildren();
    byId("prices-empty").hidden = products.length > 0;
    byId("prices-updated").textContent = `آخر تحديث: ${displayDate(latestDate())}`;
    const typeOrder = ["إنفرترات", "بطاريات", "ألواح شمسية"];
    const groups = new Map();
    for (const product of products) {
      if (!groups.has(product.type)) groups.set(product.type, []);
      groups.get(product.type).push(product);
    }

    for (const [index, type] of typeOrder.entries()) {
      const items = groups.get(type);
      if (!items || items.length === 0) continue;

      const group = document.createElement("section");
      group.className = "price-group";
      const groupHeader = document.createElement("div");
      groupHeader.className = "price-group-header";
      const heading = document.createElement("h2");
      heading.className = "price-group-title";
      heading.id = `price-group-${index}`;
      heading.textContent = type;

      const sort = priceSorts.get(type) || { field: "name", direction: "asc" };
      const sortControls = document.createElement("div");
      sortControls.className = "price-sort-controls";
      const fieldSelect = document.createElement("select");
      fieldSelect.className = "price-sort-select";
      fieldSelect.setAttribute("aria-label", `ترتيب ${type} حسب`);
      for (const [value, label] of [["name", "الاسم"], ["price", "السعر"]]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        fieldSelect.append(option);
      }
      fieldSelect.value = sort.field;
      const directionButton = document.createElement("button");
      directionButton.type = "button";
      directionButton.className = "price-sort-direction";
      const updateDirectionLabel = () => {
        directionButton.textContent = sort.direction === "asc" ? "تصاعدي" : "تنازلي";
        const nextDirection = sort.direction === "asc" ? "تنازلي" : "تصاعدي";
        directionButton.setAttribute("aria-label", `تغيير اتجاه الترتيب إلى ${nextDirection}`);
      };
      updateDirectionLabel();
      sortControls.append(fieldSelect, directionButton);
      groupHeader.append(heading, sortControls);

      const table = document.createElement("table");
      table.className = "price-table";
      table.setAttribute("aria-labelledby", heading.id);
      const head = document.createElement("thead");
      const headerRow = document.createElement("tr");
      for (const label of ["الصورة", "المنتج", "السعر بالجنيه"]) {
        const cell = document.createElement("th");
        cell.scope = "col";
        cell.textContent = label;
        headerRow.append(cell);
      }
      head.append(headerRow);
      const body = document.createElement("tbody");
      renderPriceRows(body, items, sort);
      fieldSelect.addEventListener("change", () => {
        sort.field = fieldSelect.value;
        priceSorts.set(type, sort);
        renderPriceRows(body, items, sort);
      });
      directionButton.addEventListener("click", () => {
        sort.direction = sort.direction === "asc" ? "desc" : "asc";
        priceSorts.set(type, sort);
        updateDirectionLabel();
        renderPriceRows(body, items, sort);
      });

      table.append(head, body);
      group.append(groupHeader, table);
      list.append(group);
    }
  }

  function renderProducts() {
    const list = byId("products-list");
    list.replaceChildren();
    byId("products-empty").hidden = products.length > 0;
    for (const product of products) {
      const card = document.createElement("article");
      card.className = "manage-card";
      const content = document.createElement("div");
      content.className = "manage-card-content";
      const name = document.createElement("h2");
      name.textContent = product.name;
      const details = document.createElement("p");
      details.textContent = `${product.type} · ${formatMoney(product.price)} درهم`;
      content.append(name, details);
      const actions = document.createElement("div");
      actions.className = "manage-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "button button-secondary";
      edit.textContent = "تعديل";
      edit.addEventListener("click", () => openProductDialog(product));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "button button-secondary delete-button";
      remove.textContent = "حذف";
      remove.addEventListener("click", async () => {
        if (!window.confirm(`هل تريد حذف المنتج «${product.name}»؟`)) return;
        try {
          await deleteProduct(product.id);
          products = products.filter((item) => item.id !== product.id);
          render();
          showToast("تم حذف المنتج.");
        } catch (error) {
          showToast(error.message);
        }
      });
      actions.append(edit, remove);
      card.append(createPhoto(product), content, actions);
      list.append(card);
    }
  }

  function renderSettings() {
    byId("exchange-rate").value = settings.exchangeRate;
    byId("exchange-current").textContent = `السعر الحالي: 1 درهم = ${formatMoney(settings.exchangeRate)} جنيه`;
  }

  function render() {
    renderPrices();
    renderProducts();
    renderSettings();
  }

  function showToast(message) {
    const toast = byId("toast");
    toast.textContent = message;
    toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { toast.hidden = true; }, 3500);
  }

  function navigate(screen) {
    if (!screens.includes(screen)) return;
    for (const name of screens) {
      const section = byId(`${name}-screen`);
      const button = document.querySelector(`[data-screen="${name}"]`);
      const active = name === screen;
      section.classList.toggle("active", active);
      section.hidden = !active;
      button.classList.toggle("active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function openProductDialog(product) {
    const form = byId("product-form");
    form.reset();
    imageData = product ? product.image || "" : "";
    byId("product-image-url").value = product && product.image && !product.image.startsWith("data:")
      ? product.image
      : "";
    byId("product-id").value = product ? product.id : "";
    byId("product-name").value = product ? product.name : "";
    byId("product-type").value = product ? product.type : "";
    byId("product-price").value = product ? product.price : "";
    byId("product-dialog-title").textContent = product ? "تعديل المنتج" : "إضافة منتج";
    updateImagePreview();
    byId("product-dialog").showModal();
  }

  function updateImagePreview() {
    const wrap = byId("image-preview-wrap");
    wrap.hidden = !imageData;
    if (imageData) byId("image-preview").src = imageData;
    else byId("image-preview").removeAttribute("src");
  }

  function normalizeImageUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
    } catch {
      return "";
    }
  }

  async function compressImage(file) {
    if (!file || !file.type.startsWith("image/")) throw new Error("اختر ملف صورة صالحاً.");
    const imageUrl = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = imageUrl;
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error("تعذر قراءة الصورة."));
      });
      const maxSide = 1200;
      const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("تعذر تجهيز الصورة على هذا الجهاز.");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.78);
    } finally {
      URL.revokeObjectURL(imageUrl);
    }
  }

  async function handleProductSubmit(event) {
    event.preventDefault();
    const name = byId("product-name").value.trim();
    const type = byId("product-type").value;
    const price = positiveNumber(byId("product-price").value);
    if (!name || !type || !price) {
      showToast("أدخل اسم المنتج ونوعه وسعراً أكبر من صفر.");
      return;
    }
    const imageUrl = byId("product-image-url").value.trim();
    const image = imageUrl ? normalizeImageUrl(imageUrl) : imageData;
    if (imageUrl && !image) {
      showToast("أدخل رابط صورة صحيحاً يبدأ بـ https:// أو http://.");
      return;
    }
    const id = byId("product-id").value || (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
    const previous = products.find((product) => product.id === id);
    const product = { id, name, type, price, image, updatedAt: Date.now() };
    try {
      await saveProduct(product);
      products = [...products.filter((item) => item.id !== id), product];
      byId("product-dialog").close();
      render();
      showToast(previous ? "تم تحديث المنتج." : "تمت إضافة المنتج.");
    } catch (error) {
      showToast(error.message);
    }
  }

  async function handleExchangeSubmit(event) {
    event.preventDefault();
    const nextRate = positiveNumber(byId("exchange-rate").value);
    if (!nextRate) {
      showToast("أدخل سعر صرف أكبر من صفر.");
      return;
    }
    const oldRate = settings.exchangeRate;
    if (!window.confirm(`تأكيد تحديث سعر الصرف؟\nالسعر القديم: 1 درهم = ${formatMoney(oldRate)} جنيه\nالسعر الجديد: 1 درهم = ${formatMoney(nextRate)} جنيه`)) {
      byId("exchange-rate").value = oldRate;
      return;
    }
    try {
      await saveSettings({ exchangeRate: nextRate, exchangeUpdatedAt: Date.now() });
      render();
      showToast("تم تحديث سعر الصرف.");
    } catch (error) {
      showToast(error.message);
    }
  }

  async function requestPersistentStorage() {
    if (!navigator.storage || !navigator.storage.persist) return;
    try {
      const alreadyPersistent = await navigator.storage.persisted();
      if (!alreadyPersistent) {
        const granted = await navigator.storage.persist();
        if (!granted) showToast("لم يمنح الجهاز التخزين الدائم؛ قد يزيل المتصفح البيانات عند الحاجة للمساحة.");
      }
    } catch (error) {
      console.error("تعذر طلب التخزين الدائم:", error);
    }
  }

  function downloadBackup() {
    const backup = {
      format: "fadi-solar-backup",
      version: 1,
      exportedAt: new Date().toISOString(),
      settings,
      products
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `fadi-solar-backup-${displayDate(Date.now()).replaceAll("/", "-")}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    showToast("تم تجهيز النسخة الاحتياطية.");
  }

  function isValidBackup(data) {
    if (!data || data.format !== "fadi-solar-backup" || data.version !== 1 || !Array.isArray(data.products)) return false;
    if (!data.settings || !positiveNumber(data.settings.exchangeRate)) return false;
    return data.products.every((product) =>
      product && typeof product.id === "string" && product.id.length > 0 &&
      typeof product.name === "string" && product.name.trim().length > 0 &&
      ["ألواح شمسية", "بطاريات", "إنفرترات"].includes(product.type) &&
      positiveNumber(product.price) &&
      (typeof product.image === "string" || product.image === undefined)
    );
  }

  async function restoreBackup(file) {
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      showToast("تعذر قراءة الملف؛ تأكد أنه نسخة احتياطية بصيغة JSON.");
      return;
    }
    if (!isValidBackup(data)) {
      showToast("الملف ليس نسخة احتياطية صالحة لتطبيق Fadi Solar.");
      return;
    }
    if (!window.confirm("سيتم استبدال المنتجات والإعدادات الحالية بمحتوى النسخة الاحتياطية. هل تريد المتابعة؟")) return;
    const tx = database.transaction(["products", "settings"], "readwrite");
    tx.objectStore("products").clear();
    for (const product of data.products) {
      tx.objectStore("products").put({
        ...product,
        image: product.image || "",
        updatedAt: Number(product.updatedAt) || Date.now()
      });
    }
    tx.objectStore("settings").put({
      key: SETTINGS_KEY,
      exchangeRate: Number(data.settings.exchangeRate),
      exchangeUpdatedAt: Number(data.settings.exchangeUpdatedAt) || Date.now()
    });
    try {
      await transactionDone(tx);
      await loadData();
      render();
      showToast("تم استرجاع النسخة الاحتياطية.");
    } catch (error) {
      showToast(error.message);
    }
  }

  function configureInstall() {
    const installButton = byId("install-button");
    const help = byId("install-help");
    const isAppleMobile = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isStandalone = window.matchMedia("(display-mode: standalone)").matches;
    if (isStandalone) {
      help.textContent = "التطبيق مثبت على هذا الجهاز.";
      installButton.hidden = true;
    } else if (isAppleMobile) {
      help.textContent = "لإضافة التطبيق إلى الشاشة الرئيسية: اضغط زر المشاركة في Safari، ثم اختر «إضافة إلى الشاشة الرئيسية».";
      installButton.hidden = true;
    }
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      deferredInstallPrompt = event;
      installButton.hidden = false;
    });
    window.addEventListener("appinstalled", () => {
      deferredInstallPrompt = null;
      installButton.hidden = true;
      showToast("تم تثبيت التطبيق.");
    });
    installButton.addEventListener("click", async () => {
      if (!deferredInstallPrompt) {
        showToast(isAppleMobile
          ? "افتح التطبيق في Safari واستخدم «إضافة إلى الشاشة الرئيسية»."
          : "استخدم خيار تثبيت التطبيق من قائمة المتصفح.");
        return;
      }
      deferredInstallPrompt.prompt();
      await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
    });
  }

  function configureServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("sw.js")
      .then((registration) => {
        const updateButton = byId("update-button");
        const showUpdate = () => { updateButton.hidden = false; };
        if (registration.waiting && navigator.serviceWorker.controller) showUpdate();
        registration.addEventListener("updatefound", () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) showUpdate();
          });
        });
        updateButton.addEventListener("click", () => {
          if (registration.waiting) registration.waiting.postMessage({ type: "SKIP_WAITING" });
        });
        navigator.serviceWorker.addEventListener("controllerchange", () => {
          if (!window.__fadiReloaded) {
            window.__fadiReloaded = true;
            window.location.reload();
          }
        });
      })
      .catch((error) => {
        console.error("تعذر تسجيل عامل الخدمة:", error);
        showToast("تعذر تفعيل العمل دون إنترنت. افتح التطبيق عبر HTTPS ثم أعد المحاولة.");
      });
  }

  function configureSolarTracking() {
    if (!("PointerEvent" in window)) return;
    const scene = document.querySelector(".solar-scene");
    const sun = document.querySelector(".solar-sun");
    const panel = document.querySelector(".solar-panel");
    const stream = document.querySelector(".energy-stream");
    let pointerX = 0;
    let pointerY = 0;
    let updateQueued = false;

    const trackPointer = (event) => {
      pointerX = event.clientX;
      pointerY = event.clientY;
      if (updateQueued) return;
      updateQueued = true;
      window.requestAnimationFrame(() => {
        updateQueued = false;
        const bounds = scene.getBoundingClientRect();
        const sunRadius = sun.getBoundingClientRect().width / 2;
        const edgePadding = (sunRadius + 4) / bounds.width * 100;
        const pointerXPercent = Math.max(0, Math.min(100, (pointerX / bounds.width) * 100));
        const pointerYPercent = Math.max(0, Math.min(100, (pointerY / bounds.height) * 100));
        const sunTravel = Math.max(0, Math.min(40 - edgePadding, 100 - edgePadding * 2));
        const sunX = edgePadding + (pointerXPercent / 100) * sunTravel;
        const sunY = 9 + (pointerYPercent / 100) * 12;
        const sunCenterX = (sunX / 100) * bounds.width;
        const sunCenterY = (sunY / 100) * bounds.height;
        const beamAngle = Math.atan2(sunCenterY - bounds.height * .75, sunCenterX - (bounds.width / 2 + 8)) * (180 / Math.PI);

        sun.style.left = `${sunX}%`;
        sun.style.top = `${sunY}%`;
        panel.style.setProperty("--panel-yaw", `${((pointerXPercent - 50) / 50) * 20}deg`);
        stream.style.setProperty("--beam-angle", `${beamAngle}deg`);
      });
    };

    window.addEventListener("pointermove", trackPointer, { passive: true });
    window.addEventListener("pointerdown", trackPointer, { passive: true });
  }

  function bindEvents() {
    configureSolarTracking();
    document.querySelectorAll("[data-screen]").forEach((button) => {
      button.addEventListener("click", () => navigate(button.dataset.screen));
    });
    document.querySelectorAll("[data-navigate]").forEach((button) => {
      button.addEventListener("click", () => navigate(button.dataset.navigate));
    });
    byId("add-product-button").addEventListener("click", () => openProductDialog(null));
    byId("product-form").addEventListener("submit", handleProductSubmit);
    byId("exchange-form").addEventListener("submit", handleExchangeSubmit);
    byId("close-product-dialog").addEventListener("click", () => byId("product-dialog").close());
    byId("cancel-product-button").addEventListener("click", () => byId("product-dialog").close());
    byId("camera-button").addEventListener("click", () => byId("camera-input").click());
    byId("gallery-button").addEventListener("click", () => byId("gallery-input").click());
    byId("remove-image-button").addEventListener("click", () => {
      imageData = "";
      byId("product-image-url").value = "";
      updateImagePreview();
    });
    byId("product-image-url").addEventListener("input", (event) => {
      const value = event.target.value.trim();
      imageData = value ? normalizeImageUrl(value) || imageData : "";
      updateImagePreview();
    });
    for (const inputId of ["camera-input", "gallery-input"]) {
      byId(inputId).addEventListener("change", async (event) => {
        const [file] = event.target.files || [];
        if (!file) return;
        try {
          imageData = await compressImage(file);
          byId("product-image-url").value = "";
          updateImagePreview();
        } catch (error) {
          showToast(error.message);
        } finally {
          event.target.value = "";
        }
      });
    }
    byId("export-button").addEventListener("click", downloadBackup);
    byId("import-button").addEventListener("click", () => byId("import-file").click());
    byId("import-file").addEventListener("change", async (event) => {
      const [file] = event.target.files || [];
      if (file) await restoreBackup(file);
      event.target.value = "";
    });
  }

  async function start() {
    try {
      database = await openDatabase();
      await loadData();
      render();
      await requestPersistentStorage();
      bindEvents();
      configureInstall();
      configureServiceWorker();
    } catch (error) {
      console.error("تعذر تشغيل التطبيق:", error);
      showToast(`تعذر تشغيل التطبيق: ${error.message}`);
    }
  }

  start();
})();
