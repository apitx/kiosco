// ========== IMPORTS SUPABASE ==========
import { db, initDB, addOrder, getSettings } from './database.js';

// ========== VARIABLES GLOBALES ==========
let allProducts = [];
let categories  = [];
let currentCategory = 'all';
let currentView = 'grid';
let currentLimit = 8;
let cart = [];

const savedCart = localStorage.getItem('kiosco_cart');
if (savedCart) {
    try { cart = JSON.parse(savedCart); } catch (e) { cart = []; }
}

// ========== ELEMENTOS DOM ==========
const DOM = {
    productsGrid:         document.getElementById('productsGrid'),
    categoriesList:       document.getElementById('categoriesList'),
    searchInput:          document.getElementById('searchProducts'),
    sortSelect:           document.getElementById('sortBy'),
    minPriceInput:        document.getElementById('minPrice'),
    maxPriceInput:        document.getElementById('maxPrice'),
    loadMoreBtn:          document.getElementById('loadMoreBtn'),
    currentCategoryTitle: document.getElementById('currentCategoryTitle'),
    cartFab:              document.getElementById('cartFab'),
    cartBadge:            document.getElementById('cartBadge'),
    cartModal:            document.getElementById('cartModal'),
    paymentModal:         document.getElementById('paymentModal'),
    toast:                document.getElementById('toastNotification'),
    heroProducts:         document.getElementById('heroProducts'),
    storeName:            document.getElementById('storeName'),
    clearPriceBtn:        document.getElementById('clearPriceBtn'),
    clearSearchBtn:       document.getElementById('clearSearchBtn'),
    resetCategoryBtn:     document.getElementById('resetCategoryBtn'),
    activeFilters:        document.getElementById('activeFilters'),
    productsCount:        document.getElementById('productsCount')
};

// ========== UTILIDADES ==========
function showToast(message, isError = false) {
    if (!DOM.toast) return;
    DOM.toast.textContent = message;
    DOM.toast.style.background = isError ? '#e74c3c' : '#27ae60';
    DOM.toast.classList.add('show');
    setTimeout(() => DOM.toast.classList.remove('show'), 3000);
}

function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[m]));
}

function updateHeroCount() {
    if (DOM.heroProducts) DOM.heroProducts.textContent = allProducts.length;
    if (DOM.storeName) DOM.storeName.textContent = db.settings.storeName || 'Kiosco';
}

// ========== CARRITO ==========
function saveCart() {
    localStorage.setItem('kiosco_cart', JSON.stringify(cart));
}

function updateCartBadge() {
    const total = cart.reduce((sum, item) => sum + item.quantity, 0);
    if (DOM.cartBadge) {
        DOM.cartBadge.textContent = total;
        DOM.cartBadge.style.display = total > 0 ? 'flex' : 'none';
    }
}

