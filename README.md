# 🏁 Kart Party

Kart racer en tiempo real (vista estilo Mario Kart 64) para jugar con los amigos.
Salas por código, 10 personajes chibi, objetos/armas, bots para practicar y
podio con premios al final.

## Stack
- **Servidor autoritativo**: Node + Express + Socket.IO (física a 30 Hz)
- **Cliente**: HTML5 Canvas puro con predicción + interpolación (netcode suave)
- **Sin paso de compilación**: todo es JS plano

## Base 3D nueva — `client/` (en construcción)
Estamos migrando el cliente a un motor **3D real** (Three.js) partiendo de
**[kart-royale](https://github.com/ryancampbell/kart-royale)** de Ryan Campbell,
usado bajo **licencia MIT** (ver `client/LICENSE`). Modelos, pista y efectos se
generan por código. Por defecto arranca con un **look limpio** (sin el
post-proceso cinematográfico); añade `?cinematic` a la URL para el look filmico
original. El multijugador online (nuestro servidor) se montará encima.

```bash
npm --prefix client install
npm --prefix client run dev    # abre el puerto que indique Vite
```

## Correr en local
```bash
npm install
npm start
```
Abre http://localhost:3000 — crea una sala, comparte el código/enlace y a correr.
Para probar entre varias personas en la misma red, usa la IP local del equipo:
`http://TU_IP_LOCAL:3000/?room=XXXX`.

## Controles
- **Acelerar**: ↑ / W
- **Frenar / reversa**: ↓ / S
- **Girar**: ← → / A D (el kart se inclina en las curvas)
- **Usar objeto**: ESPACIO
- En móvil salen botones táctiles (incluido USAR).

## Objetos
Se recogen cruzando las cajas `?` de la pista:
🔫 Metralletas (se montan a los lados y disparan al frente), 🚀 Misil (caparazón
teledirigido), 🛡️ Escudo, 💨 Nitro, 🛢️ Aceite. Los karts tienen colisión real
entre sí (no se atraviesan).

## Cómo se juega
1. Cada quien **elige personaje** (el nombre es el del personaje, no hay que escribirlo).
2. El anfitrión escribe los **premios** (1º, 2º, 3º), puede añadir **bots** y pulsa empezar.
3. 3 vueltas al circuito. Al terminar, **podio con premios** y clasificación.

## Personajes
Los 9 de *La Ruleta de Hiram* + **MuesIi**. El motor de sprites
(`public/sprites.js`) dibuja cada chibi por código (pixel-art 24×28).

## Estructura
```
server.js          Servidor + salas + simulación autoritativa
public/shared.js   Física y pista (compartida servidor/cliente)
public/game.js     Cliente: red, predicción, interpolación, render
public/kartdraw.js Dibujo del kart (vista trasera MK64, inclinación al girar)
public/sprites.js  Motor de personajes pixel-art
public/index.html  Pantallas (entrada, lobby, carrera, podio)
public/style.css   Estilos
```

## Desplegar gratis (Render)
El repo ya trae `render.yaml` (blueprint), así que es casi automático.

1. **Sube el proyecto a GitHub** (repo nuevo, p. ej. `kart-party`):
   ```bash
   git remote add origin https://github.com/TU_USUARIO/kart-party.git
   git push -u origin main
   ```
2. En **render.com** → *New* → **Blueprint** → conecta ese repo.
   Render detecta `render.yaml` y crea el servicio solo (build `npm install`,
   start `node server.js`, región Ohio/US-East, plan Free).
   - Alternativa manual: *New → Web Service*, Build `npm install`, Start `node server.js`.
3. Espera a que termine el despliegue y comparte la URL que te da Render
   (algo como `https://kart-party.onrender.com`). Para una sala:
   `https://kart-party.onrender.com/?room=XXXX`.

**Nota del plan gratis:** el servidor se "duerme" tras ~15 min sin uso; la
primera conexión tarda ~30-60 s en despertar y luego va fluido. Si molesta,
se puede pasar a un plan de pago (~5 USD/mes) o mover a Fly.io en Miami.
