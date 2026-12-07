import type { CrmMessages } from "./englishCrmMessages";

export const spanishCrmMessages = {
  resources: {
    companies: {
      name: "Institución |||| Instituciones",
      forcedCaseName: "Institución",
      fields: {
        name: "Nombre de la institución",
        website: "Sitio web",
        linkedin_url: "URL de LinkedIn",
        phone_number: "Teléfono",
        created_at: "Creada el",
        nb_contacts: "Número de contactos",
        revenue: "Ingresos",
        sector: "Sector",
        size: "Tamaño",
        tax_identifier: "NIT / Identificación fiscal",
        address: "Dirección",
        city: "Ciudad",
        zipcode: "Código postal",
        state_abbr: "Departamento / Estado",
        country: "País",
        description: "Descripción",
        context_links: "Enlaces de contexto",
        sales_id: "Gestor asignado",
      },
      empty: {
        description: "Parece que tu lista de instituciones está vacía.",
        title: "No se encontraron instituciones",
      },
      import: {
        title: "Importar instituciones",
      },
      field_categories: {
        contact: "Datos de contacto",
        additional_info: "Información adicional",
        address: "Dirección",
        context: "Contexto institucional",
      },
      action: {
        create: "Crear institución",
        edit: "Editar institución",
        new: "Nueva institución",
        show: "Ver institución",
      },
      added_on: "Agregada el %{date}",
      followed_by: "Seguida por %{name}",
      followed_by_you: "Seguida por ti",
      no_contacts: "Sin contactos",
      nb_contacts: "%{smart_count} contacto |||| %{smart_count} contactos",
      nb_deals: "%{smart_count} proceso |||| %{smart_count} procesos",
      sizes: {
        one_employee: "1 colaborador",
        two_to_nine_employees: "2-9 colaboradores",
        ten_to_forty_nine_employees: "10-49 colaboradores",
        fifty_to_two_hundred_forty_nine_employees: "50-249 colaboradores",
        two_hundred_fifty_or_more_employees: "250 o más colaboradores",
      },
      autocomplete: {
        create_error: "Ocurrió un error al crear la institución",
        create_item: "Crear %{item}",
        create_label: "Empieza a escribir para crear una nueva institución",
      },
    },
    contacts: {
      name: "Contacto |||| Contactos",
      forcedCaseName: "Contacto",
      field_categories: {
        background_info: "Observaciones y seguimiento",
        identity: "Identidad",
        misc: "Seguimiento institucional",
        personal_info: "Datos de contacto",
        position: "Institución y ubicación",
      },
      fields: {
        first_name: "Nombre",
        last_name: "Apellido",
        last_seen: "Última actividad",
        title: "Perfil / Ocupación",
        address: "Dirección",
        company_id: "Institución educativa donde labora",
        email_jsonb: "Correos electrónicos",
        email: "Correo electrónico",
        phone_jsonb: "Teléfonos",
        phone_number: "Teléfono",
        linkedin_url: "URL de LinkedIn",
        background:
          "Observaciones del aspirante (intereses académicos, antecedentes, etc.)",
        has_newsletter: "Autoriza comunicaciones institucionales",
        sales_id: "Gestor asignado",
      },
      action: {
        add: "Agregar contacto",
        add_first: "Agrega tu primer contacto",
        create: "Crear contacto",
        edit: "Editar contacto",
        export_vcard: "Exportar a vCard",
        new: "Nuevo contacto",
        show: "Ver contacto",
      },
      autocomplete: {
        create_item: "Crear %{item}",
        create_label: "Empieza a escribir para crear un nuevo contacto",
      },
      background: {
        last_activity_on: "Última actividad el %{date}",
        added_on: "Agregado el %{date}",
        followed_by: "Seguido por %{name}",
        followed_by_you: "Seguido por ti",
        status_none: "Ninguno",
      },
      position_at: "%{title} en",
      position_at_company: "%{title} en %{company}",
      empty: {
        description: "Parece que tu lista de contactos está vacía.",
        title: "No se encontraron contactos",
      },
      import: {
        title: "Importar contactos",
      },
      inputs: {
        genders: {
          male: "Él",
          female: "Ella",
          nonbinary: "Elle",
        },
        personal_info_types: {
          work: "Laboral",
          home: "Personal",
          other: "Otro",
        },
      },
      list: {
        error_loading: "Error al cargar contactos",
      },
      show: {
        error_loading: "Error al cargar el contacto",
      },
      bulk_tag: {
        action: "Etiquetar",
        back: "Volver a etiquetas",
        create_description:
          "Crea una nueva etiqueta y aplícala a los contactos seleccionados.",
        description:
          "Elige una etiqueta existente o crea una nueva para los contactos seleccionados.",
        empty:
          "Aún no hay etiquetas. Crea una para etiquetar los contactos seleccionados.",
        error: "No se pudo agregar la etiqueta a los contactos",
        removed:
          "Etiqueta eliminada de %{smart_count} contacto |||| Etiqueta eliminada de %{smart_count} contactos",
        success:
          "Etiqueta agregada a %{smart_count} contacto |||| Etiqueta agregada a %{smart_count} contactos",
        title: "Agregar etiqueta a contactos",
      },
      merge: {
        action: "Combinar con otro contacto",
        confirm: "Combinar contactos",
        current_contact: "Contacto actual (se eliminará)",
        description: "Combina este contacto con otro.",
        error: "No se pudieron combinar los contactos",
        merging: "Combinando...",
        no_additional_data: "No hay datos adicionales para combinar",
        select_target: "Selecciona un contacto con el cual combinar",
        success: "Contactos combinados correctamente",
        target_contact: "Contacto destino (se conservará)",
        title: "Combinar contacto",
        warning_description:
          "Todos los datos se transferirán al segundo contacto. Esta acción no se puede deshacer.",
        warning_title: "Advertencia: operación destructiva",
        what_will_be_merged: "Qué se combinará:",
      },
      filters: {
        before_last_month: "Antes del mes pasado",
        before_this_month: "Antes de este mes",
        before_this_week: "Antes de esta semana",
        managed_by_me: "Gestionados por mí",
        search: "Buscar aspirante, institución...",
        this_week: "Esta semana",
        today: "Hoy",
        tags: "Etiquetas",
        tasks: "Tareas",
      },
      hot: {
        empty_change_status:
          'Cambia el estado de un contacto agregando una nota y haciendo clic en "Mostrar opciones".',
        empty_hint: 'Los contactos en estado "Caliente" aparecerán aquí.',
        title: "Contactos prioritarios",
      },
    },
    deals: {
      name: "Proceso |||| Procesos",
      fields: {
        name: "Nombre",
        description: "Descripción",
        company_id: "Institución",
        contact_ids: "Contactos",
        categories: "Categorías",
        amount: "Presupuesto",
        expected_closing_date: "Fecha estimada de cierre",
        stage: "Etapa",
      },
      action: {
        back_to_deal: "Volver al proceso",
        create: "Crear proceso",
        new: "Nuevo proceso",
      },
      field_categories: {
        misc: "Varios",
      },
      filters: {
        only_mine: "Solo procesos que gestiono",
      },
      archived: {
        action: "Archivar",
        error: "Error: proceso no archivado",
        list_title: "Procesos archivados",
        success: "Proceso archivado",
        title: "Proceso archivado",
        view: "Ver procesos archivados",
      },
      inputs: {
        linked_to: "Vinculado a",
      },
      unarchived: {
        action: "Devolver al tablero",
        error: "Error: proceso no desarchivado",
        success: "Proceso desarchivado",
      },
      updated: "Proceso actualizado",
      empty: {
        before_create: "antes de crear un proceso.",
        description: "Parece que tu lista de procesos está vacía.",
        title: "No se encontraron procesos",
      },
      import: {
        title: "Importar procesos",
      },
      invalid_date: "Fecha inválida",
      no_closing_date: "Sin fecha de cierre",
    },
    notes: {
      name: "Nota |||| Notas",
      forcedCaseName: "Nota",
      fields: {
        status: "Estado",
        date: "Fecha",
        attachments: "Adjuntos",
        contact_id: "Contacto",
        deal_id: "Negocio",
      },
      action: {
        add: "Agregar nota",
        add_first: "Agrega tu primera nota",
        delete: "Eliminar nota",
        edit: "Editar nota",
        update: "Actualizar nota",
        add_this: "Agregar esta nota",
      },
      sheet: {
        create: "Crear nota",
        create_for: "Crear nota para %{name}",
        edit: "Editar nota",
        edit_for: "Editar nota para %{name}",
      },
      deleted: "Nota eliminada",
      empty: "Aún no hay notas",
      author_added: "%{name} agregó una nota",
      you_added: "Agregaste una nota",
      me: "Yo",
      list: {
        error_loading: "Error al cargar notas",
      },
      note_for_contact: "Nota para %{name}",
      stepper: {
        hint: "Ve a la ficha de un contacto y agrega una nota",
      },
      added: "Nota agregada",
      inputs: {
        add_note: "Agregar una nota",
        options_hint: "(adjuntar archivos o cambiar detalles)",
        show_options: "Mostrar opciones",
      },
      actions: {
        attach_document: "Adjuntar documento",
      },
      validation: {
        note_or_attachment_required: "Se requiere una nota o un adjunto",
      },
    },
    sales: {
      name: "Usuario |||| Usuarios",
      fields: {
        first_name: "Nombre",
        last_name: "Apellido",
        email: "Correo electrónico",
        secondary_email: "Correo secundario",
        secondary_emails: "Correos secundarios",
        administrator: "Administrador",
        disabled: "Deshabilitado",
      },
      create: {
        error: "Ocurrió un error al crear el usuario.",
        success:
          "Usuario creado. Pronto recibirá un correo para establecer su contraseña.",
        title: "Crear nuevo usuario",
      },
      edit: {
        error: "Ocurrió un error. Inténtalo de nuevo.",
        record_not_found: "Registro no encontrado",
        success: "Usuario actualizado correctamente",
        title: "Editar %{name}",
      },
      action: {
        new: "Nuevo usuario",
      },
    },
    tasks: {
      name: "Tarea |||| Tareas",
      forcedCaseName: "Tarea",
      fields: {
        text: "Descripción",
        due_date: "Fecha límite",
        type: "Tipo",
        contact_id: "Contacto",
        due_short: "vence",
      },
      action: {
        add: "Agregar tarea",
        create: "Crear tarea",
        edit: "Editar tarea",
      },
      actions: {
        postpone_next_week: "Posponer para la próxima semana",
        postpone_tomorrow: "Posponer para mañana",
        title: "acciones de tarea",
      },
      added: "Tarea agregada",
      deleted: "Tarea eliminada correctamente",
      dialog: {
        create: "Crear tarea",
        create_for: "Crear tarea para %{name}",
      },
      sheet: {
        edit: "Editar tarea",
        edit_for: "Editar tarea para %{name}",
      },
      empty: "Aún no hay tareas",
      empty_list_hint: "Las tareas agregadas a tus contactos aparecerán aquí.",
      filters: {
        later: "Más adelante",
        overdue: "Vencidas",
        this_week: "Esta semana",
        today: "Hoy",
        tomorrow: "Mañana",
        with_pending: "Con tareas pendientes",
      },
      regarding_contact: "(Ref.: %{name})",
      updated: "Tarea actualizada",
    },
    tags: {
      name: "Etiqueta |||| Etiquetas",
      action: {
        add: "Agregar etiqueta",
        create: "Crear nueva etiqueta",
      },
      dialog: {
        color: "Color",
        create_title: "Crear nueva etiqueta",
        edit_title: "Editar etiqueta",
        name_label: "Nombre de la etiqueta",
        name_placeholder: "Ingresa el nombre de la etiqueta",
      },
      empty: "Aún no hay etiquetas.",
    },
  },
  crm: {
    action: {
      reset_password: "Restablecer contraseña",
    },
    auth: {
      first_name: "Nombre",
      last_name: "Apellido",
      confirm_password: "Confirmar contraseña",
      confirmation_required:
        "Sigue el enlace que acabamos de enviarte por correo para confirmar tu cuenta.",
      recovery_email_sent:
        "Si eres un usuario registrado, recibirás pronto un correo para restablecer tu contraseña.",
      sign_in_failed: "No se pudo iniciar sesión.",
      sign_in_google_workspace: "Iniciar sesión con Google Workspace",
      signup: {
        create_account: "Crear cuenta",
        create_first_user:
          "Crea la primera cuenta de usuario para completar la configuración.",
        creating: "Creando...",
        initial_user_created: "Usuario inicial creado correctamente",
      },
      welcome_title: "Bienvenido al CRM",
    },
    common: {
      account_manager: "Gestor asignado",
      activity: "Actividad",
      added: "agregado",
      details: "Detalles",
      last_activity_with_date: "última actividad %{date}",
      load_more: "Cargar más",
      misc: "Varios",
      past: "Pasado",
      read_more: "Leer más",
      retry: "Reintentar",
      show_less: "Mostrar menos",
      copied: "¡Copiado!",
      copy: "Copiar",
      loading: "Cargando...",
      me: "Yo",
      task_count: "%{smart_count} tarea |||| %{smart_count} tareas",
    },
    changelog: {
      title: "Historial de cambios",
    },
    activity: {
      added_company: "%{name} agregó la empresa",
      you_added_company: "Agregaste la empresa",
      added_contact: "%{name} agregó a",
      you_added_contact: "Agregaste a",
      added_note: "%{name} agregó una nota sobre",
      you_added_note: "Agregaste una nota sobre",
      added_note_about_deal: "%{name} agregó una nota sobre el negocio",
      you_added_note_about_deal: "Agregaste una nota sobre el negocio",
      added_deal: "%{name} agregó el negocio",
      you_added_deal: "Agregaste el negocio",
      at_company: "en",
      to: "a",
      load_more: "Cargar más actividad",
    },
    dashboard: {
      deals_chart: "Procesos por mes",
      deals_pipeline: "Embudo de procesos",
      latest_activity: "Actividad reciente",
      latest_activity_error: "Error al cargar la actividad reciente",
      latest_notes: "Mis últimas notas",
      latest_notes_added_ago: "agregada %{timeAgo}",
      stepper: {
        install: "Instalar CRM",
        progress: "%{step}/3 completado",
        whats_next: "¿Qué sigue?",
      },
      upcoming_tasks: "Próximas tareas",
    },
    data_import: {
      button: "Importar CSV",
      complete:
        "Importación completada. Se importaron %{importCount} registros, con %{errorCount} errores",
      csv_file: "Archivo CSV",
      error:
        "No se pudo importar este archivo. Asegúrate de proporcionar un archivo CSV válido.",
      in_progress: "Importación en curso…",
      progress:
        "Importados %{importCount} / %{rowCount} registros, con %{errorCount} errores.",
      remaining_time: "Tiempo restante estimado:",
      resource: "Recurso",
      sample_download: "Descargar CSV de ejemplo",
      sample_hint:
        "Aquí tienes un archivo CSV de ejemplo que puedes usar como plantilla",
      start: "Iniciar importación",
      stop: "Detener importación",
      stopped:
        "Importación detenida. Se importaron %{importCount} registros, con %{errorCount} errores",
      title: "Importar datos",
    },
    header: {
      import_data: "Importar desde JSON",
    },
    search: {
      title: "Buscar",
      placeholder:
        "Buscar contactos, instituciones, procesos, tareas y notas...",
      hint: "Escribe al menos %{min} caracteres para buscar",
      recent_contacts: "Vistos recientemente",
      empty: "No se encontraron resultados",
      error:
        "La búsqueda no está disponible en este momento. Inténtalo de nuevo.",
      untitled_result: "(sin título)",
      show_more: "Mostrar más",
      groups: {
        contacts: "Contactos",
        companies: "Instituciones",
        deals: "Procesos",
        tasks: "Tareas",
        contact_notes: "Notas de contactos",
        deal_notes: "Notas de procesos",
      },
    },
    image_editor: {
      change: "Cambiar",
      drop_hint:
        "Arrastra un archivo para subir o haz clic para seleccionarlo.",
      editable_content: "Contenido editable",
      title: "Subir y recortar imagen",
      update_image: "Actualizar imagen",
    },
    import: {
      action: {
        download_error_report: "Descargar reporte de errores",
        import: "Importar",
        import_another: "Importar otro archivo",
      },
      error: {
        unable: "No se pudo importar este archivo.",
      },
      idle: {
        description_1:
          "Puedes importar usuarios, empresas, contactos, negocios, notas y tareas.",
        description_2:
          "Los datos deben estar en un archivo JSON con el siguiente formato:",
      },
      status: {
        all_success: "Todos los registros se importaron correctamente.",
        complete: "Importación completada.",
        failed: "Fallidos",
        imported: "Importados",
        in_progress:
          "Importación en curso, por favor no salgas de esta página.",
        some_failed: "Algunos registros no se pudieron importar.",
        table_caption: "Estado de la importación",
      },
      title: "Importar desde JSON",
    },
    settings: {
      about: "Acerca de",
      companies: {
        sectors: "Sectores",
      },
      dark_mode_logo: "Logo modo oscuro",
      deals: {
        categories: "Categorías",
        currency: "Moneda",
        pipeline_help:
          "Selecciona qué etapas cuentan como negocios activos en el embudo.",
        pipeline_statuses: "Estados del embudo",
        stages: "Etapas",
      },
      light_mode_logo: "Logo modo claro",
      notes: {
        statuses: "Estados",
      },
      reset_defaults: "Restablecer valores por defecto",
      save_error: "Error al guardar la configuración",
      saved: "Configuración guardada correctamente",
      saving: "Guardando...",
      tasks: {
        types: "Tipos",
      },
      preferences: "Preferencias",
      title: "Configuración",
      app_title: "Título de la aplicación",
      sections: {
        branding: "Identidad visual",
      },
      validation: {
        duplicate: "%{display_name} duplicados: %{items}",
        in_use:
          "No se pueden eliminar %{display_name} que siguen en uso por negocios: %{items}",
        validating: "Validando\u2026",
        entities: {
          categories: "categorías",
          stages: "etapas",
        },
      },
    },
    theme: {
      dark: "Oscuro",
      label: "Tema",
      light: "Claro",
      system: "Sistema",
    },
    language: "Idioma",
    navigation: {
      label: "Navegación del CRM",
    },
    profile: {
      add_secondary_email: "Agregar correo",
      email_taken: "%{email} ya está en uso por otro usuario",
      no_secondary_emails: "Ninguno",
      secondary_email_invalid: "%{email} no es un correo electrónico válido",
      secondary_email_is_primary: "%{email} ya es tu dirección principal",
      secondary_email_taken: "%{email} ya está en uso por otro usuario",
      too_many_secondary_emails:
        "No puedes agregar más de 10 correos secundarios",
      secondary_emails_help:
        "Otras direcciones desde las que envías correos. Deja una vacía para eliminarla.",
      inbound: {
        description:
          "Puedes enviar correos a la dirección entrante del servidor, por ejemplo agregándola en el campo %{field}. El CRM procesará los correos y agregará notas a los contactos correspondientes.",
        title: "Correo entrante",
      },
      mcp: {
        title: "Servidor MCP",
        description:
          "Usa esta URL para conectar tu asistente de IA a los datos del CRM mediante Model Context Protocol (MCP).",
      },
      password: {
        change: "Cambiar contraseña",
      },
      password_reset_sent:
        "Se envió un correo de restablecimiento de contraseña a tu dirección",
      record_not_found: "Registro no encontrado",
      title: "Perfil",
      updated: "Tu perfil ha sido actualizado",
      update_error: "Ocurrió un error. Inténtalo de nuevo",
    },
    validation: {
      invalid_url: "Debe ser una URL válida",
      invalid_linkedin_url: "La URL debe ser de linkedin.com",
    },
  },
} as const satisfies CrmMessages;
