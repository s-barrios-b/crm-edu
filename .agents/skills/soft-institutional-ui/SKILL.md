---
name: soft-institutional-ui
description: Guía de diseño UI institucional y suave para crm-edu. Úsala al crear o modificar formularios, menús desplegables, tarjetas, modales y controles interactivos para evitar estilos nativos bruscos del sistema operativo.
---

# Diseño Institucional Suave (`crm-edu`)

Esta skill define los estándares visuales para que la interfaz de `crm-edu` mantenga un estilo **institucional, limpio y suave**, evitando controles nativos del navegador que rompen la estética (como `<select>` nativos con resaltado azul intenso del sistema operativo).

## 1. Regla Principal: Cero Controles Nativos Bruscos
- **Prohibido usar `<select>` nativo** en formularios, filtros, barras de herramientas o tarjetas.
- **Usar siempre componentes de `shadcn/ui` (`@/components/ui/select`, `popover`, `dropdown-menu`, `command`)** basados en Base UI / Radix.
- Si un componente de `ra-core` o `shadcn-admin-kit` renderiza un `<select>` nativo, reemplazarlo por `SelectInput` estilizado con `SelectTrigger` / `SelectContent` / `SelectItem`.

## 2. Superficies, Bordes y Sombras Suaves
- **Bordes:** Usar bordes sutiles (`border-border/60` o `border-input`) y radios consistentes (`rounded-lg` en inputs/triggers, `rounded-xl` en menús desplegables, tarjetas y modales).
- **Menús desplegables (`SelectContent`, `DropdownMenuContent`, `PopoverContent`):**
  - Fondo con ligera elevación (`bg-popover text-popover-foreground`).
  - Sombra suave (`shadow-md` o `shadow-lg` sin contornos duros).
  - Padding interno cómodo (`p-1` o `p-1.5`) y separación entre ítems (`gap-0.5`).
- **Ítems de menú (`SelectItem`, `DropdownMenuItem`):**
  - Esquinas redondeadas (`rounded-md`), padding cómodo (`px-2.5 py-1.5` o `py-2`).
  - Estado hover/focus suave: usar `focus:bg-accent/70 focus:text-accent-foreground` o tintes sutiles del color institucional, **nunca** azul sólido eléctrico del SO.
  - Transición suave (`transition-colors duration-150`).

## 3. Paleta Institucional y Contraste
- **Color institucional (acento):** Mantener el rojo/vino institucional en acciones primarias (`Guardar`, `Nuevo`, badges de etapa activos) sin saturar listas completas.
- **Estados secundarios y neutros:** Usar `bg-muted/50`, `text-muted-foreground` y `hover:bg-muted/80` para que la lectura sea descansada tanto en modo claro como en modo oscuro.
- **Anillos de enfoque (`focus-visible`):** Preferir `focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:border-ring` en lugar de `outline` nativo grueso.

## 4. Checklist Rápido al Crear o Editar UI
1. ¿Hay algún `<select>` nativo? → Cámbialo por `@/components/ui/select`.
2. ¿El menú desplegable tiene `rounded-xl`, `shadow-md` y `SelectItem` con `rounded-md` y hover suave?
3. ¿Los inputs y botones comparten altura (`h-9` o `h-10`) y radio (`rounded-lg`) consistentes?
4. ¿Funciona igual de limpio en modo claro y modo oscuro?
