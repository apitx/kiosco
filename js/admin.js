// ========== IMPORTS ==========
import { 
    initDB, getProducts, addProduct, updateProduct, deleteProduct,
    getCategories, addCategory, updateCategory, deleteCategory,
    getOrders, getOrderById, updateOrderStatus, getOrdersByPhone,
    getCustomers, getCustomerOrders,
    getDailySales, getMonthlySales, getTopSellingProducts,
    getSettings, updateSettings,
    getAuditLogs, clearAuditLogs, addAuditLog,
    getStats, getLowStockProducts,
    getOrdersStatusBreakdown, getSalesByCategory, getSalesByPaymentMethod,
    getAverageTicket, getTopCustomers, getRevenueComparison,
    getSalesInRange, getSalesByProductInRange
} from './database.js';
import { supabase } from './supabase.js';

// ========== VARIABLES GLOBALES ==========
let weeklySalesChart = null;
let topProductsChart = null;
let orderStatusChart = null;
let salesByCategoryChart = null;
let paymentMethodChart = null;
let currentProductId = null;
let currentOrderId = null;
let currentDeleteCallback = null;
let isLoading = {
    products: false,
    categories: false,
    orders: false,
    customers: false,
    audit: false
};

// ========== ELEMENTOS DOM ==========
const sections = {
    dashboard: document.getElementById('dashboardSection'),
    products: document.getElementById('productsSection'),
    categories: document.getElementById('categoriesSection'),
    orders: document.getElementById('ordersSection'),
    customers: document.getElementById('customersSection'),
    reports: document.getElementById('reportsSection'),
    audit: document.getElementById('auditSection'),
    settings: document.getElementById('settingsSection')
};

const breadcrumb = document.querySelector('.breadcrumbs');

// ========== VERIFICAR LOGIN ==========
if (!sessionStorage.getItem('adminLogged')) {
    window.location.href = 'login-admin.html';
}

// ========== UTILIDADES ==========
function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>]/g, function(m) {
        if (m === '&') return '&amp;';
        if (m === '<') return '&lt;';
        if (m === '>') return '&gt;';
        return m;
    });
}

// formatea la fecha, si no hay usa created_at
function formatDate(order) {
    const raw = order.created_at || order.date;
    if (!raw) return '—';
    const d = new Date(raw);
    if (isNaN(d)) return '—';
    return d.toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima' });
}

// calcula el tiempo relativo tipo "hace 2 horas"
function timeAgo(order) {
    const raw = order.created_at || order.date;
    if (!raw) return '';
    const diff = Date.now() - new Date(raw).getTime();
    const mins  = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days  = Math.floor(diff / 86400000);
    if (mins < 1)   return 'Ahora mismo';
    if (mins < 60)  return `Hace ${mins} min`;
    if (hours < 24) return `Hace ${hours} h`;
    return `Hace ${days} día${days > 1 ? 's' : ''}`;
}

// lee nombre y teléfono desde los campos de Supabase
function getOrderName(order) {
    return order.customer_name || order.name || '—';
}
function getOrderPhone(order) {
    return order.customer_phone || order.phone || '—';
}

// ========== TOAST ==========
function showToast(message, isError = false) {
    const toast = document.getElementById('toastNotification');
    if (!toast) return;
    toast.textContent = message;
    toast.style.background = isError ? 'rgba(231,76,60,0.9)' : 'rgba(39,174,96,0.9)';
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
}

// ========== CONFIRMACIÓN MODAL ==========
function showConfirm(title, message, onConfirm) {
    const modal = document.getElementById('confirmModal');
    const titleEl = document.getElementById('confirmTitle');
    const messageEl = document.getElementById('confirmMessage');
    const confirmBtn = document.getElementById('confirmOkBtn');
    
    if (!modal) return;
    
    titleEl.textContent = title;
    messageEl.textContent = message;
    modal.style.display = 'flex';
    modal.classList.add('active');
    
    const handleConfirm = () => {
        modal.style.display = 'none';
        modal.classList.remove('active');
        confirmBtn.removeEventListener('click', handleConfirm);
        closeBtn.removeEventListener('click', handleClose);
        if (onConfirm) onConfirm();
    };
    
    const handleClose = () => {
        modal.style.display = 'none';
        modal.classList.remove('active');
        confirmBtn.removeEventListener('click', handleConfirm);
        closeBtn.removeEventListener('click', handleClose);
    };
    
    const closeBtn = modal.querySelector('.close-confirm');
    confirmBtn.addEventListener('click', handleConfirm);
    closeBtn.addEventListener('click', handleClose);
}

// ========== EXPORTAR A CSV ==========
function exportToCSV(data, filename, headers) {
    if (!data || data.length === 0) {
        showToast('No hay datos para exportar', true);
        return;
    }
    
    let csvContent = headers.join(',') + '\n';
    
    data.forEach(row => {
        const values = headers.map(header => {
            let value = row[header] !== undefined ? row[header] : '';
            if (typeof value === 'string' && value.includes(',')) {
                value = `"${value}"`;
            }
            return value;
        });
        csvContent += values.join(',') + '\n';
    });
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.setAttribute('download', `${filename}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    
    showToast(`✅ ${filename} exportado correctamente`);
}

document.getElementById('exportProductsBtn')?.addEventListener('click', async () => {
    const products = await getProducts();
    const headers = ['id', 'name', 'price', 'stock', 'category', 'sales'];
    exportToCSV(products, 'productos', headers);
});

document.getElementById('exportOrdersBtn')?.addEventListener('click', async () => {
    const orders = await getOrders();
    const headers = ['id', 'customer_name', 'customer_phone', 'address', 'total', 'status', 'created_at'];
    exportToCSV(orders, 'pedidos', headers);
});

document.getElementById('exportCustomersBtn')?.addEventListener('click', async () => {
    const customers = await getCustomers();
    const headers = ['name', 'phone', 'address', 'total_spent'];
    exportToCSV(customers, 'clientes', headers);
});

document.getElementById('exportDataBtn')?.addEventListener('click', async () => {
    const allData = {
        products: await getProducts(),
        orders: await getOrders(),
        customers: await getCustomers(),
        categories: await getCategories(),
        settings: await getSettings()
    };
    const dataStr = JSON.stringify(allData, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `kiosco_backup_${new Date().toISOString().split('T')[0]}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
    showToast('✅ Datos exportados correctamente');
});

// ========== ESTADÍSTICAS ==========
async function updateStats() {
    try {
        const stats = getStats();
        const products = await getProducts();
        const lowStock = getLowStockProducts();
        
        document.getElementById('totalProducts').textContent = products.length;
        document.getElementById('totalOrders').textContent = stats.totalOrders;
        document.getElementById('totalRevenue').textContent = `S/ ${stats.totalRevenue.toFixed(2)}`;
        document.getElementById('totalCustomers').textContent = stats.totalCustomers;

        // badge con el conteo de pedidos pendientes
        const pendingBadge = document.getElementById('pendingOrdersBadge');
        if (pendingBadge) {
            pendingBadge.textContent = stats.pendingOrders > 0 ? stats.pendingOrders : '';
            pendingBadge.style.display = stats.pendingOrders > 0 ? 'inline-flex' : 'none';
        }

        // KPIs del dashboard: ingresos hoy vs ayer, ticket promedio, activos y stock bajo
        const kpiTodayEl = document.getElementById('kpiTodayRevenue');
        if (kpiTodayEl) {
            const [comparison, avgTicket] = await Promise.all([getRevenueComparison(), getAverageTicket()]);
            kpiTodayEl.textContent = `S/ ${comparison.today.toFixed(2)}`;
            const changeEl = document.getElementById('kpiRevenueChange');
            if (changeEl) {
                const pct = comparison.changePct;
                const arrow = pct > 0 ? '▲' : (pct < 0 ? '▼' : '—');
                changeEl.textContent = `${arrow} ${Math.abs(pct).toFixed(0)}% vs ayer`;
                changeEl.className = 'kpi-change ' + (pct > 0 ? 'kpi-up' : (pct < 0 ? 'kpi-down' : ''));
            }
            const avgTicketEl = document.getElementById('kpiAvgTicket');
            if (avgTicketEl) avgTicketEl.textContent = `S/ ${avgTicket.toFixed(2)}`;

            const allOrders = await getOrders();
            const activeCount = allOrders.filter(o => o.status !== 'delivered' && o.status !== 'cancelled').length;
            const activeEl = document.getElementById('kpiActiveOrders');
            if (activeEl) activeEl.textContent = activeCount;

            const lowStockEl = document.getElementById('kpiLowStock');
            if (lowStockEl) lowStockEl.textContent = lowStock.length;
        }
        
        if (lowStock.length > 0) {
            const lowStockNames = lowStock.map(p => p.name).join(', ');
            showToast(`⚠️ Stock bajo: ${lowStockNames}`, true);
        }
    } catch (error) {
        console.error('Error actualizando estadísticas:', error);
        showToast('Error al cargar estadísticas', true);
    }
}

