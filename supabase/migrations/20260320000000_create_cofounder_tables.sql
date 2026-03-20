-- Tabla para historial de conversación del co-fundador
create table if not exists cofounder_conversations (
  chat_id bigint primary key,
  messages jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- Índice para búsquedas por fecha
create index if not exists idx_cofounder_conversations_updated_at
  on cofounder_conversations(updated_at);

-- Permitir acceso solo con service role (sin RLS)
alter table cofounder_conversations disable row level security;