function renderCart() {
    const cartItemsList  = document.getElementById('cartItemsList');
    const cartSubtotal   = document.getElementById('cartSubtotal');
    const cartDelivery   = document.getElementById('cartDelivery');
    const cartTotal      = document.getElementById('cartTotal');
    const cartItemCount  = document.getElementById('cartItemCount');
    if (!cartItemsList) return;

    if (cart.length === 0) {
        cartItemsList.innerHTML = '<div class="empty-cart">🛒 Tu carrito está vacío</div>';
        if (cartSubtotal) cartSubtotal.textContent = 'S/ 0.00';
        if (cartDelivery) cartDelivery.textContent = 'S/ 0.00';
        if (cartTotal)    cartTotal.textContent    = 'S/ 0.00';
        if (cartItemCount) cartItemCount.textContent = '0';
        return;
    }

    const subtotal   = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const delivery   = subtotal >= db.settings.freeShippingMin ? 0 : db.settings.shippingCost;
    const total      = subtotal + delivery;
    const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);

    if (cartItemCount) cartItemCount.textContent = totalItems;

    cartItemsList.innerHTML = cart.map(item => {
        const product = allProducts.find(p => p.id === item.id);
        const thumb = product?.image
            ? `<img src="${product.image}" alt="${escapeHtml(item.name)}">`
            : `<span>${item.name.charAt(0).toUpperCase()}</span>`;
        return `
        <div class="cart-item" data-id="${item.id}">
            <div class="cart-item-thumb">${thumb}</div>
            <div class="cart-item-info">
                <strong>${escapeHtml(item.name)}</strong>
                <small>S/ ${item.price.toFixed(2)} c/u</small>
            </div>
            <div class="cart-item-controls">
                <button class="cart-qty-btn minus" data-id="${item.id}">−</button>
                <span class="cart-qty">${item.quantity}</span>
                <button class="cart-qty-btn plus" data-id="${item.id}">+</button>
            </div>
            <div class="cart-item-right">
                <span class="cart-item-total">S/ ${(item.price * item.quantity).toFixed(2)}</span>
                <button class="remove-item-btn" data-id="${item.id}" title="Quitar">🗑</button>
            </div>
        </div>`;
    }).join('');

    cartItemsList.querySelectorAll('.cart-qty-btn.minus').forEach(btn =>
        btn.addEventListener('click', () => updateCartQuantity(parseInt(btn.dataset.id), -1)));
    cartItemsList.querySelectorAll('.cart-qty-btn.plus').forEach(btn =>
        btn.addEventListener('click', () => updateCartQuantity(parseInt(btn.dataset.id), 1)));
    cartItemsList.querySelectorAll('.remove-item-btn').forEach(btn =>
        btn.addEventListener('click', () => removeFromCart(parseInt(btn.dataset.id))));

    if (cartSubtotal) cartSubtotal.textContent = `S/ ${subtotal.toFixed(2)}`;
    if (cartDelivery) cartDelivery.textContent = delivery === 0 ? 'S/ 0.00 (Gratis 🎉)' : `S/ ${delivery.toFixed(2)}`;
    if (cartTotal)    cartTotal.textContent    = `S/ ${total.toFixed(2)}`;
}

function updateCartQuantity(id, delta) {
    const itemIndex = cart.findIndex(item => item.id === id);
    if (itemIndex === -1) return;
    const product = allProducts.find(p => p.id === id);
    const newQty  = cart[itemIndex].quantity + delta;
    if (newQty <= 0) {
        cart.splice(itemIndex, 1);
        showToast('Producto eliminado del carrito');
    } else if (product && newQty <= product.stock) {
        cart[itemIndex].quantity = newQty;
        showToast(`${cart[itemIndex].name} x${newQty}`);
    } else {
        showToast(`⚠️ Solo quedan ${product?.stock || 0} unidades`, true);
        return;
    }
    renderCart(); updateCartBadge(); saveCart();
}

function removeFromCart(id) {
    cart = cart.filter(item => item.id !== id);
    renderCart(); updateCartBadge(); saveCart();
    showToast('Producto eliminado del carrito');
}

function addToCart(product) {
    const current = allProducts.find(p => p.id === product.id);
    if (!current || current.stock <= 0) { showToast('⚠️ Producto sin stock', true); return; }
    const existing = cart.find(item => item.id === product.id);
    if (existing) {
        if (existing.quantity < current.stock) {
            existing.quantity++;
            showToast(`📦 ${product.name} x${existing.quantity}`);
        } else {
            showToast(`⚠️ Solo quedan ${current.stock} unidades`, true); return;
        }
    } else {
        cart.push({ ...product, quantity: 1 });
        showToast(`✅ ${product.name} agregado al carrito`);
    }
    renderCart(); updateCartBadge(); saveCart();
}

// ========== MODALES ==========
function closeModals() {
    [DOM.cartModal, DOM.paymentModal].forEach(m => {
        if (m) { m.style.display = 'none'; m.classList.remove('active'); }
    });
}

if (DOM.cartFab) {
    DOM.cartFab.addEventListener('click', (e) => {
        e.preventDefault(); e.stopPropagation();
        renderCart();
        if (DOM.cartModal) { DOM.cartModal.style.display = 'flex'; DOM.cartModal.classList.add('active'); }
    });
}

document.querySelectorAll('.close-modal, .close-cart, .close-payment').forEach(btn =>
    btn.addEventListener('click', closeModals));
window.addEventListener('click', (e) => {
    if (e.target === DOM.cartModal || e.target === DOM.paymentModal) closeModals();
});