// ========== BREADCRUMB ==========
function updateBreadcrumb(sectionName) {
    if (!breadcrumb) return;
    const sectionTitles = {
        dashboard: '📊 Dashboard',
        products: '📦 Productos',
        categories: '📂 Categorías',
        orders: '📋 Pedidos',
        customers: '👥 Clientes',
        reports: '📈 Reportes',
        audit: '🔍 Auditoría',
        settings: '⚙️ Configuración'
    };
    breadcrumb.innerHTML = `<span class="breadcrumb-item active">${sectionTitles[sectionName] || sectionName}</span>`;
}

// ========== MODO OSCURO ==========
const themeToggle = document.getElementById('themeToggle');
const body = document.body;

function setTheme(theme) {
    if (!body || !themeToggle) return;
    if (theme === 'dark') {
        body.classList.add('dark-mode');
        themeToggle.classList.add('dark');
    } else {
        body.classList.remove('dark-mode');
        themeToggle.classList.remove('dark');
    }
    localStorage.setItem('adminTheme', theme);
}

if (themeToggle) {
    themeToggle.addEventListener('click', () => {
        const isDark = body.classList.contains('dark-mode');
        setTheme(isDark ? 'light' : 'dark');
    });
}

const savedTheme = localStorage.getItem('adminTheme');
if (savedTheme === 'dark') setTheme('dark');

// ========== PANTALLA COMPLETA ==========
document.getElementById('fullscreenBtn')?.addEventListener('click', () => {
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen();
    } else {
        document.exitFullscreen();
    }
});

// ========== LOGOUT ==========
document.getElementById('logoutBtn')?.addEventListener('click', () => {
    showConfirm('Cerrar sesión', '¿Estás seguro de que deseas cerrar sesión?', () => {
        sessionStorage.removeItem('adminLogged');
        sessionStorage.removeItem('adminPhone');
        sessionStorage.removeItem('adminLoginTime');
        window.location.href = 'login-admin.html';
    });
});

// ========== NAVEGACIÓN ==========
document.querySelectorAll('.menu-item').forEach(btn => {
    btn.addEventListener('click', async () => {
        const section = btn.dataset.section;
        document.querySelectorAll('.menu-item').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        
        Object.values(sections).forEach(s => s?.classList.remove('active'));
        if (sections[section]) sections[section].classList.add('active');
        
        updateBreadcrumb(section);
        
        if (section === 'dashboard') await updateCharts();
        if (section === 'products') await renderProducts();
        if (section === 'categories') await renderCategories();
        if (section === 'orders') await renderOrders();
        if (section === 'customers') await renderCustomers();
        if (section === 'audit') await renderAudit();
        if (section === 'settings') { await loadSettings(); await loadAdminsList(); }
    });
});

// ========== CHARTS ==========
async function updateCharts() {
    try {
        const period = parseInt(document.getElementById('salesChartPeriod')?.value || '7', 10);
        const [dailySales, statusBreakdown, salesByCategory, salesByPayment, topCustomers] = await Promise.all([
            getDailySales(period),
            getOrdersStatusBreakdown(),
            getSalesByCategory(),
            getSalesByPaymentMethod(),
            getTopCustomers(5)
        ]);
        const topProducts = getTopSellingProducts(5);
        
        const ctx1 = document.getElementById('weeklySalesChart')?.getContext('2d');
        if (ctx1) {
            if (weeklySalesChart) weeklySalesChart.destroy();
            weeklySalesChart = new Chart(ctx1, {
                type: 'line',
                data: {
                    labels: dailySales.map(d => d.date),
                    datasets: [{
                        label: 'Ventas (S/)',
                        data: dailySales.map(d => d.total),
                        borderColor: '#667eea',
                        backgroundColor: 'rgba(102,126,234,0.1)',
                        fill: true,
                        tension: 0.4
                    }]
                },
                options: { responsive: true, maintainAspectRatio: true }
            });
        }
        
        const ctx2 = document.getElementById('topProductsChart')?.getContext('2d');
        if (ctx2) {
            if (topProductsChart) topProductsChart.destroy();
            topProductsChart = new Chart(ctx2, {
                type: 'bar',
                data: {
                    labels: topProducts.map(p => p.name),
                    datasets: [{
                        label: 'Unidades Vendidas',
                        data: topProducts.map(p => p.sales || 0),
                        backgroundColor: '#764ba2',
                        borderRadius: 8
                    }]
                },
                options: { responsive: true, maintainAspectRatio: true }
            });
        }

        // gráfico de pedidos por estado
        const ctx3 = document.getElementById('orderStatusChart')?.getContext('2d');
        if (ctx3) {
            if (orderStatusChart) orderStatusChart.destroy();
            const statusLabels = { pending: 'Pendiente', confirmed: 'Pago validado', preparing: 'Preparando', on_the_way: 'En camino', delivered: 'Entregado', cancelled: 'Cancelado' };
            const statusColors = { pending: '#f39c12', confirmed: '#3498db', preparing: '#9b59b6', on_the_way: '#e67e22', delivered: '#27ae60', cancelled: '#e74c3c' };
            const entries = Object.entries(statusBreakdown).filter(([, v]) => v > 0);
            orderStatusChart = new Chart(ctx3, {
                type: 'doughnut',
                data: {
                    labels: entries.map(([k]) => statusLabels[k] || k),
                    datasets: [{ data: entries.map(([, v]) => v), backgroundColor: entries.map(([k]) => statusColors[k] || '#ccc') }]
                },
                options: { responsive: true, maintainAspectRatio: true }
            });
        }

        // gráfico de ventas por categoría
        const ctx4 = document.getElementById('salesByCategoryChart')?.getContext('2d');
        if (ctx4) {
            if (salesByCategoryChart) salesByCategoryChart.destroy();
            const palette = ['#667eea', '#764ba2', '#f39c12', '#27ae60', '#e74c3c', '#3498db', '#e67e22', '#9b59b6'];
            salesByCategoryChart = new Chart(ctx4, {
                type: 'doughnut',
                data: {
                    labels: salesByCategory.map(c => c.category),
                    datasets: [{ data: salesByCategory.map(c => Number(c.total.toFixed(2))), backgroundColor: salesByCategory.map((_, i) => palette[i % palette.length]) }]
                },
                options: { responsive: true, maintainAspectRatio: true }
            });
        }

        // gráfico de métodos de pago
        const ctx5 = document.getElementById('paymentMethodChart')?.getContext('2d');
        if (ctx5) {
            if (paymentMethodChart) paymentMethodChart.destroy();
            const methodLabels = { yape: '📱 Yape', plin: '📱 Plin', efectivo: '💵 Efectivo' };
            const methodColors = { yape: '#8e44ad', plin: '#00b4d8', efectivo: '#27ae60' };
            paymentMethodChart = new Chart(ctx5, {
                type: 'doughnut',
                data: {
                    labels: salesByPayment.map(p => methodLabels[p.method] || p.method),
                    datasets: [{ data: salesByPayment.map(p => Number(p.total.toFixed(2))), backgroundColor: salesByPayment.map(p => methodColors[p.method] || '#ccc') }]
                },
                options: { responsive: true, maintainAspectRatio: true }
            });
        }

        // lista de los clientes que más compran
        const topCustomersEl = document.getElementById('topCustomersList');
        if (topCustomersEl) {
            topCustomersEl.innerHTML = topCustomers.length
                ? topCustomers.map((c, i) => `
                    <div class="top-customer-row">
                        <span class="top-customer-rank">#${i + 1}</span>
                        <span class="top-customer-name">${escapeHtml(c.name || c.phone)}</span>
                        <span class="top-customer-amount">S/ ${Number(c.total_spent || 0).toFixed(2)}</span>
                    </div>`).join('')
                : '<p style="text-align:center;color:#888;padding:1rem;">Aún no hay clientes con compras</p>';
        }
    } catch (error) {
        console.error('Error actualizando gráficos:', error);
    }
}

document.getElementById('salesChartPeriod')?.addEventListener('change', updateCharts);

