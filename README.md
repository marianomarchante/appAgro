# AgroCopiloto — Asesor Económico Inteligente para tu Finca

**AgroCopiloto** es una aplicación web *Mobile-First* (PWA) diseñada para pequeñas y medianas explotaciones agrícolas. Permite saber cuánto **dinero limpio** te queda realmente, detectar gastos críticos olvidados y simular decisiones de inversión antes de gastar dinero, **sin jerga contable**.

---

## Principios de Arquitectura

1. **Cero jerga contable:** Toda la interfaz habla en términos claros de campo (*"Dinero que te queda limpio"*, *"Coste real por hectárea"*, *"Años para recuperar lo gastado"*).
2. **Separación estricta IA vs. Matemáticas (Regla de Oro):**
   - **Motor determinista en Python (`backend/app/services/financial_engine.py`):** Calcula el 100 % de las cifras usando `pandas`, `numpy` y `numpy-financial` (márgenes por parcela/hectárea, cuotas de préstamo, punto de equilibrio, payback, VAN y TIR).
   - **Google Gemini (`google-genai`):**
     - `gemini-2.5-flash` lee fotos/PDFs de facturas, notas de voz, textos y hojas Excel/CSV sin formato fijo devolviendo JSON estricto (*Structured Outputs*).
     - `gemini-2.5-pro` redacta las explicaciones en 3 párrafos sencillos (*Pros, Riesgos y Qué haría un buen asesor*) usando exclusivamente los resultados exactos del motor en Python.
3. **Listo para servidor propio (VPS / HomeLab) detrás de Cloudflare:**
   - El frontend Next.js actúa como proxy interno en `/api/*` hacia el contenedor `backend:8000` dentro de una red Docker privada (`agro_internal`).
   - El navegador solo se comunica con tu dominio HTTPS en el mismo origen, eliminando errores de contenido mixto (*Mixed Content*) y simplificando CORS.

---

## Estructura del Proyecto

```text
appAgro/
├── docker-compose.yml              # Orquestación: PostgreSQL 16 + FastAPI + Next.js (+ cloudflared opcional)
├── .env.example                    # Plantilla de variables de entorno
├── README.md                       # Guía de despliegue y configuración de Cloudflare
├── backend/
│   ├── Dockerfile                  # Imagen multi-stage Python 3.12-slim (usuario no-root)
│   ├── entrypoint.sh               # Ejecuta migraciones Alembic y arranca Uvicorn con --proxy-headers
│   ├── requirements.txt            # FastAPI, SQLAlchemy, Alembic, pandas, numpy-financial, google-genai
│   ├── alembic.ini                 # Configuración de migraciones
│   ├── alembic/versions/           # Esquema inicial PostgreSQL (parcelas, movimientos, simulaciones)
│   ├── tests/                      # Tests unitarios del motor financiero y detector de huecos
│   └── app/
│       ├── main.py                 # App FastAPI, CORS, cabeceras proxy Cloudflare y auto-seed demo
│       ├── core/config.py          # Configuración tipada por variables de entorno
│       ├── db/session.py           # Conexión SQLAlchemy 2.0
│       ├── models/models.py        # Modelos Parcel, Transaction y SimulationRecord
│       ├── schemas/schemas.py      # Esquemas Pydantic v2 y Structured Outputs de Gemini
│       ├── api/routes.py           # Endpoints REST, ingesta multimodal, radiografía y simuladores
│       └── services/
│           ├── financial_engine.py # Motor matemático determinista (pandas + numpy-financial)
│           ├── gap_detector.py     # Detector de costes críticos faltantes por cultivo y finca
│           ├── ai_service.py       # Integración Google Gemini (2.5 Flash + 2.5 Pro)
│           └── seed.py             # Datos iniciales de ejemplo (finca realista con huecos de prueba)
└── frontend/
    ├── Dockerfile                  # Imagen multi-stage Node 22-alpine (Next.js standalone)
    ├── next.config.ts              # Configuración standalone
    ├── public/manifest.json        # Manifiesto PWA instalable en móvil
    └── src/
        ├── app/
        │   ├── api/[...path]/route.ts  # Proxy interno HTTPS-safe hacia FastAPI (reenvía X-Forwarded-*)
        │   ├── page.tsx                # Buzón Inteligente (voz, foto/PDF, Excel/CSV, nota rápida)
        │   ├── radiografia/page.tsx    # Radiografía, Detector de Huecos y Trazabilidad clicable
        │   └── simuladores/page.tsx    # 3 Simuladores interactivos + botón "Explícamelo claro"
        ├── components/                 # AppShell, QuickConfirmCard, TraceabilityDrawer, AdvisorVerdictBox
        ├── lib/                        # Cliente API y formateadores € / fechas / categorías
        └── types/agro.ts               # Tipos TypeScript compartidos
```

---

## Puesta en Marcha con Docker Compose

### 1. Configurar variables de entorno