// ========== FILTROS ==========
function updateActiveFilters() {
    if (!DOM.activeFilters) return;
    const filters = [];
    if (currentCategory !== 'all') filters.push(`📂 Categoría: ${currentCategory}`);
    if (DOM.searchInput?.value.trim()) filters.push(`🔍 Búsqueda: "${DOM.searchInput.value.trim()}"`);
    const min = parseFloat(DOM.minPriceInput?.value);
    const max = parseFloat(DOM.maxPriceInput?.value);
    if (!isNaN(min)) filters.push(`💰 Mínimo: S/ ${min}`);
    if (!isNaN(max)) filters.push(`💰 Máximo: S/ ${max}`);
    if (filters.length === 0) { DOM.activeFilters.innerHTML = ''; return; }
    DOM.activeFilters.innerHTML = `
        <span class="filters-label">Filtros activos:</span>
        ${filters.map(f => `<span class="filter-tag">${f}</span>`).join('')}
        <button class="clear-all-filters" id="clearAllFiltersBtn">Limpiar todos</button>
    `;
    document.getElementById('clearAllFiltersBtn')?.addEventListener('click', clearFilters);
}

function clearFilters() {
    if (DOM.searchInput)   DOM.searchInput.value   = '';
    if (DOM.minPriceInput) DOM.minPriceInput.value = '';
    if (DOM.maxPriceInput) DOM.maxPriceInput.value = '';
    if (DOM.sortSelect)    DOM.sortSelect.value    = 'default';
    currentCategory = 'all'; currentLimit = 8;
    renderCategories(); renderProducts(); updateActiveFilters();
    showToast('Filtros limpiados');
}

function getFilteredProducts() {
    let products = [...allProducts];
    const term    = DOM.searchInput?.value.toLowerCase() || '';
    const minP    = parseFloat(DOM.minPriceInput?.value) || 0;
    const maxP    = parseFloat(DOM.maxPriceInput?.value) || Infinity;
    if (currentCategory !== 'all') products = products.filter(p => p.category === currentCategory);
    if (term) products = products.filter(p => p.name.toLowerCase().includes(term));
    products = products.filter(p => p.price >= minP && p.price <= maxP);
    const sort = DOM.sortSelect?.value || 'default';
    if (sort === 'price_asc')  products.sort((a, b) => a.price - b.price);
    if (sort === 'price_desc') products.sort((a, b) => b.price - a.price);
    if (sort === 'name_asc')   products.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'name_desc')  products.sort((a, b) => b.name.localeCompare(a.name));
    return products;
}

// ========== RENDER PRODUCTOS ==========
function renderProducts() {
    if (!DOM.productsGrid) return;
    const filtered = getFilteredProducts();
    const display  = filtered.slice(0, currentLimit);
    if (DOM.productsCount) DOM.productsCount.textContent = `${filtered.length} producto${filtered.length !== 1 ? 's' : ''}`;
    if (display.length === 0) {
        DOM.productsGrid.innerHTML = '<div class="no-results">🔍 No se encontraron productos</div>';
        if (DOM.loadMoreBtn) DOM.loadMoreBtn.style.display = 'none';
        return;
    }
    DOM.productsGrid.innerHTML = display.map(p => `
        <div class="product-card" data-id="${p.id}">
            <div class="product-image">
                ${p.image ? `<img src="${p.image}" alt="${p.name}" loading="lazy">` : '<div class="product-placeholder">📦</div>'}
                ${p.stock < 5 && p.stock > 0 ? '<div class="product-badge">🔥 Últimos</div>' : ''}
                ${p.stock === 0 ? '<div class="product-badge out-of-stock">❌ Sin stock</div>' : ''}
            </div>
            <div class="product-info">
                <h3>${escapeHtml(p.name)}</h3>
                <div class="product-price">S/ ${Number(p.price).toFixed(2)}</div>
                <div class="product-stock ${p.stock < 5 ? 'low-stock' : ''}">Stock: ${p.stock}</div>
                <button class="add-to-cart-btn" ${p.stock === 0 ? 'disabled' : ''}
                    data-id="${p.id}" data-name="${escapeHtml(p.name)}"
                    data-price="${p.price}" data-stock="${p.stock}">
                    ${p.stock === 0 ? 'Sin stock' : '🛒 Agregar al carrito'}
                </button>
            </div>
        </div>
    `).join('');

    DOM.productsGrid.querySelectorAll('.add-to-cart-btn:not([disabled])').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            addToCart({ id: parseInt(btn.dataset.id), name: btn.dataset.name, price: parseFloat(btn.dataset.price), stock: parseInt(btn.dataset.stock) });
        });
    });

    DOM.productsGrid.className = `products-grid ${currentView === 'list' ? 'list-view' : ''}`;
    if (DOM.loadMoreBtn) DOM.loadMoreBtn.style.display = filtered.length > currentLimit ? 'flex' : 'none';
    updateActiveFilters();
}