// ========== CRUD PRODUCTOS ==========
async function renderProducts() {
    if (isLoading.products) return;
    isLoading.products = true;
    
    try {
        let products = await getProducts();
        const searchTerm = document.getElementById('searchProduct')?.value.toLowerCase() || '';
        const filterCat = document.getElementById('filterCategory')?.value || 'all';
        
        if (searchTerm) products = products.filter(p => p.name.toLowerCase().includes(searchTerm));
        if (filterCat !== 'all') products = products.filter(p => p.category === filterCat);
        
        const tbody = document.getElementById('productsTableBody');
        if (!tbody) return;
        
        if (products.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;">No hay productos registrados</td></tr>';
            return;
        }
        
        tbody.innerHTML = products.map(p => `
            <tr data-id="${p.id}">
                <td>${p.id}</td>
                <td class="product-image-cell">${p.image ? `<img src="${p.image}" alt="${p.name}" loading="lazy" onerror="this.outerHTML='📦'">` : '📦'}</td>
                <td>${escapeHtml(p.name)}</td>
                <td>S/ ${p.price.toFixed(2)}</td>
                <td class="${p.stock < 5 ? 'low-stock' : ''}">${p.stock} ${p.stock <= 5 && p.stock > 0 ? '⚠️' : ''}</td>
                <td>${escapeHtml(p.category)}</td>
                <td>${p.sales || 0}</td>
                <td>
                    <button class="btn-edit" onclick="window.editProduct(${p.id})" aria-label="Editar">✏️</button>
                    <button class="btn-danger" onclick="window.deleteProductHandler(${p.id})" aria-label="Eliminar">🗑️</button>
                </td>
            </tr>
        `).join('');
    } catch (error) {
        console.error('Error renderizando productos:', error);
        showToast('Error al cargar productos', true);
    } finally {
        isLoading.products = false;
    }
}

// ===== IMAGE UPLOAD HELPERS =====
function _setImagePreview(src) {
    const preview     = document.getElementById('imagePreview');
    const placeholder = document.getElementById('imageUploadPlaceholder');
    const area        = document.getElementById('imageUploadArea');
    if (!preview) return;
    if (src) {
        preview.src = src;
        preview.style.display = 'block';
        if (placeholder) placeholder.style.display = 'none';
        if (area) area.style.borderColor = '#7c3aed';
    } else {
        preview.src = '';
        preview.style.display = 'none';
        if (placeholder) placeholder.style.display = 'block';
        if (area) area.style.borderColor = '#c4b5fd';
    }
}

document.getElementById('productImageFile')?.addEventListener('change', function() {
    const file = this.files[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
        showToast('⚠️ La imagen supera los 2 MB', true);
        this.value = '';
        return;
    }
    const reader = new FileReader();
    reader.onload = (e) => {
        document.getElementById('productImage').value = e.target.result; // base64
        _setImagePreview(e.target.result);
    };
    reader.readAsDataURL(file);
});

// Drag-and-drop sobre el área
document.getElementById('imageUploadArea')?.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.currentTarget.style.borderColor = '#7c3aed';
    e.currentTarget.style.background  = '#f3e8ff';
});
document.getElementById('imageUploadArea')?.addEventListener('dragleave', (e) => {
    e.currentTarget.style.borderColor = '#c4b5fd';
    e.currentTarget.style.background  = '#faf5ff';
});
document.getElementById('imageUploadArea')?.addEventListener('drop', (e) => {
    e.preventDefault();
    e.currentTarget.style.borderColor = '#c4b5fd';
    e.currentTarget.style.background  = '#faf5ff';
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) {
        if (file.size > 2 * 1024 * 1024) { showToast('⚠️ La imagen supera los 2 MB', true); return; }
        const reader = new FileReader();
        reader.onload = (ev) => {
            document.getElementById('productImage').value = ev.target.result;
            _setImagePreview(ev.target.result);
        };
        reader.readAsDataURL(file);
    }
});

window.editProduct = async function(id) {
    try {
        const product = (await getProducts()).find(p => p.id === id);
        if (product) {
            currentProductId = product.id;
            document.getElementById('modalTitle').textContent = 'Editar Producto';
            document.getElementById('productId').value = product.id;
            document.getElementById('productName').value = product.name;
            document.getElementById('productPrice').value = product.price;
            document.getElementById('productStock').value = product.stock;
            document.getElementById('productImage').value = product.image || '';
            _setImagePreview(product.image || '');
            await loadCategorySelect();
            document.getElementById('productCategory').value = product.category;
            const modal = document.getElementById('productModal');
            if (modal) { modal.style.display = 'flex'; modal.classList.add('active'); }
        }
    } catch (error) {
        console.error('Error editando producto:', error);
        showToast('Error al cargar producto', true);
    }
};

window.deleteProductHandler = async function(id) {
    const product = (await getProducts()).find(p => p.id === id);
    if (!product) return;
    
    showConfirm('Eliminar Producto', `¿Estás seguro de eliminar "${product.name}"?`, async () => {
        try {
            await deleteProduct(id);
            await renderProducts();
            await updateStats();
            await updateCharts();
            showToast('✅ Producto eliminado');
        } catch (error) {
            console.error('Error eliminando producto:', error);
            showToast('Error al eliminar producto', true);
        }
    });
};

async function loadCategorySelect() {
    try {
        const categories = await getCategories();
        const select = document.getElementById('productCategory');
        if (select) {
            select.innerHTML = categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
        }
    } catch (error) {
        console.error('Error cargando categorías:', error);
    }
}

document.getElementById('addProductBtn')?.addEventListener('click', async () => {
    currentProductId = null;
    document.getElementById('modalTitle').textContent = 'Agregar Producto';
    const form = document.getElementById('productForm');
    if (form) form.reset();
    document.getElementById('productId').value = '';
    document.getElementById('productImage').value = '';
    _setImagePreview('');
    await loadCategorySelect();
    const modal = document.getElementById('productModal');
    if (modal) { modal.style.display = 'flex'; modal.classList.add('active'); }
});

document.getElementById('productForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
        const productData = {
            name: document.getElementById('productName').value.trim(),
            price: parseFloat(document.getElementById('productPrice').value),
            stock: parseInt(document.getElementById('productStock').value),
            category: document.getElementById('productCategory').value,
            image: document.getElementById('productImage').value.trim()
        };
        
        if (!productData.name || isNaN(productData.price) || isNaN(productData.stock)) {
            showToast('⚠️ Completa todos los campos', true);
            return;
        }
        
        if (currentProductId) {
            await updateProduct(currentProductId, productData);
            showToast('✅ Producto actualizado');
        } else {
            await addProduct(productData);
            showToast('✅ Producto agregado');
        }
        
        const modal = document.getElementById('productModal');
        if (modal) { modal.style.display = 'none'; modal.classList.remove('active'); }
        await renderProducts();
        await updateStats();
        await updateCharts();
    } catch (error) {
        console.error('Error guardando producto:', error);
        showToast('Error al guardar producto', true);
    }
});

document.getElementById('searchProduct')?.addEventListener('input', async () => { await renderProducts(); });
document.getElementById('filterCategory')?.addEventListener('change', async () => { await renderProducts(); });

// ========== CRUD CATEGORÍAS ==========
async function renderCategories() {
    if (isLoading.categories) return;
    isLoading.categories = true;
    
    try {
        const categories = await getCategories();
        const container = document.getElementById('categoriesList');
        if (!container) return;
        
        if (categories.length === 0) {
            container.innerHTML = '<div class="category-card">No hay categorías</div>';
            return;
        }
        
        container.innerHTML = categories.map(cat => `
            <div class="category-card">
                <span>📂 ${escapeHtml(cat)}</span>
                <div>
                    <button class="btn-edit" onclick="window.editCategory('${escapeHtml(cat)}')" aria-label="Editar">✏️</button>
                    <button class="btn-danger" onclick="window.deleteCategoryHandler('${escapeHtml(cat)}')" aria-label="Eliminar">🗑️</button>
                </div>
            </div>
        `).join('');
    } catch (error) {
        console.error('Error renderizando categorías:', error);
        showToast('Error al cargar categorías', true);
    } finally {
        isLoading.categories = false;
    }
}

window.editCategory = async function(oldName) {
    const newName = prompt('Editar categoría:', oldName);
    if (newName && newName !== oldName) {
        try {
            if (await updateCategory(oldName, newName)) {
                await renderCategories();
                await renderProducts();
                await loadCategorySelect();
                await updateCategoryFilter();
                showToast('✅ Categoría actualizada');
            } else {
                showToast('❌ No se pudo actualizar', true);
            }
        } catch (error) {
            console.error('Error editando categoría:', error);
            showToast('Error al editar categoría', true);
        }
    }
};

window.deleteCategoryHandler = async function(cat) {
    showConfirm('Eliminar Categoría', `¿Eliminar categoría "${cat}"?`, async () => {
        try {
            if (await deleteCategory(cat)) {
                await renderCategories();
                await renderProducts();
                await loadCategorySelect();
                await updateCategoryFilter();
                showToast('✅ Categoría eliminada');
            } else {
                showToast('❌ No se puede eliminar: tiene productos', true);
            }
        } catch (error) {
            console.error('Error eliminando categoría:', error);
            showToast('Error al eliminar categoría', true);
        }
    });
};

