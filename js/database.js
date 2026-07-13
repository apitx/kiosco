// ============================================================
// js/database.js  — versión Supabase
// Misma API pública que antes, ahora persiste en la nube.
// client.js y client-orders.js también tienen su propio
// loadData/saveData local — revisa el README para migrarlos.
// ============================================================

import { supabase } from './supabase.js';

// ============================================================
// CONSTANTES (sin cambios)
// ============================================================
export const ORDER_STATUS = {
    PENDING:     'pending',
    CONFIRMED:   'confirmed',
    PREPARING:   'preparing',
    ON_THE_WAY:  'on_the_way',
    DELIVERED:   'delivered',
    CANCELLED:   'cancelled'
};

export const STATUS_TEXT = {
    pending:    '⏳ Pendiente',
    confirmed:  '✅ Pago validado',
    preparing:  '🍳 Preparando',
    on_the_way: '🚗 En camino',
    delivered:  '🚚 Entregado',
    cancelled:  '❌ Cancelado'
};

// Cache local (evita re-fetches innecesarios en la misma sesión)
export const db = {
    products:   [],
    categories: [],
    orders:     [],
    customers:  [],
    auditLog:   [],
    settings: {
        storeName:       'Kiosco',
        storeLogo:       '',
        currency:        'S/',
        taxRate:         18,
        shippingCost:    3.50,
        freeShippingMin: 20,
        primaryColor:    '#667eea',
        whatsappNumber:  '51914491874',
        enableCardPayment: true
    },
    stats: {
        totalSales:     0,
        totalRevenue:   0,
        totalCustomers: 0,
        totalOrders:    0,
        pendingOrders:  0,
        lowStockCount:  0
    }
};

// ============================================================
// AUDITORÍA
// ============================================================
export async function addAuditLog(action, details = '') {
    try {
        const admin = sessionStorage.getItem('adminPhone') || 'system';
        const log = await supabase.post('audit_log', { action, details, admin });
        db.auditLog.unshift(log);
        if (db.auditLog.length > 500) db.auditLog = db.auditLog.slice(0, 500);
        return log;
    } catch (e) {
        console.error('addAuditLog:', e);
        return null;
    }
}

export async function getAuditLogs() {
    try {
        db.auditLog = await supabase.get('audit_log', '?order=created_at.desc&limit=500');
        return [...db.auditLog];
    } catch (e) {
        console.error('getAuditLogs:', e);
        return [];
    }
}

export async function clearAuditLogs() {
    try {
        await supabase.delete('audit_log', '?id=gt.0');
        db.auditLog = [];
        await addAuditLog('limpiar_auditoria', 'Limpió registro de auditoría');
    } catch (e) {
        console.error('clearAuditLogs:', e);
    }
}

// ============================================================
// ESTADÍSTICAS
// ============================================================
export function updateStats() {
    const delivered    = db.orders.filter(o => o.status === ORDER_STATUS.DELIVERED);
    const pending      = db.orders.filter(o => o.status === ORDER_STATUS.PENDING);
    const lowStock     = db.products.filter(p => p.stock <= 5);

    db.stats.totalOrders    = db.orders.length;
    db.stats.totalRevenue   = delivered.reduce((s, o) => s + Number(o.total), 0);
    db.stats.totalCustomers = db.customers.length;
    db.stats.totalSales     = delivered.reduce((s, o) => {
        return s + (o.items || []).reduce((si, i) => si + i.quantity, 0);
    }, 0);
    db.stats.pendingOrders  = pending.length;
    db.stats.lowStockCount  = lowStock.length;
}

export function getStats() {
    updateStats();
    return { ...db.stats };
}

export function getDashboardStats() {
    updateStats();
    return {
        totalProducts:  db.products.length,
        totalOrders:    db.stats.totalOrders,
        totalRevenue:   db.stats.totalRevenue,
        totalCustomers: db.stats.totalCustomers,
        pendingOrders:  db.stats.pendingOrders,
        lowStockCount:  db.stats.lowStockCount
    };
}

// ============================================================
// PRODUCTOS
// ============================================================
export async function getProducts() {
    try {
        const rows = await supabase.get('products', '?order=id.asc');
        // en la DB la columna se llama image_url, aquí la uso como 'image'
        db.products = rows.map(p => ({
            ...p,
            image: (p.image_url && !p.image_url.startsWith('assets/')) ? p.image_url : ''
        }));
        return [...db.products];
    } catch (e) {
        console.error('getProducts:', e);
        return [];
    }
}