```bash
cp .env.example .env
```

Edita `.env` y ajusta al menos:
- `GEMINI_API_KEY`: tu clave de Google AI Studio (<https://aistudio.google.com/apikey>).
- `POSTGRES_PASSWORD`: una contraseña robusta (cámbiala también en `DATABASE_URL` si la usas fuera de Docker Compose).
- `CORS_ORIGINS` y `PUBLIC_APP_URL`: tu dominio público (por ejemplo `https://agro.tudominio.com`).

> Si arrancas sin `GEMINI_API_KEY`, la aplicación funcionará igualmente en **modo demostración** para notas de texto, Excel y simuladores, avisando en la cabecera para que añadas la clave y actives la lectura de fotos/PDFs, notas de voz y redacción con Gemini.

### 2. Levantar los contenedores

```bash
docker compose up -d --build
```

Al arrancar por primera vez:
1. PostgreSQL 16 inicializa el volumen persistente `pg_data`.
2. El backend ejecuta automáticamente `alembic upgrade head`.
3. Si `AUTO_SEED_DEMO=true` y la base de datos está vacía, se cargan 3 parcelas y apuntes realistas (dejando a propósito huecos como poda/recolección del olivar y seguro agrario para probar el detector).
4. La aplicación queda disponible en `http://127.0.0.1:3000`.

Comprueba el estado de salud:

```bash
docker compose ps
curl http://127.0.0.1:3000/api/health
```

---

## Configuración Recomendada en Cloudflare

### Opción A: Cloudflare Tunnel (Recomendada — Cero puertos abiertos)

1. Crea un túnel en **Cloudflare Zero Trust → Networks → Tunnels** y copia el `TUNNEL_TOKEN`.
2. Añade `CLOUDFLARE_TUNNEL_TOKEN=<tu_token>` a tu archivo `.env`.
3. Arranca incluyendo el perfil `cloudflare`:
   ```bash
   docker compose --profile cloudflare up -d --build
   ```
4. En **Public Hostname** del túnel, crea una única ruta:
   - **Hostname:** `agro.tudominio.com`
   - **Service:** `http://frontend:3000`
   - Como Next.js enruta `/api/*` internamente a `http://backend:8000`, **no necesitas exponer el puerto 8000** ni configurar dos subdominios.

### Opción B: Proxy inverso propio (Nginx / Caddy) + Cloudflare Proxy (nube naranja)

- Enlaza `FRONTEND_HOST_BIND=127.0.0.1` en `.env` y haz proxy desde Nginx/Caddy hacia `http://127.0.0.1:3000` asegurando:
  - `client_max_body_size 30M;` (para fotos en alta resolución, PDFs y audios).
  - Cabeceras `X-Forwarded-Proto $scheme;` y `X-Forwarded-For $proxy_add_x_forwarded_for;`.

### Reglas básicas obligatorias en el panel de Cloudflare

| Ajuste en Cloudflare | Valor recomendado | Por qué es importante |
| :--- | :--- | :--- |
| **SSL/TLS → Encryption mode** | **Full (Strict)** (con certificado Origin si usas proxy inverso, o gestionado automáticamente con Cloudflare Tunnel) | Evita bucles de redirección y errores de contenido mixto. Además, el navegador **exige HTTPS** para activar el micrófono al grabar notas de voz. |
| **SSL/TLS → Edge Certificates** | Activar **Always Use HTTPS** y **Automatic HTTPS Rewrites** | Garantiza que el móvil abra siempre la PWA bajo HTTPS seguro. |
| **Cache Rules** | Crear regla **Bypass Cache** para URI Path que empiece por `/api/` | Evita que Cloudflare cachee tus datos financieros o respuestas de simulaciones. |
| **Límites de subida (Fotos/PDF/Audio)** | Plan Free de Cloudflare admite hasta **100 MB** por petición; el backend limita a `MAX_UPLOAD_MB=25` por defecto | Permite subir fotos de móvil de facturas, PDFs largos y notas de voz sin recibir errores `413 Payload Too Large`. |
| **Zero Trust Access (Recomendado)** | Protege `agro.tudominio.com` con **Cloudflare Access** (OTP por correo) | Al ser una herramienta privada de tu explotación, añade autenticación sin contraseña antes de llegar a tu servidor. |

---

## Verificación y Tests

### Tests unitarios del motor financiero (Python)

```bash
cd backend
pytest -v
```

### Copias de seguridad (Volúmenes Docker)

Los datos críticos viven en dos volúmenes gestionados por Docker:
- `pg_data`: base de datos PostgreSQL 16 (parcelas, movimientos confirmados, historial de simulaciones).
- `uploads_data`: archivos originales subidos (fotos de tickets, PDFs, audios y Excel/CSV).

Backup rápido de PostgreSQL:

```bash
docker exec agrocopiloto-db pg_dump -U agrocopiloto agrocopiloto > backup_agrocopiloto.sql
```
