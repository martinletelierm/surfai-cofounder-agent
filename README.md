# SurfAI Co-Founder Agent

Bot de Telegram que actúa como co-fundador de SurfAI: consulta métricas del app, analiza comportamiento de usuarios y genera recomendaciones accionables.

## Arquitectura

```
Telegram → cofounder-webhook (Edge Function)
                │
                ▼
        Orquestador
        ├── Agente Métricas   (Gemini + function calling → Supabase)
        ├── Agente Análisis   (Gemini → interpreta datos)
        └── Agente Próx. Pasos (Gemini → acciones concretas)
```

## Setup

### 1. Requisitos previos

- Supabase CLI instalado: `npm install -g supabase`
- Proyecto de Supabase (el mismo que SurfAI)
- API Key de Gemini: [aistudio.google.com](https://aistudio.google.com) → "Get API key"

### 2. Crear tabla de memoria

Ejecutar en Supabase SQL Editor:

```sql
create table if not exists cofounder_conversations (
  chat_id bigint primary key,
  messages jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);
alter table cofounder_conversations disable row level security;
```

### 3. Configurar secrets en Supabase

Ir a: Supabase Dashboard → Project Settings → Edge Functions → Secrets

Agregar:
- `TELEGRAM_BOT_TOKEN` = `8608405953:AAF2NtYwkkbeIHJuKRhZeooYTrdLhfkzIjQ`
- `GEMINI_API_KEY` = tu key de Google AI Studio
- `ADMIN_CHAT_ID` = `7308692636`
- `ALLOWED_CHAT_IDS` = `7308692636`

### 4. Deploy de Edge Functions

```bash
supabase login
supabase functions deploy cofounder-webhook --project-ref <tu-project-ref>
supabase functions deploy cofounder-report --project-ref <tu-project-ref>
```

El `project-ref` lo encontrás en la URL de tu dashboard de Supabase: `https://supabase.com/dashboard/project/<project-ref>`

### 5. Registrar el webhook de Telegram

```bash
SUPABASE_PROJECT_REF=<tu-project-ref> deno run --allow-net scripts/setup-webhook.ts
```

### 6. Configurar reportes automáticos (opcional)

En Supabase SQL Editor, habilitar pg_net y pg_cron:

```sql
-- Verificar que pg_cron está habilitado (ir a Extensions si no)
-- Reporte diario a las 9am Chile (12:00 UTC)
select cron.schedule(
  'cofounder-daily-report',
  '0 12 * * *',
  $$
  select net.http_post(
    url := 'https://<tu-project-ref>.supabase.co/functions/v1/cofounder-report',
    headers := '{"Content-Type": "application/json"}'::jsonb
  )
  $$
);
```

> Reemplazar `<tu-project-ref>` con el ref de tu proyecto.

## Comandos disponibles

| Comando | Descripción |
|---------|-------------|
| `/metrics` | Resumen de métricas actuales |
| `/insights` | Insight más importante de la semana |
| `/nextsteps` | Próximos pasos priorizados |
| `/usuarios` | Estado de todos los usuarios |
| `/retencion` | Análisis de retención |
| `/recomendaciones` | Calidad de alertas de olas |
| `/clear` | Borrar historial de conversación |
| Texto libre | Chat natural con el agente |

## Estructura del proyecto

```
supabase/
├── functions/
│   ├── cofounder-webhook/    # Recibe mensajes de Telegram
│   ├── cofounder-report/     # Genera reportes (cron)
│   └── _shared/
│       ├── agents/           # 3 agentes especializados
│       ├── queries.ts        # Queries a Supabase
│       ├── orchestrator.ts   # Coordina los agentes
│       ├── memory.ts         # Historial de conversación
│       ├── telegram.ts       # Envío de mensajes
│       ├── alerts.ts         # Alertas proactivas
│       ├── prompts.ts        # System prompts
│       └── types.ts          # Tipos TypeScript
├── migrations/               # SQL para tabla de memoria
scripts/
└── setup-webhook.ts          # Registrar webhook de Telegram
```