export function getProductById(id) {
    return db.products.find(p => p.id === id) || null;
}

export async function addProduct(product) {
    try {
        const newProduct = await supabase.post('products', {
            name:      product.name,
            price:     product.price,
            stock:     product.stock,
            category:  product.category,
            image_url: product.image || '',
            sales:     0
        });
        newProduct.image = newProduct.image_url || '';
        db.products.push(newProduct);
        await addAuditLog('crear_producto', `Creó producto: ${newProduct.name} (S/ ${newProduct.price})`);
        return newProduct;
    } catch (e) {
        console.error('addProduct:', e);
        return null;
    }
}

export async function updateProduct(id, updatedData) {
    try {
        // en la DB la columna se llama image_url, aquí la uso como 'image'
        const payload = { ...updatedData };
        if ('image' in payload) {
            payload.image_url = payload.image;
            delete payload.image;
        }
        const updated = await supabase.patch('products', `?id=eq.${id}`, payload);
        if (updated) updated.image = updated.image_url || '';
        const index = db.products.findIndex(p => p.id === id);
        if (index !== -1) db.products[index] = { ...db.products[index], ...updated };
        await addAuditLog('actualizar_producto', `Actualizó producto ID ${id}`);
        return db.products[index] || updated;
    } catch (e) {
        console.error('updateProduct:', e);
        return null;
    }
}

export async function deleteProduct(id) {
    try {
        const product = getProductById(id);
        await supabase.delete('products', `?id=eq.${id}`);
        db.products = db.products.filter(p => p.id !== id);
        await addAuditLog('eliminar_producto', `Eliminó producto: ${product?.name || id}`);
        return true;
    } catch (e) {
        console.error('deleteProduct:', e);
        return false;
    }
}

export async function updateStock(id, quantity) {
    try {
        const product = getProductById(id);
        if (!product || product.stock < quantity) return false;
        const newStock = product.stock - quantity;
        // Solo actualizar stock, NO las ventas (las ventas se cuentan al entregar el pedido)
        await supabase.patch('products', `?id=eq.${id}`, { stock: newStock });
        product.stock = newStock;
        return true;
    } catch (e) {
        console.error('updateStock:', e);
        return false;
    }
}

export function getLowStockProducts(threshold = 5) {
    return db.products.filter(p => p.stock <= threshold);
}

export function getTopProducts(limit = 5) {
    return [...db.products].sort((a, b) => (b.sales || 0) - (a.sales || 0)).slice(0, limit);
}

export async function searchProducts(term) {
    try {
        const t = encodeURIComponent(term.toLowerCase());
        // Búsqueda con ilike en Supabase
        const results = await supabase.get('products', `?or=(name.ilike.*${t}*,category.ilike.*${t}*)`);
        return results;
    } catch (e) {
        console.error('searchProducts:', e);
        return db.products.filter(p =>
            p.name.toLowerCase().includes(term.toLowerCase()) ||
            p.category.toLowerCase().includes(term.toLowerCase())
        );
    }
}

// ============================================================
// CATEGORÍAS
// ============================================================
export async function getCategories() {
    try {
        const rows = await supabase.get('categories', '?order=name.asc');
        db.categories = rows.map(r => r.name);
        return [...db.categories];
    } catch (e) {
        console.error('getCategories:', e);
        return [];
    }
}

export async function addCategory(name) {
    try {
        if (!name || db.categories.includes(name)) return false;
        await supabase.post('categories', { name });
        db.categories.push(name);
        await addAuditLog('crear_categoria', `Creó categoría: ${name}`);
        return true;
    } catch (e) {
        console.error('addCategory:', e);
        return false;
    }
}

export async function updateCategory(oldName, newName) {
    try {
        if (db.categories.includes(newName)) return false;
        await supabase.patch('categories', `?name=eq.${encodeURIComponent(oldName)}`, { name: newName });
        // Actualizar productos que usan esta categoría
        const affected = db.products.filter(p => p.category === oldName);
        for (const p of affected) {
            await supabase.patch('products', `?id=eq.${p.id}`, { category: newName });
            p.category = newName;
        }
        const i = db.categories.indexOf(oldName);
        if (i !== -1) db.categories[i] = newName;
        await addAuditLog('actualizar_categoria', `Actualizó categoría: ${oldName} → ${newName}`);
        return true;
    } catch (e) {
        console.error('updateCategory:', e);
        return false;
    }
}

