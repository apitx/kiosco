// ========== PWA: INSTALACIÓN EN CUALQUIER DISPOSITIVO ==========
(function () {
    let deferredPrompt = null;
    const installBtn = document.getElementById('installAppBtn');
    if (!installBtn) return;

    function isStandalone() {
        return window.matchMedia('(display-mode: standalone)').matches
            || window.navigator.standalone === true; // Safari iOS
    }

    function isIOS() {
        return /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
    }

    // Ya instalada: no mostrar el botón
    if (isStandalone()) {
        installBtn.style.display = 'none';
        return;
    }

    // Chrome/Edge/Android: el navegador avisa cuando SÍ se puede instalar
    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        deferredPrompt = e;
        installBtn.style.display = 'inline-flex';
    });

    window.addEventListener('appinstalled', () => {
        deferredPrompt = null;
        installBtn.style.display = 'none';
    });

    // iOS Safari nunca dispara beforeinstallprompt: mostramos el botón igual,
    // con instrucciones manuales al tocarlo (es la única forma en iOS).
    if (isIOS()) {
        installBtn.style.display = 'inline-flex';
    }

    installBtn.addEventListener('click', async () => {
        if (deferredPrompt) {
            deferredPrompt.prompt();
            await deferredPrompt.userChoice;
            deferredPrompt = null;
            installBtn.style.display = 'none';
            return;
        }
        if (isIOS()) {
            alert('📲 Para instalar la app:\n\n1. Toca el botón "Compartir" (⬆️) en la parte inferior de Safari\n2. Elige "Agregar a pantalla de inicio"\n3. Confirma con "Agregar"');
        } else {
            alert('📲 Para instalar: busca la opción "Instalar app" o "Agregar a pantalla de inicio" en el menú de tu navegador (⋮ o ⋯).');
        }
    });
})();
