# Design system

Identidad basada en el tablero visual adjunto. El isotipo original es una almohadita sonriente con trazo redondeado. Los SVG del logotipo horizontal, apilado, monocromático, invertido, isotipo e icono viven en `apps/web/public/brand`. El icono se reutiliza como favicon.

| Token de marca | Valor |
|---|---|
| Bosque | #0E3B2E |
| Lima | #C8F07A |
| Crema | #FFF7E6 |
| Lavanda | #B9A8FF |

Poppins local en pesos 400, 500, 600 y 700. Las cantidades usan alineación tabular cuando la tipografía lo admite y formato es-AR con moneda explícita para USD y USDT. Las tarjetas declaran el tipo de movimiento con texto, signo e icono.

Los tokens semánticos viven en `styles.css`. Los modos claro, oscuro y del sistema se guardan en el perfil. La navegación adapta el sidebar a una barra inferior en pantallas chicas. En móvil, el contenido se desplaza en su propio contenedor y la barra ocupa una fila al pie del viewport. El área segura del dispositivo queda incorporada a la barra. Los diálogos pasan foco al formulario y se pueden cerrar con teclado. Se incluyen foco visible y estados de carga, error y vacío. WCAG 2.2 AA es un objetivo pendiente de auditoría integral.

Cada categoría admite un icono del catálogo de SVG locales. La selección se guarda como un identificador validado por la API. Las categorías anteriores reciben un icono según la categoría inicial o el icono general. En los listados se conserva el nombre de la categoría junto al icono.

Los gastos planificados usan tarjetas con vencimiento, importe y acciones. Cada gasto dividido muestra el estado y el monto por persona. En el listado propio, el filtro Pendientes conserva un gasto si queda alguna parte por pagar.

Las cuentas también admiten un icono configurable y muestran su saldo actual en la propia moneda.