async function updateCategoryFilter() {
    try {
        const filterCat = document.getElementById('filterCategory');
        if (filterCat) {
            const categories = await getCategories();
            filterCat.innerHTML = '<option value="all">Todas las categorías</option>' + 
                categories.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
        }
    } catch (error) {
        console.error('Error actualizando filtro:', error);
    }
}

document.getElementById('addCategoryBtn')?.addEventListener('click', () => {
    const modal = document.getElementById('categoryModal');
    if (modal) { modal.style.display = 'flex'; modal.classList.add('active'); }
});

document.getElementById('categoryForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
        const name = document.getElementById('categoryName').value.trim();
        if (name && await addCategory(name)) {
            await renderCategories();
            await renderProducts();
            await loadCategorySelect();
            await updateCategoryFilter();
            showToast('✅ Categoría agregada');
            const modal = document.getElementById('categoryModal');
            if (modal) { modal.style.display = 'none'; modal.classList.remove('active'); }
            document.getElementById('categoryForm').reset();
        } else {
            showToast('❌ La categoría ya existe o es inválida', true);
        }
    } catch (error) {
        console.error('Error agregando categoría:', error);
        showToast('Error al agregar categoría', true);
    }
});

// ========== CRUD PEDIDOS ==========
function getStatusText(status) {
    const map = {
        pending:    '⏳ Pendiente',
        confirmed:  '✅ Pago validado',
        preparing:  '🍳 Preparando',
        on_the_way: '🚗 En camino',
        delivered:  '🚚 Entregado',
        cancelled:  '❌ Cancelado'
    };
    return map[status] || status;
}

// color del borde según el estado del pedido
function getStatusBorderColor(status) {
    const colors = {
        pending:    '#f39c12',
        confirmed:  '#3498db',
        preparing:  '#9b59b6',
        on_the_way: '#e67e22',
        delivered:  '#27ae60',
        cancelled:  '#e74c3c'
    };
    return colors[status] || '#ccc';
}

// abre WhatsApp con el resumen del pedido
function openWhatsApp(order, settings) {
    const phone = (settings?.whatsappNumber || '51914491874').replace(/\D/g, '');
    const items = (order.items || []).map(i => `  • ${i.name} x${i.quantity} — S/ ${(i.price * i.quantity).toFixed(2)}`).join('\n');
    const msg = encodeURIComponent(
`📦 *Pedido #${order.id}*
👤 Cliente: ${getOrderName(order)}
📞 Teléfono: ${getOrderPhone(order)}
📍 Dirección: ${order.address || '—'}

🛒 Productos:
${items}

💰 Total: S/ ${Number(order.total).toFixed(2)}
📌 Estado: ${getStatusText(order.status)}`
    );
    window.open(`https://wa.me/${phone}?text=${msg}`, '_blank');
}

// ordena los pedidos según prioridad de estado
function sortOrdersByPriority(orders) {
    const priority = { pending: 0, confirmed: 1, preparing: 2, on_the_way: 3, delivered: 4, cancelled: 5 };
    return [...orders].sort((a, b) => (priority[a.status] ?? 6) - (priority[b.status] ?? 6));
}

async function renderOrders() {
    if (isLoading.orders) return;
    isLoading.orders = true;
    
    try {
        let orders = await getOrders();
        const statusFilter = document.getElementById('orderStatusFilter')?.value || 'active';
        if (statusFilter === 'active') {
            // Por defecto: solo pedidos activos, sin Entregados ni Cancelados
            orders = orders.filter(o => o.status !== 'delivered' && o.status !== 'cancelled');
            orders = sortOrdersByPriority(orders);
        } else if (statusFilter !== 'all') {
            orders = orders.filter(o => o.status === statusFilter);
        } else {
            // pendientes primero cuando se ven todos
            orders = sortOrdersByPriority(orders);
        }
        
        const container = document.getElementById('ordersList');
        if (!container) return;
        
        if (orders.length === 0) {
            container.innerHTML = '<div class="order-card" style="text-align:center; color:#888;">📭 No hay pedidos registrados</div>';
            return;
        }

        // Obtener settings para WhatsApp
        const settings = await getSettings().catch(() => ({}));
        
        container.innerHTML = orders.map(order => `
            <div class="order-card" 
                 style="border-left: 4px solid ${getStatusBorderColor(order.status)}; cursor:pointer;"
                 onclick="window.openOrderModal(${order.id})">
                <div class="order-header" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.6rem;">
                    <strong>📄 Pedido #${order.id}</strong>
                    <div style="display:flex; align-items:center; gap:0.5rem;">
                        <small style="color:#888; font-size:0.78rem;">${timeAgo(order)}</small>
                        <span class="order-status status-${order.status}">${getStatusText(order.status)}</span>
                    </div>
                </div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:0.3rem 1rem; font-size:0.9rem;">
                    <div><strong>Cliente:</strong> ${escapeHtml(getOrderName(order))}</div>
                    <div><strong>Teléfono:</strong> ${getOrderPhone(order)}</div>
                    <div style="grid-column:1/-1;"><strong>Dirección:</strong> ${escapeHtml(order.address || '—')}
                        ${order.delivery_lat && order.delivery_lng ? ` · <a href="https://www.google.com/maps?q=${order.delivery_lat},${order.delivery_lng}" target="_blank" rel="noopener" onclick="event.stopPropagation();" style="color:#4F46E5;font-weight:600;">📍 Ver ubicación en el mapa</a>` : ''}
                    </div>
                    <div style="grid-column:1/-1;"><strong>Productos:</strong> ${(order.items || []).map(i => `${escapeHtml(i.name)} x${i.quantity}`).join(', ')}</div>
                    <div><strong>Total:</strong> <span style="color:#27ae60; font-weight:700;">S/ ${Number(order.total).toFixed(2)}</span></div>
                    <div><strong>Fecha:</strong> ${formatDate(order)}</div>
                </div>
                <div style="margin-top:0.8rem; display:flex; gap:0.5rem; flex-wrap:wrap;">
                    <button class="btn-edit" onclick="event.stopPropagation(); window.openOrderModal(${order.id})">✏️ Cambiar estado</button>
                    <button class="btn-whatsapp" onclick="event.stopPropagation(); window.sendOrderWhatsApp(${order.id})"
                        style="background:#25d366; color:#fff; border:none; padding:0.4rem 0.9rem; border-radius:8px; cursor:pointer; font-size:0.85rem;">
                        💬 WhatsApp
                    </button>
                </div>
            </div>
        `).join('');

        // Guardar settings para usarlas en la función global
        window._kioscoSettings = settings;

    } catch (error) {
        console.error('Error renderizando pedidos:', error);
        showToast('Error al cargar pedidos', true);
    } finally {
        isLoading.orders = false;
    }
}

