# Diseñador de QR

App web (Vite + React + TypeScript) para crear códigos QR personalizados desde un texto o una URL. Todo corre en el navegador, sin backend.

## Funciones

- **Contenido**: texto o URL, nivel de corrección de errores, margen y nivel de detalle (cantidad de módulos).
- **Colores**: color del QR y del fondo (o fondo transparente), y colores propios para los ojos de las esquinas (marco y centro).
- **Texto dibujado en el QR**: escribe un texto y los módulos que quedan dentro de las letras toman otro color (por ejemplo, el texto en verde y el resto en rojo). Opcionalmente también se rellenan los módulos claros con un tono suave.
- **Logos**: hasta 4 logos (imagen PNG, JPG o SVG, o texto), cada uno con su posición (centro, arriba, abajo, izquierda, derecha o ajuste libre), tamaño, placa circular, redondeada o cuadrada, y borde de color.
- **Texto arriba y abajo** del QR, con fuente, grosor, color y tamaño.
- **Comprobación de escaneo**: cada diseño se decodifica con [jsQR](https://github.com/cozmo/jsQR) y la app avisa si deja de poder leerse.
- **Exportar** a PNG en 512, 1024 o 2048 px.

## Desarrollo

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # compila en dist/
npm run lint
```

## Cómo funciona

`src/qr/render.ts` obtiene la matriz del QR con la librería [`qrcode`](https://github.com/soldair/node-qrcode) y dibuja cada módulo en un `<canvas>`. Así se puede decidir el color de cada módulo por separado. El texto dibujado en el QR se dibuja primero en un canvas auxiliar, y cada módulo cuya superficie quede cubierta por las letras en un 45 % o más toma el color del texto.
