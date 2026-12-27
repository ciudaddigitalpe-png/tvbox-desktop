import type { SiteType } from './types'

/** Etiquetas en español para los tipos de fuente, compartidas entre servidor e interfaz */
export const SITE_TYPE_LABEL: Record<SiteType, string> = {
  0: 'Requiere Spider',
  1: 'Regla web',
  2: 'Desconocido',
  3: 'AppleCMS',
  4: 'Variante CMS'
}

/** Clases de color correspondientes en global.css */
export const SITE_TYPE_TAG: Record<SiteType, string> = {
  0: 'tag-warn',
  1: 'tag-accent',
  2: 'tag-danger',
  3: 'tag-success',
  4: 'tag-outline'
}