// ========== RENDER CATEGORÍAS ==========
function renderCategories() {
    if (!DOM.categoriesList) return;
    DOM.categoriesList.innerHTML = `
        <div class="category-item ${currentCategory === 'all' ? 'active' : ''}" data-cat="all">📦 Todos</div>
        ${categories.map(cat => `<div class="category-item ${currentCategory === cat ? 'active' : ''}" data-cat="${cat}">📂 ${escapeHtml(cat)}</div>`).join('')}
    `;
    DOM.categoriesList.querySelectorAll('.category-item').forEach(el => {
        el.addEventListener('click', () => {
            currentCategory = el.dataset.cat; currentLimit = 8;
            renderCategories(); renderProducts();
            if (DOM.currentCategoryTitle) DOM.currentCategoryTitle.textContent = currentCategory === 'all' ? 'Todos los productos' : currentCategory;
        });
    });
}

// ========== EVENTOS FILTROS ==========
DOM.searchInput?.addEventListener('input', () => { currentLimit = 8; renderProducts(); });
DOM.sortSelect?.addEventListener('change', () => { currentLimit = 8; renderProducts(); });
DOM.minPriceInput?.addEventListener('input', () => { currentLimit = 8; renderProducts(); });
DOM.maxPriceInput?.addEventListener('input', () => { currentLimit = 8; renderProducts(); });
DOM.clearPriceBtn?.addEventListener('click', () => {
    if (DOM.minPriceInput) DOM.minPriceInput.value = '';
    if (DOM.maxPriceInput) DOM.maxPriceInput.value = '';
    currentLimit = 8; renderProducts(); showToast('Filtros de precio limpiados');
});
DOM.clearSearchBtn?.addEventListener('click', () => {
    if (DOM.searchInput) { DOM.searchInput.value = ''; currentLimit = 8; renderProducts(); showToast('Búsqueda limpiada'); }
});
DOM.resetCategoryBtn?.addEventListener('click', () => {
    currentCategory = 'all'; currentLimit = 8; renderCategories(); renderProducts();
    if (DOM.currentCategoryTitle) DOM.currentCategoryTitle.textContent = 'Todos los productos';
    showToast('Mostrando todas las categorías');
});
DOM.loadMoreBtn?.querySelector('button')?.addEventListener('click', () => { currentLimit += 8; renderProducts(); });
document.querySelectorAll('.view-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        currentView = btn.dataset.view;
        document.querySelectorAll('.view-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active'); renderProducts();
    });
});

// ========== ADMIN ==========
document.getElementById('adminAccessBtn')?.addEventListener('click', (e) => {
    e.preventDefault(); window.location.href = 'login-admin.html';
});

// ========== CHECKOUT ==========
document.getElementById('checkoutBtn')?.addEventListener('click', () => {
    if (cart.length === 0) { showToast('🛒 Agrega productos primero', true); return; }
    closeModals();
    if (DOM.paymentModal) { DOM.paymentModal.style.display = 'flex'; DOM.paymentModal.classList.add('active'); }
});

document.getElementById('paymentMethod')?.addEventListener('change', (e) => {
    const info = document.getElementById('paymentInfo');
    if (!info) return;
    const wa = db.settings.whatsappNumber || '51914491874';
    const methods = {
        yape:          `📱 Yape al número <strong>+${wa}</strong>`,
        plin:          `📱 Plin al número <strong>+${wa}</strong>`,
        transferencia: '🏦 Cuenta BCP: 123-456-789',
        efectivo:      '💵 Paga al recibir tu pedido'
    };
    info.innerHTML = methods[e.target.value] || methods.yape;

    // Mostrar/ocultar sección de comprobante para Yape y Plin
    const voucherSection = document.getElementById('voucherUploadSection');
    if (voucherSection) {
        voucherSection.style.display = ['yape','plin'].includes(e.target.value) ? 'block' : 'none';
    }
});