export async function deleteCategory(name) {
    try {
        if (db.products.some(p => p.category === name)) return false;
        await supabase.delete('categories', `?name=eq.${encodeURIComponent(name)}`);
        db.categories = db.categories.filter(c => c !== name);
        await addAuditLog('eliminar_categoria', `Eliminó categoría: ${name}`);
        return true;
    } catch (e) {
        console.error('deleteCategory:', e);
        return false;
    }
}

// ============================================================
// PEDIDOS
// ============================================================
export async function getOrders() {
    try {
        const rows = await supabase.get('orders', '?order=created_at.desc');
        db.orders = rows.map(o => ({ ...o, address: o.delivery_address || '', shipping: o.delivery_cost || 0 }));
        updateStats();
        return [...db.orders];
    } catch (e) {
        console.error('getOrders:', e);
        return [];
    }
}

export function getOrderById(id) {
    return db.orders.find(o => o.id === id) || null;
}

export async function getOrdersByStatus(status) {
    try {
        const rows = await supabase.get('orders', `?status=eq.${status}&order=created_at.desc`);
        return rows.map(o => ({ ...o, address: o.delivery_address || '', shipping: o.delivery_cost || 0 }));
    } catch (e) {
        console.error('getOrdersByStatus:', e);
        return db.orders.filter(o => o.status === status);
    }
}

export async function getOrdersByPhone(phone) {
    try {
        const rows = await supabase.get('orders', `?customer_phone=eq.${encodeURIComponent(phone)}&order=created_at.desc`);
        return rows.map(o => ({ ...o, address: o.delivery_address || '', shipping: o.delivery_cost || 0 }));
    } catch (e) {
        console.error('getOrdersByPhone:', e);
        return db.orders.filter(o => o.phone === phone || o.customer_phone === phone);
    }
}

export async function addOrder(orderData) {
    try {
        // Validar stock
        for (const item of orderData.items) {
            const product = getProductById(item.id);
            if (!product || product.stock < item.quantity) {
                await addAuditLog('pedido_fallido', `Stock insuficiente: ${item.name}`);
                return null;
            }
        }

        const newOrder = await supabase.post('orders', {
            customer_phone:   orderData.phone,
            customer_name:    orderData.name,
            delivery_address: orderData.address || '',
            customer_dni:     orderData.dni     || '',
            reference:        orderData.reference || '',
            voucher:          orderData.voucher   || null,
            items:            orderData.items,
            subtotal:         orderData.subtotal || 0,
            delivery_cost:    orderData.shipping || 0,
            discount:         orderData.discount || 0,
            total:            orderData.total,
            status:           ORDER_STATUS.PENDING,
            payment_method:   orderData.paymentMethod || '',
            type:             orderData.type || 'now',
            notes:            orderData.discountCode ? `Código aplicado: ${orderData.discountCode}` : (orderData.notes || ''),
            delivery_lat:     orderData.lat != null ? orderData.lat : null,
            delivery_lng:     orderData.lng != null ? orderData.lng : null
        });
        // en la DB son delivery_address/delivery_cost, aquí los uso como address/shipping
        newOrder.address  = newOrder.delivery_address || '';
        newOrder.shipping = newOrder.delivery_cost || 0;

        // Actualizar stock
        for (const item of orderData.items) {
            await updateStock(item.id, item.quantity);
        }

        db.orders.unshift(newOrder);

        // Crear/actualizar cliente
        await _upsertCustomer(newOrder);

        await addAuditLog('nuevo_pedido', `Pedido #${newOrder.id} de ${newOrder.customer_name} — S/ ${newOrder.total}`);
        updateStats();
        return newOrder;
    } catch (e) {
        console.error('addOrder:', e);
        return null;
    }
}

