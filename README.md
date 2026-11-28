# Proyecto Luces

Página web para controlar la cortina LED **"Smart LED Curtain Lights"** de 400 LEDs (app oficial Surplife, aparece por Bluetooth como `IOTBTxxx`) directamente desde **Chrome para Android**, sin instalar ninguna app.

## Qué hace

- **Vista previa**: una simulación de la cortina de 20×20 que muestra cómo se verá cada cuadro y la animación completa, aunque no estés conectado.
- **Dibujar**: lápiz, borrador, relleno y gotero. Si la cortina está conectada, lo que dibujas aparece en vivo.
- **Animaciones**: textos que se desplazan (con tildes y Ñ), torta con velas, corazón que late, fuegos artificiales, lluvia de corazones, confeti, arcoíris y una **sorpresa de cumpleaños** que junta todo.
- **Imágenes**: sube varias fotos o dibujos (o un GIF animado) y se convierten en cuadros de 20×20.
- **Programar inicio**: la animación empieza sola a la hora que elijas.
- **Calibración**: ajusta la orientación por si la cortina está colgada o cableada de otra forma.

El proyecto se guarda solo en el navegador del teléfono y se puede exportar o importar como archivo `.json`.

## Cómo usarla

1. Publica el repositorio con GitHub Pages (Settings → Pages → Branch `main`, carpeta `/ (root)`).
2. Abre la dirección `https://…github.io/proyecto-luces/` en **Chrome para Android**, con el Bluetooth y la ubicación activados.
3. Enchufa la cortina, toca **Conectar** y elige `IOTBTxxx`.
4. La primera vez, ve a **Ajustes → Calibrar posición** y toca **Patrón de prueba**.

Web Bluetooth solo funciona en páginas `https` (GitHub Pages y un dominio propio con https sirven) y no funciona en iPhone.

## Seguridad y privacidad

- Sin dependencias externas: no carga scripts, fuentes ni nada de otros sitios.
- La política de seguridad de la página (`Content-Security-Policy`) bloquea cualquier conexión de red (`connect-src 'none'`): la página no puede enviar datos a internet.
- Chrome solo le permite hablar con el dispositivo Bluetooth que elijas tú en su ventana.
- Las imágenes se procesan dentro del teléfono.

## Cómo funciona por dentro

| Archivo | Qué hace |
|---|---|
| `js/ble.js` | Conexión Bluetooth y comandos de la cortina |
| `js/color.js` | Conversión de colores al formato de la cortina (HSV de 16 bits) |
| `js/font.js` | Letras de 5×7 píxeles |
| `js/effects.js` | Animaciones generadas por código |
| `js/importer.js` | Convierte imágenes y GIFs en cuadros |
| `js/app.js` | Interfaz |

Las animaciones se envían cuadro por cuadro desde el teléfono: solo se mandan los LEDs que cambian, un mensaje por color. Por eso el teléfono tiene que quedarse cerca, con la página abierta, mientras se reproducen.

Los comandos Bluetooth se basan en las notas de ingeniería inversa de [ge0rg/surplife-curtain](https://codeberg.org/ge0rg/surplife-curtain). El código de este proyecto es propio.

Comandos usados (característica `0xFF01` del servicio `0xFFFF`):

| Comando | Bytes |
|---|---|
| Encender / apagar | `71 23` / `71 24` |
| Toda la cortina de un color | `E2 0B cc cc` |
| Algunos LEDs de un color | `E2 0C 90 cc cc` + 50 bytes (un bit por LED) |
| Efecto de la cortina (experimental) | `E0 02 00 id vel brillo` |

Cada comando va con la cabecera `[secuencia u16] 80 00 [largo u16] [largo+1] 0A`.
