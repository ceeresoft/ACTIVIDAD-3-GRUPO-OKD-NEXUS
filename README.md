# Practica 3 — Despliegue de Aplicaciones Web (IIS + Azure App Service)

Despliegue de la aplicacion estatica `Eco Store` (HTML/CSS/JS) en dos entornos:

- IIS on-premises (Windows 11) en el puerto `8080`.
- Azure App Service (Plan F1, Windows, runtime ASP.NET V4.8) con HTTPS Only.

## Integrantes



1. María Camila Álvarez Cruz
2. Sebastian Lopez Sacnhez
3. Jalvi Humberto Villegas Taborda
3. Danny Mateo Hernandez Sanchez
5. Carlos Arango Londoño

## Fechas de publicacion

| Entorno | Fecha | Notas |
|---------|-------|--------|
| IIS (on-premises) | `2026-04-27` | 
| Azure App Service | `2026-04-27` | 

## URLs de la aplicacion

- IIS local: http://localhost:8080/
- Azure App Service: https://eco-store-itm-2026-2lgur1.azurewebsites.net

### Health check

- IIS: http://localhost:8080/health (responde `OK`)
- Azure: https://eco-store-itm-2026-2lgur1.azurewebsites.net/health (responde `OK`)

## Video de evidencia



`https://` *((https://www.youtube.com/watch?v=GN4DiYycjXg) )*

## Evidencias (capturas)
https://www.youtube.com/watch?v=GN4DiYycjXg
Las capturas organizadas van en:

- [evidencias/cli/](evidencias/cli/) 
- [evidencias/azure/](evidencias/azure/) 

## Estructura del repositorio

- [frontend/](frontend/) — codigo estatico de la aplicacion (HTML, CSS, JS).
- [frontend/health/index.html](frontend/health/index.html) — endpoint `/health` que responde `OK`.
- [frontend/actividad.md](frontend/actividad.md) — enunciado de la practica.

## Resumen de configuraciones aplicadas

### IIS (on-premises)

- Application Pool: `EcoStorePool` (No Managed Code, Integrated).
- Sitio: `EcoStore`, binding HTTP en puerto `8080`.
- Documento predeterminado: `index.html`.
- Ruta `/health` servida por `frontend/health/index.html`.

### Azure App Service

- Resource Group: `rg-eco-store`.
- App Service Plan: `plan-eco-store` (SKU F1, Windows).
- Region: `eastus2`.
- Web App: `eco-store-itm-2026-2lgur1`.
- Runtime: ASP.NET V4.8.
- Application Settings (Variables de entorno → Configuracion de aplicacion):
  - `ASPNETCORE_ENVIRONMENT=Production`
  - `WEBSITE_DEFAULT_DOCUMENT=index.html`
- HTTPS Only: ON.

## Como reproducir

1. Clonar el repositorio.
2. Abrir la carpeta `frontend/` en el editor.
3. Para IIS: seguir los pasos del documento [frontend/actividad.md](frontend/actividad.md) (parte 1).
4. Para Azure: con Azure CLI (`az login`), publicar el contenido de `frontend/` como ZIP, por ejemplo:

```powershell
Compress-Archive -Path * -DestinationPath "$env:TEMP\eco-store-deploy.zip" -Force
az webapp deploy --name eco-store-itm-2026-2lgur1 --resource-group rg-eco-store --src-path "$env:TEMP\eco-store-deploy.zip" --type zip
```

*(Si `deploy.zip` en la carpeta padre da error de permisos, usar `%TEMP%` como arriba.)*
