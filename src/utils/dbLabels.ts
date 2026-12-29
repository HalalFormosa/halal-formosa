import { i18n } from '@/i18n'

// Place types and product categories are stored in the database in English.
// These translate them for display only; a name without a translation is shown as stored.
function label(group: string, name?: string | null): string {
    if (!name) return ''
    const key = `${group}.${name}`
    return i18n.global.te(key) ? i18n.global.t(key) : name
}

export const placeTypeLabel = (name?: string | null) => label('explore.types', name)
export const categoryLabel = (name?: string | null) => label('search.categoriesList', name)
