# Operación del panel de PlantHaven

| Función | Herramientas |
| --- | --- |
| Administración completa | Pendientes, usuarios, publicaciones, reportes, métricas, historial y gestión de permisos |
| Moderación | Pendientes, publicaciones y reportes |
| Métricas generales | Indicadores, evolución mensual, plantas por categoría y proceso de adopción |

En **Pendientes** se atienden primero los reportes más antiguos. Resolver un reporte lo saca de la bandeja y lo deja disponible en **Reportes**. El **Historial** registra las acciones nuevas de moderación, cuentas y permisos con su responsable y su fecha. Cada registro se guarda con la operación que lo originó.

En **Permisos**, una cuenta administradora puede buscar el ID de una cuenta existente en **Usuarios**, asignarle una función y confirmar. Elegir **Sin acceso al panel** revoca ese acceso, incluso para una sesión en curso. Se puede demostrar con cuentas de prueba ya registradas, iniciando sesión en perfiles separados del navegador.

## Despliegue en AWS

1. Actualizar los dos repositorios de despliegue, `Adoplant` para la web y Python, y `web-dmin` para .NET.
2. Ejecutar `python -m alembic upgrade head` desde el backend Python con la configuración de la base RDS de la aplicación. Confirmar `0003_panel_administrativo` con `python -m alembic current`.
3. Reiniciar o desplegar **primero .NET y luego Python**. La migración conserva el acceso completo de las cuentas administradoras existentes. Comenzar a asignar funciones tras verificar ambas API.
4. Probar administración completa, moderación y métricas generales en cuentas distintas. Entrar a **Pendientes**, resolver un reporte de prueba y verificar la acción en **Historial**.
