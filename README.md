# Mi Colección Pokémon

Para llevar la cuenta de **qué cartas Pokémon tienes de cada colección** y
**cuánto valen**. Las cartas salen en español, con su imagen, y los precios en
euros vienen de Cardmarket, que es el mercado que se usa en Europa.

Es una **PWA**: se instala en la pantalla de inicio del iPhone y se comporta como
una app nativa (pantalla completa, icono propio, funciona sin conexión para lo ya
cargado).

## Por qué una PWA y no una app "de verdad"

Para publicar en la App Store hace falta el Apple Developer Program: **99 $ al año**.
Compilar con Xcode es gratis, pero exige un Mac, y una app firmada con un Apple ID
gratuito **caduca a los 7 días**: hay que reinstalarla desde el Mac una y otra vez.

Una PWA no tiene ninguno de esos problemas: cero euros, no necesita Mac, no caduca
nunca y se actualiza sola cuando cambias el código. La contrapartida es que no
aparece en la App Store y no puede usar cosas como notificaciones push nativas.

## Puesta en marcha (todo desde el móvil)

### 1. Publicar la app

En GitHub: **Settings → Pages**. En *Source* elige **Deploy from a branch**, escoge
la rama `claude/pokemon-collection-app-97ixhv` y la carpeta `/ (root)`. Guarda.

Al minuto o dos la app estará en:

```
https://feer037.github.io/Pokemon/
```

### 2. Instalarla en el iPhone

Abre la URL en **Safari** (tiene que ser Safari; desde Chrome iOS no se puede
instalar) → botón **Compartir** → **Añadir a pantalla de inicio**.

### 3. Ya está

No hay claves que pedir ni cuentas que crear. Abres, eliges el idioma de tus
cartas y a marcar.

## De dónde salen las cartas y los precios

