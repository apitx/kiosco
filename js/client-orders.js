// ========== IMPORTS SUPABASE ==========
import { getOrdersByPhone } from './database.js';

// ========== VARIABLES ==========
let isLoading = false;

// ========== SLIDESHOW ==========
const bgSlides   = document.querySelectorAll('.bg-slide');
const indicators = document.querySelectorAll('.indicator');
let currentSlide = 0;
let slideInterval;

function changeSlide(index) {
    if (!bgSlides.length) return;
    bgSlides.forEach(s => s.classList.remove('active'));
    indicators.forEach(i => i.classList.remove('active'));
    bgSlides[index].classList.add('active');
    if (indicators[index]) indicators[index].classList.add('active');
    currentSlide = index;
}
function nextSlide() {
    if (!bgSlides.length) return;
    changeSlide((currentSlide + 1) % bgSlides.length);
}
function startSlideshow() {
    if (slideInterval) clearInterval(slideInterval);
    slideInterval = setInterval(nextSlide, 5000);
}
indicators.forEach(ind =>
    ind.addEventListener('click', () => {
        clearInterval(slideInterval);
        changeSlide(parseInt(ind.dataset.index));
        startSlideshow();
    })
);
startSlideshow();

// ========== TOAST ==========
function showToast(message, isError = false) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.textContent = message;
    toast.style.background = isError ? '#e74c3c' : '#27ae60';
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
}

// ========== ESTADO DE PEDIDOS ==========
function getStatusText(status) {
    return { pending: '⏳ Pendiente', confirmed: '✅ Pago validado', preparing: '🍳 Preparando', on_the_way: '🚗 En camino', delivered: '🚚 Entregado', cancelled: '❌ Cancelado' }[status] || status;
}
function getStatusIcon(status) {
    return { pending: '⏳', confirmed: '✅', preparing: '🍳', on_the_way: '🚗', delivered: '🚚', cancelled: '❌' }[status] || '📦';
}

function showSkeletons() {
    const list = document.getElementById('ordersList');
    if (!list) return;
    list.innerHTML = `
        <div class="skeleton-order-card"></div>
        <div class="skeleton-order-card"></div>
        <div class="skeleton-order-card"></div>
    `;
}

function animateNumber(element, start, end, isCurrency = false) {
    if (!element) return;
    const duration = 500, step = 10;
    const increment = (end - start) / (duration / step);
    let current = start;
    const timer = setInterval(() => {
        current += increment;
        if ((increment > 0 && current >= end) || (increment < 0 && current <= end)) {
            current = end; clearInterval(timer);
        }
        element.textContent = isCurrency ? `S/ ${current.toFixed(2)}` : Math.round(current);
    }, step);
}

// ========== RENDER PEDIDOS ==========
async function renderOrders(phone) {
    const ordersList  = document.getElementById('ordersList');
    const emptyState  = document.getElementById('emptyOrders');
    const errorState  = document.getElementById('errorOrders');
    if (!ordersList) return;

    if (emptyState) emptyState.style.display = 'none';
    if (errorState) errorState.style.display = 'none';

    try {
        const orders = await getOrdersByPhone(phone);

        animateNumber(document.getElementById('totalOrders'), 0, orders.length);
        animateNumber(document.getElementById('totalSpent'), 0, orders.reduce((s, o) => s + Number(o.total), 0), true);
        animateNumber(document.getElementById('activeOrders'), 0, orders.filter(o => o.status !== 'delivered' && o.status !== 'cancelled').length);

        if (orders.length === 0) {
            if (emptyState) emptyState.style.display = 'block';
            ordersList.innerHTML = '';
            return;
        }

        ordersList.innerHTML = orders.map((o, i) => `
            <div class="order-card" style="animation-delay: ${i * 0.05}s">
                <div class="order-header">
                    <span class="order-id">📄 Pedido #${o.id}</span>
                    <span class="status-badge status-${o.status}">${getStatusIcon(o.status)} ${getStatusText(o.status)}</span>
                </div>
                <div class="order-items">${(o.items || []).map(item => `${item.name} x${item.quantity}`).join(' • ')}</div>
                <div class="order-total">Total: S/ ${Number(o.total).toFixed(2)}</div>
                <div class="order-date">📅 ${new Date(o.created_at || o.date).toLocaleString('es-PE', { timeZone: 'America/Lima' })}</div>
            </div>
        `).join('');

    } catch (error) {
        console.error('Error cargando pedidos:', error);
        if (errorState) errorState.style.display = 'block';
        showToast('Error al cargar los pedidos', true);
    }
}

// ========== EVENTOS ==========
const phoneInput   = document.getElementById('phoneInput');
const loginCard    = document.getElementById('loginCard');
const ordersResult = document.getElementById('ordersResult');

async function handleViewOrders() {
    if (!phoneInput) return;
    const phone = phoneInput.value.trim();

    if (!phone) { showToast('📱 Ingresa tu número de teléfono', true); return; }
    if (!/^\d{9,}$/.test(phone)) { showToast('⚠️ Número inválido (9 dígitos mínimo)', true); return; }

    showSkeletons();

    if (loginCard && ordersResult) {
        loginCard.style.animation = 'fadeOut 0.3s ease forwards';
        setTimeout(() => {
            loginCard.style.display  = 'none';
            ordersResult.style.display = 'block';
            ordersResult.style.animation = 'fadeIn 0.5s ease';
        }, 300);
    }

    await renderOrders(phone);
}

function handleLogout() {
    if (loginCard && ordersResult) {
        ordersResult.style.animation = 'fadeOut 0.3s ease forwards';
        setTimeout(() => {
            ordersResult.style.display = 'none';
            loginCard.style.display    = 'block';
            loginCard.style.animation  = 'fadeIn 0.5s ease';
            if (phoneInput) phoneInput.value = '';
        }, 300);
    }
}

document.getElementById('viewOrdersBtn')?.addEventListener('click', handleViewOrders);
document.getElementById('logoutBtn')?.addEventListener('click', handleLogout);
document.getElementById('retryBtn')?.addEventListener('click', () => {
    const phone = phoneInput?.value.trim();
    if (phone) { showSkeletons(); renderOrders(phone); }
    else handleLogout();
});
phoneInput?.addEventListener('keypress', (e) => { if (e.key === 'Enter') handleViewOrders(); });

// ========== TEMA ==========
const themeToggle = document.getElementById('themeToggle');
function setTheme(theme) {
    document.body.classList.toggle('dark-mode', theme === 'dark');
    themeToggle?.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('ordersTheme', theme);
}
themeToggle?.addEventListener('click', () => setTheme(document.body.classList.contains('dark-mode') ? 'light' : 'dark'));
const savedTheme = localStorage.getItem('ordersTheme');
if (savedTheme === 'dark') setTheme('dark');

// ========== LIMPIEZA ==========
window.addEventListener('beforeunload', () => { if (slideInterval) clearInterval(slideInterval); });

// ========== ANIMACIONES ==========
const style = document.createElement('style');
style.textContent = `
    @keyframes fadeOut { from { opacity:1; transform:translateY(0); } to { opacity:0; transform:translateY(-20px); } }
    @keyframes fadeIn  { from { opacity:0; transform:translateY(20px); } to { opacity:1; transform:translateY(0); } }
    .order-card { animation: slideIn 0.3s ease forwards; opacity:0; transform:translateX(-20px); }
    @keyframes slideIn { to { opacity:1; transform:translateX(0); } }
`;
document.head.appendChild(style);

console.log('✅ client-orders.js cargado — verificación por teléfono + código');