async function _upsertCustomer(order) {
    try {
        const phone = order.customer_phone || order.phone;
        const existing = await supabase.get('customers', `?phone=eq.${encodeURIComponent(phone)}`);
        if (existing.length > 0) {
            const c = existing[0];
            const newSpent = Number(c.total_spent || 0) + Number(order.total);
            await supabase.patch('customers', `?phone=eq.${encodeURIComponent(phone)}`, {
                total_spent: newSpent,
                name:    order.customer_name,
                address: order.address
            });
        } else {
            await supabase.post('customers', {
                phone:       phone,
                name:        order.customer_name,
                address:     order.address || '',
                total_spent: order.total
            });
        }
    } catch (e) {
        console.error('_upsertCustomer:', e);
    }
}

export async function updateOrderStatus(id, status) {
    try {
        const order = getOrderById(id);
        if (!order) return false;

        const oldStatus = order.status;

        // Si se cancela un pedido que YA estaba entregado, revertir stock Y ventas
        if (status === ORDER_STATUS.CANCELLED && oldStatus !== ORDER_STATUS.CANCELLED) {
            for (const item of order.items || []) {
                const product = getProductById(item.id);
                if (product) {
                    const newStock = product.stock + item.quantity;
                    const patch = { stock: newStock };
                    // Solo restar ventas si el pedido estaba en delivered
                    if (oldStatus === ORDER_STATUS.DELIVERED) {
                        patch.sales = Math.max(0, (product.sales || 0) - item.quantity);
                        product.sales = patch.sales;
                    }
                    await supabase.patch('products', `?id=eq.${item.id}`, patch);
                    product.stock = newStock;
                }
            }
        }

        // Si pasa a entregado, sumar ventas (solo si antes NO estaba entregado)
        if (status === ORDER_STATUS.DELIVERED && oldStatus !== ORDER_STATUS.DELIVERED) {
            for (const item of order.items || []) {
                const product = getProductById(item.id);
                if (product) {
                    const newSales = (product.sales || 0) + item.quantity;
                    await supabase.patch('products', `?id=eq.${item.id}`, { sales: newSales });
                    product.sales = newSales;
                }
            }
        }

        await supabase.patch('orders', `?id=eq.${id}`, { status });
        order.status = status;

        await addAuditLog('cambio_estado', `Pedido #${id}: ${oldStatus} → ${status}`);
        updateStats();
        return true;
    } catch (e) {
        console.error('updateOrderStatus:', e);
        return false;
    }
}

// ============================================================
// CLIENTES
// ============================================================
export async function getCustomers() {
    try {
        db.customers = await supabase.get('customers', '?order=total_spent.desc');
        return [...db.customers];
    } catch (e) {
        console.error('getCustomers:', e);
        return [];
    }
}

export async function getCustomerByPhone(phone) {
    try {
        const rows = await supabase.get('customers', `?phone=eq.${encodeURIComponent(phone)}`);
        return rows[0] || null;
    } catch (e) {
        console.error('getCustomerByPhone:', e);
        return db.customers.find(c => c.phone === phone) || null;
    }
}

export async function addCustomer(customerData) {
    try {
        const existing = await getCustomerByPhone(customerData.phone);
        if (existing) return false;
        const newCustomer = await supabase.post('customers', {
            phone:   customerData.phone,
            name:    customerData.name,
            address: customerData.address || '',
            total_spent: 0
        });
        db.customers.push(newCustomer);
        await addAuditLog('nuevo_cliente', `Registró cliente: ${newCustomer.name} (${newCustomer.phone})`);
        return newCustomer;
    } catch (e) {
        console.error('addCustomer:', e);
        return null;
    }
}

export async function getCustomerOrders(phone) {
    return getOrdersByPhone(phone);
}

// ============================================================
// REPORTES
// ============================================================
// Fecha (YYYY-MM-DD) en hora de Perú, sin importar la zona horaria del navegador o el servidor
function peruDateStr(date) {
    return date.toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
}

export async function getDailySales(days = 7) {
    try {
        const since = new Date();
        since.setDate(since.getDate() - (days - 1));
        const sinceStr = peruDateStr(since);

        const orders = await supabase.get('orders',
            `?status=eq.delivered&created_at=gte.${sinceStr}&order=created_at.asc`
        );

        const result = [];
        for (let i = days - 1; i >= 0; i--) {
            const date = new Date();
            date.setDate(date.getDate() - i);
            const dateStr = peruDateStr(date);
            const total = orders
                .filter(o => peruDateStr(new Date(o.created_at)) === dateStr)
                .reduce((s, o) => s + Number(o.total), 0);
            result.push({ date: dateStr, total });
        }
        return result;
    } catch (e) {
        console.error('getDailySales:', e);
        return [];
    }
}

