import { z } from 'zod';

// The desktop window's security policy forbids building code from text, so Zod must not try (it
// would only log a refusal and fall back). Zod decides when a schema is made, and the shared
// schemas are made as their modules load, so main.tsx imports this file before anything else.
z.config({ jitless: true });