// ── Manejo del comprobante de pago (Yape/Plin) ──
let voucherBase64 = null;
const voucherInput = document.getElementById('voucherImage');
if (voucherInput) {
    voucherInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;
        if (file.size > 2 * 1024 * 1024) {
            showToast('⚠️ La imagen supera 2 MB, elige una más pequeña', true);
            return;
        }
        const reader = new FileReader();
        reader.onload = (ev) => {
            voucherBase64 = ev.target.result;
            const wrap = document.getElementById('voucherPreviewWrap');
            if (wrap) wrap.innerHTML = `<img src="${voucherBase64}" alt="Comprobante" style="max-height:120px;border-radius:8px;margin:0 auto;display:block;">
                <small style="color:#27ae60;display:block;margin-top:0.3rem;">✅ Comprobante listo</small>`;
        };
        reader.readAsDataURL(file);
    });
    // Drag & drop visual
    const dropArea = document.getElementById('voucherDropArea');
    if (dropArea) {
        dropArea.addEventListener('dragover', e => { e.preventDefault(); dropArea.style.borderColor = '#4F46E5'; });
        dropArea.addEventListener('dragleave', () => { dropArea.style.borderColor = '#ccc'; });
        dropArea.addEventListener('drop', e => {
            e.preventDefault(); dropArea.style.borderColor = '#ccc';
            const file = e.dataTransfer.files[0];
            if (file && file.type.startsWith('image/')) { voucherInput.files = e.dataTransfer.files; voucherInput.dispatchEvent(new Event('change')); }
        });
    }
}

// ✅ NUEVO: validación en tiempo real del teléfono
const phoneInput = document.getElementById('customerPhone');
if (phoneInput) {
    phoneInput.addEventListener('input', () => {
        phoneInput.value = phoneInput.value.replace(/\D/g, '');
        if (phoneInput.value.length > 9) phoneInput.value = phoneInput.value.slice(0, 9);
        const len = phoneInput.value.length;
        if (len === 0) { phoneInput.style.borderColor = ''; }
        else if (len === 9 && /^9\d{8}$/.test(phoneInput.value)) { phoneInput.style.borderColor = '#27ae60'; }
        else { phoneInput.style.borderColor = '#e74c3c'; }
    });
    phoneInput.addEventListener('keypress', (e) => { if (!/[0-9]/.test(e.key)) e.preventDefault(); });
    phoneInput.setAttribute('maxlength', '9');
    phoneInput.setAttribute('inputmode', 'numeric');
    phoneInput.setAttribute('pattern', '[0-9]{9}');
    phoneInput.setAttribute('autocomplete', 'tel');
}

// Validación del nombre
const nameInput = document.getElementById('customerName');
if (nameInput) {
    nameInput.setAttribute('minlength', '3');
    nameInput.setAttribute('maxlength', '60');
    nameInput.setAttribute('autocomplete', 'name');
    nameInput.addEventListener('input', () => {
        const val = nameInput.value.trim();
        nameInput.style.borderColor = val.length >= 3 ? '#27ae60' : (val.length > 0 ? '#e74c3c' : '');
    });
}

// Validación DNI
const dniInput = document.getElementById('customerDni');
if (dniInput) {
    dniInput.addEventListener('input', () => {
        dniInput.value = dniInput.value.replace(/\D/g, '');
        if (dniInput.value.length > 8) dniInput.value = dniInput.value.slice(0, 8);
        const len = dniInput.value.length;
        if (len === 0) { dniInput.style.borderColor = ''; }
        else if (len === 8) { dniInput.style.borderColor = '#27ae60'; }
        else { dniInput.style.borderColor = '#e74c3c'; }
    });
    dniInput.addEventListener('keypress', (e) => { if (!/[0-9]/.test(e.key)) e.preventDefault(); });
}

// Validación de dirección
const addressInput = document.getElementById('deliveryAddress');
if (addressInput) {
    addressInput.setAttribute('minlength', '5');
    addressInput.setAttribute('maxlength', '120');
    addressInput.setAttribute('autocomplete', 'street-address');
    addressInput.addEventListener('input', () => {
        const val = addressInput.value.trim();
        addressInput.style.borderColor = val.length >= 5 ? '#27ae60' : (val.length > 0 ? '#e74c3c' : '');
    });
}