export async function getMonthlySales() {
    try {
        const orders = await supabase.get('orders', '?status=eq.delivered&order=created_at.asc');
        const monthly = {};
        orders.forEach(order => {
            const month = new Date(order.created_at).toLocaleString('es', { month: 'short', year: 'numeric', timeZone: 'America/Lima' });
            monthly[month] = (monthly[month] || 0) + Number(order.total);
        });
        return monthly;
    } catch (e) {
        console.error('getMonthlySales:', e);
        return {};
    }
}

export function getTopSellingProducts(limit = 10) {
    return getTopProducts(limit);
}

export function getTotalRevenue() {
    return db.orders
        .filter(o => o.status === ORDER_STATUS.DELIVERED)
        .reduce((s, o) => s + Number(o.total), 0);
}

// ============================================================
// DASHBOARD Y REPORTES — MÉTRICAS AVANZADAS
// ============================================================

// Cuántos pedidos hay en cada estado (para el gráfico de dona)
export async function getOrdersStatusBreakdown() {
    const empty = { pending: 0, confirmed: 0, preparing: 0, on_the_way: 0, delivered: 0, cancelled: 0 };
    try {
        const orders = await supabase.get('orders', '?select=status');
        const counts = { ...empty };
        orders.forEach(o => { if (counts[o.status] !== undefined) counts[o.status]++; });
        return counts;
    } catch (e) {
        console.error('getOrdersStatusBreakdown:', e);
        return empty;
    }
}

// Ingresos por categoría de producto (solo pedidos entregados)
export async function getSalesByCategory() {
    try {
        const [orders, products] = await Promise.all([
            supabase.get('orders', '?status=eq.delivered&select=items'),
            supabase.get('products', '?select=id,category')
        ]);
        const catById = {};
        products.forEach(p => { catById[p.id] = p.category || 'Sin categoría'; });

        const totals = {};
        orders.forEach(o => {
            (o.items || []).forEach(item => {
                const cat = catById[item.id] || 'Sin categoría';
                totals[cat] = (totals[cat] || 0) + Number(item.price) * Number(item.quantity);
            });
        });
        return Object.entries(totals)
            .map(([category, total]) => ({ category, total }))
            .sort((a, b) => b.total - a.total);
    } catch (e) {
        console.error('getSalesByCategory:', e);
        return [];
    }
}

// Ingresos y cantidad de pedidos por método de pago (solo entregados)
export async function getSalesByPaymentMethod() {
    try {
        const orders = await supabase.get('orders', '?status=eq.delivered&select=payment_method,total');
        const totals = {};
        orders.forEach(o => {
            const method = o.payment_method || 'No especificado';
            if (!totals[method]) totals[method] = { total: 0, count: 0 };
            totals[method].total += Number(o.total);
            totals[method].count += 1;
        });
        return Object.entries(totals)
            .map(([method, d]) => ({ method, total: d.total, count: d.count }))
            .sort((a, b) => b.total - a.total);
    } catch (e) {
        console.error('getSalesByPaymentMethod:', e);
        return [];
    }
}

// Ticket promedio (promedio del total de pedidos entregados)
export async function getAverageTicket() {
    try {
        const orders = await supabase.get('orders', '?status=eq.delivered&select=total');
        if (orders.length === 0) return 0;
        return orders.reduce((s, o) => s + Number(o.total), 0) / orders.length;
    } catch (e) {
        console.error('getAverageTicket:', e);
        return 0;
    }
}

// Top clientes por monto total gastado
export async function getTopCustomers(limit = 5) {
    try {
        return await supabase.get('customers', `?order=total_spent.desc&limit=${limit}`);
    } catch (e) {
        console.error('getTopCustomers:', e);
        return [];
    }
}