Todo viene de [TCGdex](https://tcgdex.dev/), una API abierta y gratuita que **no
pide clave**. Es la razón de haberla elegido: es la única que publica las cartas
**en 14 idiomas**, español incluido, con el nombre y la imagen de la carta tal y
como la tienes tú en la mano, no la versión inglesa.

Los precios van dentro de cada carta y son de dos mercados:

- **Cardmarket** (Europa, en euros). Es el que usa la app para valorar tu
  colección. Se actualiza a diario.
- **TCGplayer** (EE. UU., en dólares). Se enseña como referencia en la ficha,
  pero no cuenta para el total: mezclar divisas daría una cifra que no significa
  nada.

### Lo que el precio *no* es

Conviene tenerlo claro para no llevarse chascos:

- Es una **estimación de mercado**, no una tasación. Lo que te paguen depende del
  estado de la carta, de si está graduada y de quién la compre.
- Cardmarket publica precio separado para la carta **normal** y la **holo**, pero
  **no para el reverse ni para la primera edición**. En esas dos variantes la app
  usa el precio de la normal y lo marca con una etiqueta `aprox.` en la ficha,
  en vez de inventarse una cifra.
- Las cartas que Cardmarket no lista se quedan sin precio y **no suman**. Cuando
  pasa, la pantalla de *Mi colección* dice cuántas son, para que el total no
  parezca más pequeño de lo que es sin explicación.

## Cómo se usa

### Colecciones

Las series salen de la más nueva a la más antigua y se despliegan al tocarlas.
Cada colección enseña cuántas cartas distintas tienes de ella y una barra de
progreso, así que se ve de un vistazo cuál llevas más avanzada.

### Dentro de una colección

Todas las cartas, en rejilla. Las que **no** tienes salen apagadas y en gris; las
que sí, a todo color y con su marca. Arriba, el progreso y **el valor de lo que
tienes de esa colección**.

- **Marcar rápido.** El interruptor cambia lo que hace un toque: en vez de abrir
  la ficha, marca o desmarca la carta. Es la forma de meter un sobre entero o una
  colección de golpe sin abrir 200 fichas. Con el modo puesto, el botón ⓘ de cada
  carta sigue abriendo su ficha.
- **Filtros.** Todas / las que tengo / me faltan. El de *me faltan* es,
  básicamente, la lista de la compra.

#### Colecciones antiguas sin foto ni nombre

En sets muy antiguos (Base, Jungla, Fósil…) es fácil abrir la colección y ver
huecos: cartas sin imagen ni nombre, como si no existieran. **No es un fallo de
la app**: TCGdex traduce cada carta por separado y, si a una todavía no le ha
llegado el turno en español, la omite del listado — no sale en blanco,
directamente no aparece. La carta existe igual, solo que en otro idioma.

La app lo nota (compara cuántas cartas oficiales tiene el set con cuántas ha
recibido) y sale a buscar las que faltan en otros idiomas — inglés primero, que
es el más completo, y si acaso francés, alemán, italiano… Si las encuentra, las
rellena con un chip pequeño (`EN`, `FR`…) en la esquina para que se sepa que esa
en concreto no está en español todavía, y arriba se explica de dónde ha salido
cada una. Se pueden marcar y ver su ficha con normalidad; si algún día TCGdex la
traduce, pasará a verse en español sola, sin que tengas que hacer nada.

Si tras buscar en todos los idiomas alguna carta sigue sin aparecer, es que
todavía no está en la base de datos de TCGdex en ningún idioma — eso sí que sería
cuestión de esperar a que la añadan.

### La ficha de una carta

Imagen grande, rareza, ilustrador y el número dentro de la colección (un `5/4`
quiere decir que es una secreta: va por encima de las numeradas).

Para cerrarla hay cinco caminos, porque en una ficha larga con un botón al
final no basta: la **✕** de la barra de arriba, que va pegada y no se va aunque
bajes; **arrastrar esa barra hacia abajo**, como cualquier hoja de iOS; tocar el
fondo oscuro; el botón *Cerrar* del final; y el **gesto de volver atrás** del
teléfono, que cierra la ficha en vez de sacarte de la app.

Debajo, **cuántas tienes de cada variante** — normal, reverse, holo, 1.ª edición —
con su precio al lado. Solo aparecen las variantes que esa carta tiene de verdad.
Se cuentan por separado porque una holo puede valer veinte veces lo que la misma
carta en normal, y meterlas en el mismo saco haría que el total no valiera nada.

Y las cifras de Cardmarket: tendencia, media de 30 días, media histórica y mínimo.
La que se usa para valorar va resaltada.

### Evolución del precio

Cada variante que ya tienes lleva debajo una gráfica pequeña con cómo ha ido su
precio: verde si sube (bueno para quien colecciona), rojo si baja, con el primer
y el último precio de la serie.

**No hay ningún proveedor gratuito con histórico de Cardmarket.** Ni la propia
TCGdex lo ofrece por API: solo da el precio de hoy, con un puñado de medias
(1, 7 y 30 días) que tampoco son una serie temporal real. Así que en vez de
inventar una gráfica con datos que no existen, la app **construye la suya propia**:
cada vez que abres la ficha de una carta que ya tienes, o le tocas actualizar
precios, se guarda un punto con la fecha de ese día. Con el tiempo de uso, la
gráfica se va llenando sola.

Por eso solo se guarda de las cartas de tu colección — no tendría sentido llevar
un histórico de todo el catálogo — y por eso, si acabas de instalar la app o
acabas de marcar una carta, no hay gráfica todavía: la ficha lo explica en vez
de dejar el hueco en blanco sin decir por qué. El histórico sí se incluye en la
copia de seguridad (a diferencia del precio de hoy, que se vuelve a pedir solo):
son datos reales que, una vez ha pasado el tiempo, no se pueden volver a
conseguir.

### ¿Sale en un sobre?

Cada ficha estima cada cuántos sobres toca **esa carta en concreto**: «1 de cada 84
sobres», con una etiqueta de dificultad, el desglose de por dónde puede salirte
(el hueco de su rareza, el de reverse) y cuántos sobres harían falta para tenerla
con un 50 % de probabilidad.

**Es una estimación, y conviene saber por qué.** The Pokémon Company **no publica
las probabilidades** de los sobres físicos: no existe el dato oficial. Lo que hay
son recuentos de la comunidad — tiendas y coleccionistas que abren miles de sobres
y publican lo que sale. La app lo dice en cada ficha, no lo esconde.

El cálculo tiene dos mitades, y solo una es estimada:

```
P(esta carta) = P(que el sobre traiga esa rareza) ÷ (cartas de esa rareza en la colección)
                └── estimado, de muestreos                └── dato exacto, de TCGdex
```

La segunda mitad se pregunta a TCGdex en el momento (cuántas Raras Dobles tiene
ese set concreto), así que no depende de ninguna suposición. La primera sale de
muestreos publicados de la era Escarlata y Púrpura — entre ellos el de 1.728
sobres de TCGplayer: Rara Ilustración 7,52 %, Rara Ilustración Especial 3,01 %,
Rara Híper 1,85 %; 1 de cada 7 para las Raras Dobles y 1 de cada 15 para las
Ultra Raras.

Es el mismo método con el que las propias tiendas publican el dato de «una carta
concreta», y sale lo mismo: para una Ultra Rara de Escarlata y Púrpura, ellos
publican 1 de cada 309 sobres y la app calcula 1 de cada 313. Esa coincidencia es
la comprobación de que el modelo reproduce lo publicado.

Detalles de cómo se modela el sobre:

- **Un sobre moderno** son 4 comunes, 3 infrecuentes, 1 reverse, 1 rara garantizada
  y una energía. Los anteriores a que existiera el reverse (2002) llevaban 7
  comunes y ninguna reverse. Que una colección tenga reverse o no **no se supone
  por la fecha**: se mira su recuento real en TCGdex.
- Las cartas de un sobre no se repiten, así que para comunes e infrecuentes la
  probabilidad es huecos ÷ cartas de esa rareza, sin más vueltas.
- Una carta con versión reverse suma también esa vía, y el desglose lo enseña por
  separado.
- **Las promos dicen que no salen de sobres** en vez de dar un número: vienen de
  regalos, torneos y cajas especiales.
- Si la rareza no está en la tabla, la app lo dice y **no se inventa una tasa**;
  como mucho cuenta el hueco de reverse.

Las tasas son medias de la era, no de cada colección: un set concreto puede ir algo
mejor o peor. Sirven para decidir si una carta es fácil o imposible, no para
apostar.

### Mi colección

El resumen: valor estimado, cuántas cartas tienes en total, cuántas distintas y en
cuántas colecciones. La lista se puede ordenar por valor, por nombre, por colección
o por lo último que añadiste.

**Actualizar precios** vuelve a preguntar por las que llevan más de un día sin
comprobarse. Va de cuatro en cuatro y enseña el progreso, porque cada carta es una
petición y lanzarlas todas de golpe sería la mejor forma de que TCGdex corte.

### Ajustes

- **Idioma de las cartas.** Español de España, latinoamericano, inglés y once más.
  Cambiarlo no te borra nada: una carta tiene el mismo identificador en todos los
  idiomas, así que tu colección sigue ahí, solo que en otro idioma.
- **Precio de referencia.** Cuál de las cuatro cifras de Cardmarket se usa para
  valorar. *Tendencia* es la normal; *media de 30 días* es más estable con cartas
  recién salidas; *mínimo* es la valoración conservadora.
- **Copia de seguridad.** Como todo vive en el teléfono, sin cuenta ni servidor,
  perder los datos de Safari sería perderlo todo. Se copia el estado entero como
  texto y se restaura pegándolo. Los precios no van en la copia: ocupan mucho y se
  vuelven a pedir solos.

## Estructura

```
index.html          Pantallas (bienvenida, colecciones, una colección, mi colección, buscar, ajustes)
styles.css          Estilos; respeta las safe areas del iPhone
js/api.js           Llamadas a TCGdex, URLs de imagen y cálculo del precio de cada variante
js/store.js         Estado en localStorage: colección, precios guardados y copia de seguridad
js/precios.js       Actualización de precios en bloque, con cola y reintentos
js/probabilidad.js  Estimación de cada cuántos sobres sale una carta
js/rarezas.js       Nombres de rareza en los 6 idiomas en los que TCGdex los traduce (generado)
js/app.js           Interfaz y eventos
sw.js               Service worker: instalable y caché offline
manifest.webmanifest
tools/make-icons.mjs  Genera los iconos PNG (node tools/make-icons.mjs)
```

Sin dependencias, sin compilación, sin `npm install`. Es JavaScript de navegador
tal cual.

## Sin conexión

El service worker guarda tres cosas por separado:

- El armazón de la app va **contra caché primero**, para que abra al instante.
- Las imágenes de las cartas, en una caché aparte limitada a 600: son muchas y no
  cambian nunca.
- Las llamadas a la API van **a la red primero**, con la copia como red de
  seguridad. Al revés te enseñaría precios viejos teniendo conexión; así, sin
  conexión, al menos puedes seguir mirando tu colección.

## Privacidad

No hay servidor propio ni cuentas. Tu colección vive en el almacenamiento local
del navegador y no sale del teléfono. Si borras los datos del sitio, se borra todo
(por eso está la copia de seguridad).

## Datos

Cartas e imágenes de [TCGdex](https://tcgdex.dev/), bajo licencia abierta.
Las tasas por rareza que usa la estimación de sobres vienen de muestreos públicos
de la comunidad, principalmente el de 1.728 sobres publicado por
[TCGplayer](https://www.tcgplayer.com/); no son datos oficiales.
Precios de [Cardmarket](https://www.cardmarket.com/es/Pokemon) y
[TCGplayer](https://www.tcgplayer.com/) a través de TCGdex.
Pokémon y las cartas del JCC son marcas de Nintendo, Creatures Inc. y GAME FREAK inc.
Este proyecto no está avalado por ellos ni por TCGdex.
