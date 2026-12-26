import { ref, onMounted } from 'vue'
import { applyThemeBars } from '@/plugins/systemBars'

export const isDark = ref(false)

export function useTheme() {
    const toggleDarkPalette = async (enabled: boolean) => {
        isDark.value = enabled
        document.documentElement.classList.toggle('ion-palette-dark', enabled)
        localStorage.setItem('preferred-theme', enabled ? 'dark' : 'light')

        // Status and navigation bars take the page's colour, with icons that contrast with it
        await applyThemeBars(enabled)
    }

    const initTheme = () => {
        const savedTheme = localStorage.getItem('preferred-theme')
        const prefersDarkQuery = window.matchMedia('(prefers-color-scheme: dark)')

        let shouldBeDark: boolean
        if (savedTheme === 'dark') {
            shouldBeDark = true
        } else if (savedTheme === 'light') {
            shouldBeDark = false
        } else {
            shouldBeDark = prefersDarkQuery.matches
        }

        toggleDarkPalette(shouldBeDark)

        prefersDarkQuery.addEventListener('change', (mediaQuery) => {
            if (!localStorage.getItem('preferred-theme')) {
                toggleDarkPalette(mediaQuery.matches)
            }
        })
    }

    return {
        isDark,
        toggleDarkPalette,
        initTheme
    }
}
