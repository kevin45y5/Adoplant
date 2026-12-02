# Guías de cuidado

La web abre la biblioteca desde Inicio y desde los cuidados de una planta. El segundo enlace envía el nombre de la publicación como búsqueda inicial.

Para integrarla en la app móvil, añade una pantalla **Guías de cuidado** y reutiliza la URL de la API y el token de la sesión actual. La ficha de una planta puede abrir esa pantalla con su nombre como búsqueda inicial. Las publicaciones de la web y la app se guardan en la misma tabla de PostgreSQL.

| Acción | Endpoint |
| --- | --- |
| Buscar y filtrar | `GET /api/guias?q=monstera&tipo=guia&origen=equipo` |
| Continuar el listado | Repetir los filtros y agregar `antes_de` con el valor de `siguiente` cuando exista |
| Publicar para la comunidad | `POST /api/guias` |
| Publicar como PlantHaven | `POST /api/guias/equipo` con una cuenta de administración |
| Retirar una publicación | `DELETE /api/guias/{id_guia}` mediante su autor, si es de la comunidad, o un administrador |

El cuerpo JSON lleva `tipo` (`guia` o `consejo`), `titulo` y `contenido`. Para una guía también requiere `planta`, `luz`, `riego` y `sustrato`. El campo `fuente` admite un enlace HTTP o HTTPS opcional. El listado devuelve `guias` y `siguiente`. Cada publicación incluye su autor visible, fecha, formato y los indicadores `oficial` y `propia`.

## Despliegue en AWS

Con la configuración de la API de AWS cargada, ejecuta `python -m alembic upgrade head` antes de reiniciar la API con el código nuevo. La revisión `0002_guias_cuidado` crea una tabla y carga una guía sobre monstera y un consejo de riego con sus fuentes. Después del reinicio, verifica con dos sesiones que una cuenta pueda publicar y que otra encuentre ese aporte. La ruta web es `/views/guias.html`.