document.getElementById('confirmPaymentBtn')?.addEventListener('click', async () => {
    const nameVal      = nameInput?.value.trim()    || '';
    const phoneVal     = phoneInput?.value.trim()   || '';
    const dniVal       = dniInput?.value.trim()     || '';
    const addressVal   = addressInput?.value.trim() || '';
    const referenceVal = document.getElementById('deliveryReference')?.value.trim() || '';
    const method       = document.getElementById('paymentMethod')?.value || 'yape';

    if (!nameVal) { showToast('⚠️ Ingresa tu nombre completo', true); nameInput?.focus(); return; }
    if (nameVal.length < 3) { showToast('⚠️ El nombre debe tener al menos 3 caracteres', true); nameInput?.focus(); return; }
    if (!phoneVal) { showToast('⚠️ Ingresa tu número de celular', true); phoneInput?.focus(); return; }
    if (!/^9\d{8}$/.test(phoneVal)) { showToast('⚠️ Celular inválido: debe tener 9 dígitos y empezar con 9', true); phoneInput?.focus(); return; }
    if (dniVal && dniVal.length !== 8) { showToast('⚠️ El DNI debe tener exactamente 8 dígitos', true); dniInput?.focus(); return; }
    if (!addressVal) { showToast('⚠️ Ingresa tu dirección de entrega', true); addressInput?.focus(); return; }
    if (addressVal.length < 5) { showToast('⚠️ Ingresa una dirección más completa', true); addressInput?.focus(); return; }
    if (['yape','plin'].includes(method) && !voucherBase64) {
        showToast('⚠️ Adjunta la foto de tu comprobante Yape/Plin', true); return;
    }

    // ── Validación de teléfono duplicado (pedido reciente) ──
    const recentOrders = await import('./database.js').then(m => m.getOrdersByPhone(phoneVal)).catch(() => []);
    const recentPending = recentOrders.filter(o => ['pending','confirmed','preparing'].includes(o.status));
    if (recentPending.length > 0) {
        const confirmed = await new Promise(resolve => {
            const banner = document.createElement('div');
            banner.style.cssText = `position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,0.5);z-index:99999;display:flex;align-items:center;justify-content:center;`;
            banner.innerHTML = `<div style="background:#fff;border-radius:14px;padding:1.5rem;max-width:320px;width:90%;text-align:center;">
                <p style="font-size:1.3rem;margin:0 0 0.5rem;">⚠️</p>
                <p style="font-weight:700;margin:0 0 0.5rem;">Pedido en curso</p>
                <p style="font-size:0.85rem;color:#555;margin:0 0 1rem;">Ya tienes un pedido activo con este número. ¿Deseas hacer otro de todas formas?</p>
                <div style="display:flex;gap:0.5rem;justify-content:center;">
                    <button id="_dupYes" style="background:#4F46E5;color:#fff;border:none;padding:0.6rem 1.2rem;border-radius:8px;cursor:pointer;font-weight:600;">Sí, continuar</button>
                    <button id="_dupNo"  style="background:#eee;border:none;padding:0.6rem 1.2rem;border-radius:8px;cursor:pointer;">Cancelar</button>
                </div>
            </div>`;
            document.body.appendChild(banner);
            banner.querySelector('#_dupYes').onclick = () => { banner.remove(); resolve(true); };
            banner.querySelector('#_dupNo').onclick  = () => { banner.remove(); resolve(false); };
        });
        if (!confirmed) return;
    }

    const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const delivery = subtotal >= db.settings.freeShippingMin ? 0 : db.settings.shippingCost;
    const total    = subtotal + delivery;

    const btn = document.getElementById('confirmPaymentBtn');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Procesando...'; }

    const newOrder = await addOrder({
        phone: phoneVal, name: nameVal, address: addressVal,
        dni:        dniVal,
        reference:  referenceVal,
        voucher:    voucherBase64 || null,
        items:      cart.map(i => ({ id: i.id, name: i.name, quantity: i.quantity, price: i.price })),
        subtotal, shipping: delivery, total,
        paymentMethod: method, type: 'now'
    });

    if (btn) { btn.disabled = false; btn.textContent = '✅ Confirmar Pedido'; }

    if (newOrder) {
        cart.forEach(cartItem => {
            const p = allProducts.find(p => p.id === cartItem.id);
            if (p) p.stock -= cartItem.quantity;
        });
        cart = []; saveCart(); updateCartBadge(); renderProducts();

        if (nameInput)    { nameInput.value = '';    nameInput.style.borderColor = ''; }
        if (phoneInput)   { phoneInput.value = '';   phoneInput.style.borderColor = ''; }
        if (dniInput)     { dniInput.value = '';     dniInput.style.borderColor = ''; }
        if (addressInput) { addressInput.value = ''; addressInput.style.borderColor = ''; }
        const refInput = document.getElementById('deliveryReference');
        if (refInput) refInput.value = '';
        voucherBase64 = null;
        const wrap = document.getElementById('voucherPreviewWrap');
        if (wrap) wrap.innerHTML = `<span style="font-size:1.8rem;">📷</span><br><small style="color:#888;">Toca para subir foto del Yape/Plin</small>`;

        showToast('✅ Pedido realizado con éxito');
        closeModals();

        const waNumber = (db.settings.whatsappNumber || '51914491874').replace(/\D/g, '');
        const itemsText = newOrder.items.map(i => `• ${i.name} x${i.quantity}`).join('\n');
        const waMsg = encodeURIComponent(
`¡Hola! Acabo de hacer un pedido 🛍️
*Pedido #${newOrder.id}*
${itemsText}
💰 Total: S/ ${Number(newOrder.total).toFixed(2)}
📍 ${addressVal}${referenceVal ? '\n🗺️ Ref: ' + referenceVal : ''}
Quisiera confirmar mi pedido 😊`
        );

        const banner = document.createElement('div');
        banner.style.cssText = `position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:#fff;border:2px solid #25d366;border-radius:12px;padding:1rem 1.5rem;box-shadow:0 4px 20px rgba(0,0,0,0.15);z-index:9999;text-align:center;max-width:340px;width:90%;`;
        banner.innerHTML = `
            <p style="margin:0 0 0.5rem;font-weight:600;">🎉 ¡Pedido enviado!</p>
            <p style="margin:0 0 0.4rem;font-size:0.8rem;color:#555;">Tu número de pedido:</p>
            <div style="background:#f3f0ff;border:2px dashed #667eea;border-radius:8px;padding:0.5rem 1rem;margin-bottom:0.8rem;">
                <span style="font-size:1.1rem;font-weight:700;letter-spacing:2px;color:#4c3bb1;">#${newOrder.id}</span>
            </div>
            <p style="margin:0 0 0.8rem;font-size:0.75rem;color:#888;">📋 Ingresa tu número de teléfono en "Mis pedidos" para ver el estado</p>
            <div style="display:flex;gap:0.5rem;justify-content:center;">
                <a href="https://wa.me/${waNumber}?text=${waMsg}" target="_blank"
                    style="background:#25d366;color:#fff;padding:0.5rem 1rem;border-radius:8px;text-decoration:none;font-size:0.9rem;font-weight:600;">
                    💬 WhatsApp
                </a>
                <button onclick="this.closest('div[style]').remove()"
                    style="background:#eee;border:none;padding:0.5rem 1rem;border-radius:8px;cursor:pointer;font-size:0.9rem;">
                    Entendido
                </button>
            </div>
        `;
        document.body.appendChild(banner);
        setTimeout(() => banner.remove(), 12000);

        if (typeof canvasConfetti === 'function') {
            canvasConfetti({ particleCount: 150, spread: 70, origin: { y: 0.6 } });
        }
    } else {
        showToast('❌ Error al procesar el pedido. Intenta de nuevo.', true);
    }
});

