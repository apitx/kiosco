# Kiosco v2
Proyecto de práctica para un kiosco virtual con HTML, CSS y JavaScript.

## Cambios en esta versión (v2)

### ✅ Correcciones
- **Teléfonos duplicados**: Al ingresar un número con pedido activo, el sistema avisa y pide confirmación antes de continuar.

### 👤 Datos del cliente ampliados
- Nuevo campo **DNI** (opcional, 8 dígitos) — útil para comprobantes.
- Nuevo campo **Referencia de dirección** (opcional) — ej: "frente al parque, 2do piso".

### 🛒 Rediseño del carrito
- Thumbnail del producto (imagen o inicial del nombre).
- Controles de cantidad más compactos y modernos.
- Total por ítem destacado en morado.
- Soporte dark mode mejorado.

### 📲 WhatsApp automático al cambiar estado
- Al actualizar el estado de un pedido en el admin, aparece un banner para enviar el mensaje al cliente por WhatsApp con un solo clic (sin envío automático, requiere confirmación manual).

### 📸 Comprobante Yape/Plin
- Al elegir Yape o Plin aparece un área para subir/foto del comprobante.
- La imagen se adjunta al pedido y el admin la puede ver en el detalle del pedido.

### 📊 Exportar reportes a Excel
- Botón "Exportar a Excel" aparece al generar cualquier reporte (diario, mensual, top productos).
- Genera un archivo `.xlsx` con múltiples hojas según el tipo de reporte.
- Usa SheetJS (carga dinámica, sin instalación adicional).

### 🔍 Auditoría en español
- Todas las acciones del log de auditoría ahora se muestran en español con íconos y colores por tipo de acción.

### 🧾 Comprobante/Boleta (PDF informal)
- Botón "Generar comprobante (PDF)" en el modal de detalle del pedido.
- Genera e imprime un comprobante con todos los datos del pedido.
- **Nota:** No tiene validez tributaria ante SUNAT.

## Notas para Supabase
Los nuevos campos `customer_dni`, `reference` y `voucher` deben agregarse a la tabla `orders` en Supabase:
```sql
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_dni text DEFAULT '';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS reference text DEFAULT '';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS voucher text DEFAULT null;
```