// ── Generar PDF de comprobante ──
window.generateReceipt = async function(id) {
    const orders = await getOrders();
    const order = orders.find(o => o.id === id);
    if (!order) return;
    const settings = window._kioscoSettings || {};
    const storeName = settings.storeName || 'Kiosco';
    const currency  = settings.currency  || 'S/';
    const now = new Date().toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima' });

    const itemsRows = (order.items || []).map(i =>
        `<tr><td>${escapeHtml(i.name)}</td><td style="text-align:center;">${i.quantity}</td><td style="text-align:right;">${currency} ${(i.price * i.quantity).toFixed(2)}</td></tr>`
    ).join('');

    const html = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
    <title>Comprobante #${order.id}</title>
    <style>
        body { font-family: Arial, sans-serif; max-width: 400px; margin: 0 auto; padding: 1.5rem; color: #222; }
        h1 { text-align: center; font-size: 1.4rem; margin-bottom: 0.2rem; }
        .subtitle { text-align: center; color: #666; font-size: 0.85rem; margin-bottom: 1rem; }
        .divider { border: none; border-top: 2px dashed #ccc; margin: 0.8rem 0; }
        table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
        th { background: #f4f4f4; padding: 0.4rem; text-align: left; font-size: 0.8rem; }
        td { padding: 0.35rem 0.4rem; border-bottom: 1px solid #eee; }
        .total-row td { font-weight: 700; font-size: 1rem; border-top: 2px solid #222; border-bottom: none; }
        .info p { margin: 0.2rem 0; font-size: 0.85rem; }
        .footer { text-align: center; font-size: 0.75rem; color: #888; margin-top: 1rem; }
    </style></head><body>
    <h1>🧾 ${escapeHtml(storeName)}</h1>
    <p class="subtitle">Comprobante de pedido</p>
    <hr class="divider">
    <div class="info">
        <p><strong>Pedido #${order.id}</strong></p>
        <p>Fecha: ${now}</p>
        <p>Cliente: ${escapeHtml(order.customer_name || '—')}</p>
        ${order.customer_dni ? `<p>DNI: ${escapeHtml(order.customer_dni)}</p>` : ''}
        <p>Teléfono: ${escapeHtml(order.customer_phone || '—')}</p>
        <p>Dirección: ${escapeHtml(order.address || '—')}</p>
        ${order.reference ? `<p>Referencia: ${escapeHtml(order.reference)}</p>` : ''}
        <p>Pago: ${escapeHtml(order.payment_method || '—')}</p>
    </div>
    <hr class="divider">
    <table>
        <thead><tr><th>Producto</th><th style="text-align:center;">Cant.</th><th style="text-align:right;">Subtotal</th></tr></thead>
        <tbody>${itemsRows}</tbody>
        <tfoot>
            <tr class="total-row"><td colspan="2">TOTAL</td><td style="text-align:right;">${currency} ${Number(order.total).toFixed(2)}</td></tr>
        </tfoot>
    </table>
    <p class="footer">Este documento no tiene validez tributaria ante SUNAT.<br>¡Gracias por su compra! 🙌</p>
    </body></html>`;

    const w = window.open('', '_blank', 'width=480,height=700');
    w.document.write(html);
    w.document.close();
    w.onload = () => w.print();
};

// enviar WhatsApp desde la tarjeta del pedido
window.sendOrderWhatsApp = async function(id) {
    const orders = await getOrders();
    const order = orders.find(o => o.id === id);
    if (order) openWhatsApp(order, window._kioscoSettings);
};

window.openOrderModal = async function(id) {
    try {
        currentOrderId = id;
        const orders = await getOrders();
        const order = orders.find(o => o.id === id);
        if (order) {
            const orderDetails = document.getElementById('orderDetails');
            if (orderDetails) {
                orderDetails.innerHTML = `
                    <div style="padding: 1rem;">
                        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.8rem;">
                            <p style="margin:0;"><strong>Pedido #${order.id}</strong></p>
                            <small style="color:#888;">${formatDate(order)} · ${timeAgo(order)}</small>
                        </div>
                        <p><strong>Cliente:</strong> ${escapeHtml(getOrderName(order))}</p>
                        <p><strong>Teléfono:</strong> ${getOrderPhone(order)}</p>
                        ${order.customer_dni ? `<p><strong>DNI:</strong> ${escapeHtml(order.customer_dni)}</p>` : ''}
                        <p><strong>Dirección:</strong> ${escapeHtml(order.address || '—')}</p>
                        ${order.reference ? `<p><strong>Referencia:</strong> ${escapeHtml(order.reference)}</p>` : ''}
                        <p><strong>Método de pago:</strong> ${escapeHtml(order.payment_method || order.paymentMethod || '—')}</p>
                        <p><strong>Total:</strong> <span style="color:#27ae60; font-weight:700;">S/ ${Number(order.total).toFixed(2)}</span></p>
                        ${order.voucher ? `<div style="margin:0.5rem 0;"><strong>📸 Comprobante:</strong><br><img src="${escapeHtml(order.voucher)}" alt="Comprobante de pago" style="max-width:100%;max-height:200px;border-radius:8px;margin-top:0.4rem;border:1px solid #ddd;"></div>` : ''}
                        <hr style="margin:0.8rem 0;">
                        <p><strong>Productos:</strong></p>
                        <ul class="order-items-list">
                            ${(order.items || []).map(i => `<li>${escapeHtml(i.name)} x${i.quantity} — S/ ${(i.price * i.quantity).toFixed(2)}</li>`).join('')}
                        </ul>
                        <div style="margin-top:1rem;display:flex;gap:0.5rem;flex-direction:column;">
                            <button onclick="window.sendOrderWhatsApp(${order.id})"
                                style="background:#25d366; color:#fff; border:none; padding:0.5rem 1rem; border-radius:8px; cursor:pointer; width:100%; font-size:0.9rem;">
                                💬 Enviar resumen por WhatsApp
                            </button>
                            <button onclick="window.generateReceipt(${order.id})"
                                style="background:#4F46E5; color:#fff; border:none; padding:0.5rem 1rem; border-radius:8px; cursor:pointer; width:100%; font-size:0.9rem;">
                                🧾 Generar comprobante (PDF)
                            </button>
                        </div>
                    </div>
                `;
            }
            const statusSelect = document.getElementById('orderStatus');
            if (statusSelect) statusSelect.value = order.status;
            const modal = document.getElementById('orderModal');
            if (modal) { modal.style.display = 'flex'; modal.classList.add('active'); }
        }
    } catch (error) {
        console.error('Error abriendo modal de pedido:', error);
        showToast('Error al cargar detalles del pedido', true);
    }
};

document.getElementById('updateOrderBtn')?.addEventListener('click', async () => {
    try {
        const newStatus = document.getElementById('orderStatus').value;
        const order = getOrderById(currentOrderId);
        if (await updateOrderStatus(currentOrderId, newStatus)) {
            await renderOrders();
            await updateStats();
            await updateCharts();
            showToast('✅ Estado del pedido actualizado');
            const modal = document.getElementById('orderModal');
            if (modal) { modal.style.display = 'none'; modal.classList.remove('active'); }

            // ── WhatsApp al cliente tras cambio de estado ──
            const customerPhone = (order?.customer_phone || order?.phone || '').replace(/\D/g, '');
            if (customerPhone) {
                const statusEmojis = {
                    confirmed:  '✅ Pago validado',
                    preparing:  '🍳 Preparando',
                    on_the_way: '🚗 En camino',
                    delivered:  '🚚 Entregado',
                    cancelled:  '❌ Cancelado',
                    pending:    '⏳ Pendiente'
                };
                const statusLabel = statusEmojis[newStatus] || newStatus;
                const itemsText = (order?.items || []).map(i => `• ${i.name} x${i.quantity}`).join('\n');
                const waMsg = encodeURIComponent(
`Hola ${order?.customer_name || 'cliente'} 👋
Tu pedido *#${currentOrderId}* ha sido actualizado:

📌 Estado: *${statusLabel}*

🛒 Productos:
${itemsText}

💰 Total: S/ ${Number(order?.total || 0).toFixed(2)}

${newStatus === 'confirmed'  ? '¡Ya estamos procesando tu pedido! 🎉' : ''}${newStatus === 'preparing' ? 'Estamos preparando tu pedido, pronto saldrá. 🍳' : ''}${newStatus === 'delivered' ? '¡Tu pedido está en camino! 🚚' : ''}${newStatus === 'cancelled'  ? 'Si tienes alguna duda contáctanos. ❓' : ''}`
                );
                // Pequeño banner de confirmación
                const banner = document.createElement('div');
                banner.style.cssText = `position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:#fff;border:2px solid #25d366;border-radius:12px;padding:1rem 1.5rem;box-shadow:0 4px 20px rgba(0,0,0,0.2);z-index:9999;text-align:center;max-width:340px;width:90%;`;
                banner.innerHTML = `
                    <p style="margin:0 0 0.4rem;font-weight:700;">📲 Notificar al cliente</p>
                    <p style="margin:0 0 0.8rem;font-size:0.82rem;color:#555;">¿Avisarle sobre el cambio de estado por WhatsApp?</p>
                    <div style="display:flex;gap:0.5rem;justify-content:center;">
                        <a href="https://wa.me/${customerPhone}?text=${waMsg}" target="_blank"
                           onclick="this.closest('div[style]').remove()"
                           style="background:#25d366;color:#fff;padding:0.5rem 1.1rem;border-radius:8px;text-decoration:none;font-weight:600;font-size:0.9rem;">
                            💬 Enviar WhatsApp
                        </a>
                        <button onclick="this.closest('div[style]').remove()"
                            style="background:#eee;border:none;padding:0.5rem 1rem;border-radius:8px;cursor:pointer;font-size:0.9rem;">
                            Omitir
                        </button>
                    </div>
                `;
                document.body.appendChild(banner);
                setTimeout(() => banner?.remove(), 15000);
            }
        }
    } catch (error) {
        console.error('Error actualizando pedido:', error);
        showToast('Error al actualizar estado', true);
    }
});

document.getElementById('orderStatusFilter')?.addEventListener('change', async () => { await renderOrders(); });

// ========== CRUD CLIENTES ==========
async function renderCustomers() {
    if (isLoading.customers) return;
    isLoading.customers = true;
    
    try {
        const customers = await getCustomers();
        const searchTerm = document.getElementById('searchCustomer')?.value.toLowerCase() || '';
        const filtered = searchTerm ? customers.filter(c => 
            (c.name || '').toLowerCase().includes(searchTerm) || (c.phone || '').includes(searchTerm)
        ) : customers;
        
        const container = document.getElementById('customersList');
        if (!container) return;
        
        if (filtered.length === 0) {
            container.innerHTML = '<div class="customer-card">No hay clientes registrados</div>';
            return;
        }
        
        container.innerHTML = filtered.map(c => `
            <div class="customer-card">
                <div>
                    <strong>${escapeHtml(c.name || '—')}</strong><br>
                    <small>📞 ${c.phone || '—'}</small><br>
                    <small>📍 ${escapeHtml(c.address || 'Sin dirección')}</small><br>
                    <small>💰 Total gastado: S/ ${Number(c.total_spent || c.totalSpent || 0).toFixed(2)}</small>
                </div>
                <div style="display:flex; flex-direction:column; gap:0.4rem; align-items:flex-end;">
                    <button class="btn-edit" onclick="window.viewCustomerHistory('${c.phone}')">📋 Ver historial</button>
                    <button onclick="window.open('https://wa.me/${(c.phone||'').replace(/\\D/g,'')}','_blank')"
                        style="background:#25d366;color:#fff;border:none;padding:0.35rem 0.8rem;border-radius:8px;cursor:pointer;font-size:0.8rem;">
                        💬 WhatsApp
                    </button>
                </div>
            </div>
        `).join('');
    } catch (error) {
        console.error('Error renderizando clientes:', error);
        showToast('Error al cargar clientes', true);
    } finally {
        isLoading.customers = false;
    }
}

window.viewCustomerHistory = async function(phone) {
    try {
        const orders = await getOrdersByPhone(phone);
        const customer = (await getCustomers()).find(c => c.phone === phone);
        
        const historyHtml = `
            <div style="padding: 1rem;">
                <h4 style="margin:0 0 0.3rem;">${escapeHtml(customer?.name || 'Cliente')}</h4>
                <p style="margin:0.2rem 0;">📞 ${phone}</p>
                <p style="margin:0.2rem 0;">📍 ${escapeHtml(customer?.address || 'Sin dirección')}</p>
                <p style="margin:0.2rem 0;">💰 Total gastado: S/ ${Number(customer?.total_spent || 0).toFixed(2)}</p>
                <hr style="margin: 1rem 0;">
                <h5 style="margin:0 0 0.5rem;">Historial de Pedidos (${orders.length})</h5>
                ${orders.map(o => `
                    <div style="padding: 0.8rem; border-left: 3px solid ${getStatusBorderColor(o.status)}; margin-bottom:0.6rem; background:#f9f9f9; border-radius:0 6px 6px 0;">
                        <strong>#${o.id}</strong> · <small style="color:#888;">${formatDate(o)}</small><br>
                        Total: <strong>S/ ${Number(o.total).toFixed(2)}</strong> · ${getStatusText(o.status)}<br>
                        <small style="color:#666;">${(o.items || []).map(i => `${escapeHtml(i.name)} x${i.quantity}`).join(', ')}</small>
                    </div>
                `).join('')}
                ${orders.length === 0 ? '<p style="color:#888;">No tiene pedidos realizados</p>' : ''}
            </div>
        `;
        const historyContainer = document.getElementById('customerHistory');
        if (historyContainer) historyContainer.innerHTML = historyHtml;
        const modal = document.getElementById('customerModal');
        if (modal) { modal.style.display = 'flex'; modal.classList.add('active'); }
    } catch (error) {
        console.error('Error viendo historial:', error);
        showToast('Error al cargar historial', true);
    }
};

document.getElementById('searchCustomer')?.addEventListener('input', async () => { await renderCustomers(); });

// ========== EXPORTAR A EXCEL (SheetJS) ==========
async function exportReportToExcel(type) {
    // Cargar SheetJS dinámicamente si no está cargado
    if (!window.XLSX) {
        await new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
            s.onload = resolve; s.onerror = reject;
            document.head.appendChild(s);
        });
    }
    const XLSX = window.XLSX;
    const wb = XLSX.utils.book_new();
    const dateStr = new Date().toLocaleDateString('es-PE', { timeZone: 'America/Lima' });

    if (type === 'daily' || type === 'all') {
        const daily = await getDailySales(30);
        const data = [['Fecha', 'Total Ventas (S/)'], ...daily.map(d => [d.date, Number(d.total.toFixed(2))])];
        const ws = XLSX.utils.aoa_to_sheet(data);
        ws['!cols'] = [{ wch: 14 }, { wch: 18 }];
        XLSX.utils.book_append_sheet(wb, ws, 'Ventas Diarias');
    }
    if (type === 'monthly' || type === 'all') {
        const monthly = await getMonthlySales();
        const data = [['Mes', 'Total Ventas (S/)'], ...Object.entries(monthly).map(([m, t]) => [m, Number(Number(t).toFixed(2))])];
        const ws = XLSX.utils.aoa_to_sheet(data);
        ws['!cols'] = [{ wch: 16 }, { wch: 18 }];
        XLSX.utils.book_append_sheet(wb, ws, 'Ventas Mensuales');
    }
    if (type === 'top' || type === 'all') {
        const top = getTopSellingProducts(20);
        const data = [['Producto', 'Categoría', 'Unidades Vendidas', 'Ingresos (S/)'],
            ...top.map(p => [p.name, p.category, p.sales || 0, Number(((p.sales || 0) * p.price).toFixed(2))])];
        const ws = XLSX.utils.aoa_to_sheet(data);
        ws['!cols'] = [{ wch: 28 }, { wch: 16 }, { wch: 18 }, { wch: 16 }];
        XLSX.utils.book_append_sheet(wb, ws, 'Top Productos');
    }
    if (type === 'category' || type === 'all') {
        const byCategory = await getSalesByCategory();
        const data = [['Categoría', 'Ingresos (S/)'], ...byCategory.map(c => [c.category, Number(c.total.toFixed(2))])];
        const ws = XLSX.utils.aoa_to_sheet(data);
        ws['!cols'] = [{ wch: 20 }, { wch: 16 }];
        XLSX.utils.book_append_sheet(wb, ws, 'Ventas por Categoría');
    }
    if (type === 'payment' || type === 'all') {
        const byPayment = await getSalesByPaymentMethod();
        const data = [['Método', 'N° Pedidos', 'Ingresos (S/)'], ...byPayment.map(p => [p.method, p.count, Number(p.total.toFixed(2))])];
        const ws = XLSX.utils.aoa_to_sheet(data);
        ws['!cols'] = [{ wch: 16 }, { wch: 14 }, { wch: 16 }];
        XLSX.utils.book_append_sheet(wb, ws, 'Métodos de Pago');
    }
    if (type === 'customers' || type === 'all') {
        const topCust = await getTopCustomers(50);
        const data = [['Cliente', 'Teléfono', 'Total Gastado (S/)'],
            ...topCust.map(c => [c.name || '—', c.phone, Number(Number(c.total_spent || 0).toFixed(2))])];
        const ws = XLSX.utils.aoa_to_sheet(data);
        ws['!cols'] = [{ wch: 24 }, { wch: 14 }, { wch: 18 }];
        XLSX.utils.book_append_sheet(wb, ws, 'Top Clientes');
    }
    if (type === 'range') {
        const start = document.getElementById('reportStartDate')?.value;
        const end = document.getElementById('reportEndDate')?.value;
        if (start && end) {
            const byProduct = await getSalesByProductInRange(start, end);
            const data = [['Producto', 'Unidades', 'Ingresos (S/)'], ...byProduct.map(p => [p.name, p.quantity, Number(p.revenue.toFixed(2))])];
            const ws = XLSX.utils.aoa_to_sheet(data);
            ws['!cols'] = [{ wch: 28 }, { wch: 14 }, { wch: 16 }];
            XLSX.utils.book_append_sheet(wb, ws, `Ventas ${start} a ${end}`);
        }
    }
    if (type === 'all') {
        const orders = await getOrders();
        const data = [['ID', 'Cliente', 'Teléfono', 'Dirección', 'Total (S/)', 'Estado', 'Fecha'],
            ...orders.map(o => [o.id, o.customer_name, o.customer_phone, o.address, Number(o.total), getStatusText(o.status), new Date(o.created_at).toLocaleString('es-PE', { timeZone: 'America/Lima' })])];
        const ws = XLSX.utils.aoa_to_sheet(data);
        ws['!cols'] = [{ wch: 6 }, { wch: 22 }, { wch: 14 }, { wch: 30 }, { wch: 12 }, { wch: 16 }, { wch: 18 }];
        XLSX.utils.book_append_sheet(wb, ws, 'Todos los Pedidos');
    }

    const filename = `reporte_kiosco_${type}_${dateStr.replace(/\//g,'-')}.xlsx`;
    XLSX.writeFile(wb, filename);
    showToast(`✅ Excel "${filename}" descargado`);
}


// Mostrar/ocultar el selector de rango de fechas según el tipo de reporte
document.getElementById('reportType')?.addEventListener('change', (e) => {
    const rangeEl = document.getElementById('reportDateRange');
    if (rangeEl) rangeEl.style.display = e.target.value === 'range' ? 'flex' : 'none';
});

document.getElementById('generateReportBtn')?.addEventListener('click', async () => {
    try {
        const type = document.getElementById('reportType').value;
        const container = document.getElementById('reportContent');
        if (!container) return;
        
        if (type === 'daily') {
            const daily = await getDailySales(7);
            const total7 = daily.reduce((s, d) => s + d.total, 0);
            container.innerHTML = `
                <table class="report-table">
                    <thead><tr><th>Fecha</th><th>Total Ventas</th></tr></thead>
                    <tbody>${daily.map(d => `<tr><td>${d.date}</td><td>S/ ${d.total.toFixed(2)}</td></tr>`).join('')}</tbody>
                </table>
                <p style="margin-top: 1rem; font-weight: bold;">Total 7 días: S/ ${total7.toFixed(2)}</p>
            `;
        } else if (type === 'monthly') {
            const monthly = await getMonthlySales();
            const total = Object.values(monthly).reduce((s, t) => s + t, 0);
            container.innerHTML = `
                <table class="report-table">
                    <thead><tr><th>Mes</th><th>Total Ventas</th></tr></thead>
                    <tbody>${Object.entries(monthly).map(([m, t]) => `<tr><td>${m}</td><td>S/ ${t.toFixed(2)}</td></tr>`).join('')}</tbody>
                </table>
                <p style="margin-top: 1rem; font-weight: bold;">Total general: S/ ${total.toFixed(2)}</p>
            `;
        } else if (type === 'top') {
            const top = getTopSellingProducts(10);
            container.innerHTML = `
                <table class="report-table">
                    <thead><tr><th>Producto</th><th>Categoría</th><th>Unidades Vendidas</th><th>Ingresos</th></tr></thead>
                    <tbody>${top.map(p => `<tr><td>${escapeHtml(p.name)}</td><td>${escapeHtml(p.category)}</td><td>${p.sales || 0}</td><td>S/ ${((p.sales || 0) * p.price).toFixed(2)}</td></tr>`).join('')}</tbody>
                </table>
            `;
        } else if (type === 'category') {
            const byCategory = await getSalesByCategory();
            const total = byCategory.reduce((s, c) => s + c.total, 0);
            container.innerHTML = `
                <table class="report-table">
                    <thead><tr><th>Categoría</th><th>Ingresos</th><th>% del total</th></tr></thead>
                    <tbody>${byCategory.map(c => `<tr><td>${escapeHtml(c.category)}</td><td>S/ ${c.total.toFixed(2)}</td><td>${total > 0 ? ((c.total / total) * 100).toFixed(1) : 0}%</td></tr>`).join('')}</tbody>
                </table>
                <p style="margin-top: 1rem; font-weight: bold;">Total: S/ ${total.toFixed(2)}</p>
            `;
        } else if (type === 'payment') {
            const byPayment = await getSalesByPaymentMethod();
            const methodLabels = { yape: '📱 Yape', plin: '📱 Plin', efectivo: '💵 Efectivo' };
            const total = byPayment.reduce((s, p) => s + p.total, 0);
            container.innerHTML = `
                <table class="report-table">
                    <thead><tr><th>Método</th><th>N° Pedidos</th><th>Ingresos</th></tr></thead>
                    <tbody>${byPayment.map(p => `<tr><td>${methodLabels[p.method] || escapeHtml(p.method)}</td><td>${p.count}</td><td>S/ ${p.total.toFixed(2)}</td></tr>`).join('')}</tbody>
                </table>
                <p style="margin-top: 1rem; font-weight: bold;">Total: S/ ${total.toFixed(2)}</p>
            `;
        } else if (type === 'customers') {
            const top = await getTopCustomers(15);
            container.innerHTML = `
                <table class="report-table">
                    <thead><tr><th>Cliente</th><th>Teléfono</th><th>Total Gastado</th></tr></thead>
                    <tbody>${top.map(c => `<tr><td>${escapeHtml(c.name || '—')}</td><td>${escapeHtml(c.phone)}</td><td>S/ ${Number(c.total_spent || 0).toFixed(2)}</td></tr>`).join('')}</tbody>
                </table>
            `;
        } else if (type === 'range') {
            const start = document.getElementById('reportStartDate')?.value;
            const end = document.getElementById('reportEndDate')?.value;
            if (!start || !end) {
                showToast('⚠️ Selecciona fecha de inicio y fin', true);
                return;
            }
            const byProduct = await getSalesByProductInRange(start, end);
            const total = byProduct.reduce((s, p) => s + p.revenue, 0);
            container.innerHTML = `
                <p style="margin-bottom:0.8rem;color:#666;">Del ${start} al ${end}</p>
                <table class="report-table">
                    <thead><tr><th>Producto</th><th>Unidades</th><th>Ingresos</th></tr></thead>
                    <tbody>${byProduct.length ? byProduct.map(p => `<tr><td>${escapeHtml(p.name)}</td><td>${p.quantity}</td><td>S/ ${p.revenue.toFixed(2)}</td></tr>`).join('') : '<tr><td colspan="3" style="text-align:center;">Sin ventas en ese rango</td></tr>'}</tbody>
                </table>
                <p style="margin-top: 1rem; font-weight: bold;">Total: S/ ${total.toFixed(2)}</p>
            `;
        }
        // Botón exportar Excel debajo del reporte
        const existingBtn = document.getElementById('exportReportExcelBtn');
        if (!existingBtn) {
            const btn = document.createElement('button');
            btn.id = 'exportReportExcelBtn';
            btn.className = 'btn-primary';
            btn.style.cssText = 'margin-top:1rem;width:100%;';
            btn.innerHTML = '📊 Exportar a Excel';
            btn.onclick = () => exportReportToExcel(type);
            container.appendChild(btn);
        } else {
            existingBtn.onclick = () => exportReportToExcel(type);
        }
    } catch (error) {
        console.error('Error generando reporte:', error);
        showToast('Error al generar reporte', true);
    }
});

// ========== AUDITORÍA ==========
async function renderAudit() {
    if (isLoading.audit) return;
    isLoading.audit = true;
    
    try {
        const logs = await getAuditLogs();
        const container = document.getElementById('auditList');
        if (!container) return;
        
        if (logs.length === 0) {
            container.innerHTML = '<div class="audit-item">No hay registros de auditoría</div>';
            return;
        }
        
        const auditIcons = {
            nuevo_pedido:        { icon: '🛒', label: 'Nuevo pedido',         color: '#4CAF50' },
            cambio_estado:       { icon: '🔄', label: 'Cambio de estado',     color: '#2196F3' },
            pedido_fallido:      { icon: '❌', label: 'Pedido fallido',       color: '#f44336' },
            crear_producto:      { icon: '📦', label: 'Producto creado',      color: '#9C27B0' },
            actualizar_producto: { icon: '✏️', label: 'Producto editado',     color: '#FF9800' },
            eliminar_producto:   { icon: '🗑️', label: 'Producto eliminado',   color: '#f44336' },
            crear_categoria:     { icon: '📂', label: 'Categoría creada',     color: '#9C27B0' },
            actualizar_categoria:{ icon: '✏️', label: 'Categoría editada',    color: '#FF9800' },
            eliminar_categoria:  { icon: '🗑️', label: 'Categoría eliminada',  color: '#f44336' },
            nuevo_cliente:       { icon: '👤', label: 'Cliente registrado',   color: '#00BCD4' },
            configuracion:       { icon: '⚙️', label: 'Configuración',        color: '#607D8B' },
            limpiar_auditoria:   { icon: '🧹', label: 'Auditoría limpiada',   color: '#795548' },
        };
        container.innerHTML = logs.slice(0, 100).map(log => {
            const meta = auditIcons[log.action] || { icon: '📋', label: log.action, color: '#888' };
            return `
            <div class="audit-item" style="display:flex;align-items:flex-start;gap:0.75rem;padding:0.75rem;border-radius:8px;margin-bottom:0.4rem;background:var(--bg-secondary,#f9f9f9);border-left:3px solid ${meta.color};">
                <span style="font-size:1.2rem;line-height:1;">${meta.icon}</span>
                <div style="flex:1;min-width:0;">
                    <strong style="color:${meta.color};font-size:0.85rem;">${meta.label}</strong><br>
                    <span style="font-size:0.82rem;color:var(--text-secondary,#555);">${escapeHtml(log.details)}</span>
                </div>
                <small style="color:#888;white-space:nowrap;font-size:0.75rem;">${log.created_at ? new Date(log.created_at).toLocaleString('es-PE', { dateStyle:'short', timeStyle:'short', timeZone: 'America/Lima' }) : '—'}</small>
            </div>`;
        }).join('');
    } catch (error) {
        console.error('Error renderizando auditoría:', error);
        showToast('Error al cargar auditoría', true);
    } finally {
        isLoading.audit = false;
    }
}

document.getElementById('clearAuditBtn')?.addEventListener('click', () => {
    showConfirm('Limpiar Auditoría', '¿Limpiar todo el registro de auditoría?', async () => {
        try {
            await clearAuditLogs();
            await renderAudit();
            showToast('✅ Registro limpiado');
        } catch (error) {
            console.error('Error limpiando auditoría:', error);
            showToast('Error al limpiar registro', true);
        }
    });
});

// ========== CONFIGURACIÓN ==========
async function loadSettings() {
    try {
        const settings = await getSettings();
        document.getElementById('storeName').value = settings.storeName;
        document.getElementById('whatsappNumber').value = settings.whatsappNumber;
        document.getElementById('currency').value = settings.currency;
        document.getElementById('taxRate').value = settings.taxRate;
        document.getElementById('shippingCost').value = settings.shippingCost;
        document.getElementById('freeShippingMin').value = settings.freeShippingMin;
        document.getElementById('enableCardPayment').checked = settings.enableCardPayment !== false;
        document.getElementById('storeNameDisplay').textContent = settings.storeName;
    } catch (error) {
        console.error('Error cargando configuración:', error);
        showToast('Error al cargar configuración', true);
    }
}

document.getElementById('saveSettingsBtn')?.addEventListener('click', async () => {
    try {
        await updateSettings({
            storeName: document.getElementById('storeName').value,
            whatsappNumber: document.getElementById('whatsappNumber').value,
            currency: document.getElementById('currency').value,
            taxRate: parseFloat(document.getElementById('taxRate').value),
            shippingCost: parseFloat(document.getElementById('shippingCost').value),
            freeShippingMin: parseFloat(document.getElementById('freeShippingMin').value),
            enableCardPayment: document.getElementById('enableCardPayment').checked
        });
        document.getElementById('storeNameDisplay').textContent = document.getElementById('storeName').value;
        showToast('✅ Configuración guardada');
    } catch (error) {
        console.error('Error guardando configuración:', error);
        showToast('Error al guardar configuración', true);
    }
});

document.getElementById('resetSettingsBtn')?.addEventListener('click', () => {
    showConfirm('Restablecer Configuración', '¿Restablecer configuración a valores predeterminados?', async () => {
        try {
            await updateSettings({
                storeName: 'Kiosco',
                whatsappNumber: '51914491874',
                currency: 'S/',
                taxRate: 18,
                shippingCost: 3.50,
                freeShippingMin: 20,
                enableCardPayment: true
            });
            await loadSettings();
            showToast('✅ Configuración restablecida');
        } catch (error) {
            console.error('Error restableciendo configuración:', error);
            showToast('Error al restablecer configuración', true);
        }
    });
});

// ========== ADMINISTRADORES ==========
async function loadAdminsList() {
    const container = document.getElementById('adminsList');
    if (!container) return;
    try {
        const admins = await supabase.get('admins', '?select=id,name,phone&order=id.asc');
        container.innerHTML = admins.length ? admins.map(a => `
            <div class="admin-row" style="display:flex;align-items:center;gap:0.8rem;padding:0.6rem 0.8rem;border-radius:0.7rem;background:rgba(102,126,234,0.06);margin-bottom:0.5rem;">
                <span style="flex:1;font-weight:600;">${escapeHtml(a.name || 'Sin nombre')}</span>
                <span style="color:#888;font-size:0.85rem;">${escapeHtml(a.phone)}</span>
                <button class="delete-admin-btn" data-id="${a.id}" title="Eliminar" style="background:none;border:none;cursor:pointer;font-size:1rem;">🗑️</button>
            </div>
        `).join('') : '<p style="color:#888;font-size:0.9rem;">Aún no hay administradores registrados</p>';

        container.querySelectorAll('.delete-admin-btn').forEach(btn => {
            btn.addEventListener('click', async () => {
                showConfirm('Eliminar Administrador', '¿Quitarle el acceso a este administrador?', async () => {
                    try {
                        await supabase.delete('admins', `?id=eq.${btn.dataset.id}`);
                        showToast('✅ Administrador eliminado');
                        await loadAdminsList();
                    } catch (error) {
                        console.error('Error eliminando administrador:', error);
                        showToast('Error al eliminar administrador', true);
                    }
                });
            });
        });
    } catch (error) {
        console.error('Error cargando administradores:', error);
        container.innerHTML = '<p style="color:#e74c3c;">Error al cargar administradores</p>';
    }
}

document.getElementById('addAdminBtn')?.addEventListener('click', async () => {
    const name     = document.getElementById('newAdminName')?.value.trim() || '';
    const phone    = document.getElementById('newAdminPhone')?.value.trim() || '';
    const password = document.getElementById('newAdminPassword')?.value || '';

    if (!name) { showToast('⚠️ Ingresa el nombre', true); return; }
    if (!/^\d{9}$/.test(phone)) { showToast('⚠️ El teléfono debe tener 9 dígitos', true); return; }
    if (!/^\d{6}$/.test(password)) { showToast('⚠️ La contraseña debe tener 6 dígitos', true); return; }

    const btn = document.getElementById('addAdminBtn');
    btn.disabled = true;
    btn.textContent = '⏳ Registrando...';

    try {
        // Mismo hash SHA-256 que usa el login, calculado en el navegador
        const encoded = new TextEncoder().encode(password);
        const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
        const hashHex = Array.from(new Uint8Array(hashBuffer))
            .map(b => b.toString(16).padStart(2, '0')).join('');

        await supabase.post('admins', { name, phone, password_hash: hashHex });

        document.getElementById('newAdminName').value = '';
        document.getElementById('newAdminPhone').value = '';
        document.getElementById('newAdminPassword').value = '';

        showToast('✅ Administrador registrado');
        await loadAdminsList();
    } catch (error) {
        console.error('Error registrando administrador:', error);
        const msg = error?.message?.includes('duplicate') || error?.code === '23505'
            ? 'Ese teléfono ya está registrado'
            : 'Error al registrar administrador';
        showToast(msg, true);
    } finally {
        btn.disabled = false;
        btn.textContent = '➕ Registrar Administrador';
    }
});

// ========== CERRAR MODALES ==========
function closeAllModals() {
    const modals = ['productModal', 'categoryModal', 'orderModal', 'customerModal', 'confirmModal'];
    modals.forEach(modalId => {
        const modal = document.getElementById(modalId);
        if (modal) { modal.style.display = 'none'; modal.classList.remove('active'); }
    });
}

document.querySelectorAll('.close-modal, .close-product, .close-category, .close-order, .close-customer, .close-confirm').forEach(btn => {
    btn?.addEventListener('click', closeAllModals);
});

window.addEventListener('click', (e) => {
    const modals = ['productModal', 'categoryModal', 'orderModal', 'customerModal', 'confirmModal'];
    modals.forEach(modalId => {
        const modal = document.getElementById(modalId);
        if (e.target === modal) { modal.style.display = 'none'; modal.classList.remove('active'); }
    });
});

// ========== STORAGE LISTENER ==========
window.addEventListener('storage', async (e) => {
    if (e.key === 'kioscoDB') {
        await updateStats();
        if (sections.dashboard.classList.contains('active')) await updateCharts();
        if (sections.products.classList.contains('active')) await renderProducts();
        if (sections.categories.classList.contains('active')) await renderCategories();
        if (sections.orders.classList.contains('active')) await renderOrders();
        if (sections.customers.classList.contains('active')) await renderCustomers();
        if (sections.audit.classList.contains('active')) await renderAudit();
        showToast('📦 Datos actualizados desde otra ventana');
    }
});

// ========== INICIALIZACIÓN ==========
async function init() {
    await initDB();
    await updateStats();
    await renderProducts();
    await renderCategories();
    await renderOrders();
    await renderCustomers();
    await renderAudit();
    await loadSettings();
    await updateCharts();
    await updateCategoryFilter();
    updateBreadcrumb('dashboard');
}

init();