// ========== TEMA ==========
const themeToggle = document.getElementById('themeToggle');
function setTheme(theme) {
    if (theme === 'dark') {
        document.body.classList.add('dark-mode');
        themeToggle?.classList.add('dark');
        localStorage.setItem('kiosco_theme', 'dark');
    } else {
        document.body.classList.remove('dark-mode');
        themeToggle?.classList.remove('dark');
        localStorage.setItem('kiosco_theme', 'light');
    }
}
if (themeToggle) {
    const newToggle = themeToggle.cloneNode(true);
    themeToggle.parentNode?.replaceChild(newToggle, themeToggle);
    newToggle.addEventListener('click', () => setTheme(document.body.classList.contains('dark-mode') ? 'light' : 'dark'));
    const saved = localStorage.getItem('kiosco_theme');
    if (saved) setTheme(saved);
    else if (window.matchMedia('(prefers-color-scheme: dark)').matches) setTheme('dark');
}

document.getElementById('exploreBtn')?.addEventListener('click', () => {
    document.querySelector('.products-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// ========== INICIALIZACIÓN ==========
async function init() {
    await initDB();
    allProducts = [...db.products];
    categories  = [...db.categories];
    updateHeroCount();
    updateCartBadge();
    renderCategories();
    renderProducts();
}

init();