// Comparación de ingresos: hoy vs ayer (para las tarjetas KPI)
export async function getRevenueComparison() {
    try {
        const today     = peruDateStr(new Date());
        const yesterday = peruDateStr(new Date(Date.now() - 86400000));
        const orders = await supabase.get('orders',
            `?status=eq.delivered&created_at=gte.${yesterday}&select=total,created_at`
        );
        let todayTotal = 0, yesterdayTotal = 0;
        orders.forEach(o => {
            const d = peruDateStr(new Date(o.created_at));
            if (d === today) todayTotal += Number(o.total);
            else if (d === yesterday) yesterdayTotal += Number(o.total);
        });
        const changePct = yesterdayTotal > 0
            ? ((todayTotal - yesterdayTotal) / yesterdayTotal) * 100
            : (todayTotal > 0 ? 100 : 0);
        return { today: todayTotal, yesterday: yesterdayTotal, changePct };
    } catch (e) {
        console.error('getRevenueComparison:', e);
        return { today: 0, yesterday: 0, changePct: 0 };
    }
}

// Pedidos entregados dentro de un rango de fechas (para reportes personalizados)
export async function getSalesInRange(startDate, endDate) {
    try {
        const end = new Date(endDate);
        end.setDate(end.getDate() + 1); // inclusivo: hasta el final del día seleccionado
        const endStr = peruDateStr(end);
        return await supabase.get('orders',
            `?status=eq.delivered&created_at=gte.${startDate}&created_at=lt.${endStr}&order=created_at.asc`
        );
    } catch (e) {
        console.error('getSalesInRange:', e);
        return [];
    }
}

// Ventas por producto dentro de un rango de fechas
export async function getSalesByProductInRange(startDate, endDate) {
    try {
        const orders = await getSalesInRange(startDate, endDate);
        const totals = {};
        orders.forEach(o => {
            (o.items || []).forEach(item => {
                if (!totals[item.name]) totals[item.name] = { quantity: 0, revenue: 0 };
                totals[item.name].quantity += Number(item.quantity);
                totals[item.name].revenue  += Number(item.price) * Number(item.quantity);
            });
        });
        return Object.entries(totals)
            .map(([name, d]) => ({ name, quantity: d.quantity, revenue: d.revenue }))
            .sort((a, b) => b.revenue - a.revenue);
    } catch (e) {
        console.error('getSalesByProductInRange:', e);
        return [];
    }
}

// ============================================================
// CONFIGURACIÓN
// ============================================================
export async function getSettings() {
    try {
        const rows = await supabase.get('settings', '?id=eq.1');
        if (rows.length > 0) {
            const s = rows[0];
            db.settings = {
                storeName:       s.store_name,
                storeLogo:       s.store_logo,
                currency:        s.currency,
                taxRate:         s.tax_rate,
                shippingCost:    Number(s.shipping_cost),
                freeShippingMin: Number(s.free_shipping_min),
                primaryColor:    s.primary_color,
                whatsappNumber:  s.whatsapp_number,
                enableCardPayment: s.enable_card_payment !== false
            };
        }
        return { ...db.settings };
    } catch (e) {
        console.error('getSettings:', e);
        return { ...db.settings };
    }
}

export async function updateSettings(settings) {
    try {
        const mapped = {
            store_name:        settings.storeName,
            store_logo:        settings.storeLogo,
            currency:          settings.currency,
            tax_rate:          settings.taxRate,
            shipping_cost:     settings.shippingCost,
            free_shipping_min: settings.freeShippingMin,
            primary_color:     settings.primaryColor,
            whatsapp_number:   settings.whatsappNumber,
            enable_card_payment: settings.enableCardPayment
        };
        // Quitar undefined
        Object.keys(mapped).forEach(k => mapped[k] === undefined && delete mapped[k]);
        await supabase.patch('settings', '?id=eq.1', mapped);
        db.settings = { ...db.settings, ...settings };
        await addAuditLog('configuracion', 'Actualizó configuración del sistema');
        return { ...db.settings };
    } catch (e) {
        console.error('updateSettings:', e);
        return null;
    }
}

// ============================================================
// INICIALIZACIÓN
// ============================================================
export async function initDB() {
    try {
        // Cargar todo en paralelo para arrancar rápido
        const [products, categories, orders, customers] = await Promise.all([
            getProducts(),
            getCategories(),
            getOrders(),
            getCustomers()
        ]);
        await getSettings();
        updateStats();
        console.log(`✅ Supabase conectado — ${products.length} productos, ${orders.length} pedidos`);
    } catch (e) {
        console.error('❌ Error iniciando DB:', e);
    }
}

// Alias por compatibilidad con código antiguo
export function loadData() { return initDB(); }
export function saveData()  { /* no-op: Supabase guarda automáticamente */ }

// Inicializar al importar
initDB();
